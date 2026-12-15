import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    TextInput,
    FlatList,
    StyleSheet,
    ActivityIndicator,
    Alert,
    Keyboard,
    Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { useFocusEffect } from '@react-navigation/native';
// Same thread endpoints the customer's chat uses — the backend is role-aware and
// marks the thread read for whichever side opens it.
import { getConversationMessages, sendConversationMessage } from '../api/providerWork_api';
import { formatDateTime } from '../utils/provider_formatters';
import { SendIcon, ChevronLeftIcon } from '../assets/icons';
import { closeConversation, openConversation } from '../utils/chatUnread';
import { POLL_INTERVAL_MS, SENDER, TEXT } from '../constants/messaging';

// ---- Shared look (kept local so this screen is self-contained) ----
// Design tokens from the improved ServEase UI (Service Provider screens).
const P = {
    bg: '#F5F7FB',
    surface: '#FFFFFF',
    ink: '#0B1B4D',
    navy: '#0A1F7A',
    blue: '#0057B8',
    teal: '#00897B',
    muted: '#5B6475',
    label: '#4A5368',
    border: '#E6EAF2',
    borderStrong: '#CBD3E3',
    divider: '#EEF1F6',
    tint: '#EAF1FB',
    tintInk: '#1A3A6B',
    greenBg: '#E3F6EA', greenInk: '#176B3A', green: '#2E9E57',
    blueBg: '#E6EFFD', blueInk: '#1A4FA3',
    amberBg: '#FFF1D6', amberInk: '#8A5300', amberSoft: '#FFF8E6', amberBorder: '#F0DDA8',
    redBg: '#FDECEA', redInk: '#B3261E', redBorder: '#F0C4C0',
    gradient: ['#0057B8', '#00897B'],
};

// Tone -> chip colours.
const TONES = {
    blue: { bg: P.blueBg, fg: P.blueInk },
    green: { bg: P.greenBg, fg: P.greenInk },
    amber: { bg: P.amberBg, fg: P.amberInk },
    red: { bg: P.redBg, fg: P.redInk },
    muted: { bg: '#F1F3F8', fg: P.muted },
};

// Pick a chip tone from a status label such as "Completed", "Declined", "Waiting for customer".
const toneForStatus = (label) => {
    const text = String(label || '').toLowerCase();
    if (/(declin|reject|cancel|closed|fail)/.test(text)) return 'red';
    if (/(complete|done|paid|approved)/.test(text)) return 'green';
    if (/(wait|negotiat|pending|payment|due)/.test(text)) return 'amber';
    return 'blue';
};

const Chip = ({ label, tone = 'blue', style }) => {
    if (!label) return null;
    const t = TONES[tone] || TONES.blue;
    return (
        <View style={[ui.chip, { backgroundColor: t.bg }, style]}>
            <Text style={[ui.chipText, { color: t.fg }]} numberOfLines={1}>{label}</Text>
        </View>
    );
};

const initialsOf = (name) =>
    String(name || '?')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0].toUpperCase())
        .join('') || '?';

const Avatar = ({ name, size = 44 }) => (
    <LinearGradient
        colors={P.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}
    >
        <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: Math.max(11, Math.round(size * 0.32)) }}>
            {initialsOf(name)}
        </Text>
    </LinearGradient>
);

const BackButton = ({ onPress, label = 'Go back', icon: Icon = ChevronLeftIcon }) => (
    <TouchableOpacity
        style={ui.roundButton}
        onPress={onPress}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={label}
    >
        <Icon width={22} height={22} color={P.navy} />
    </TouchableOpacity>
);

const ui = StyleSheet.create({
    chip: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
    chipText: { fontSize: 12, fontWeight: '600' },
    roundButton: {
        width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF',
        borderWidth: 1, borderColor: '#E3E8F2', alignItems: 'center', justifyContent: 'center',
    },
    title: { fontSize: 28, fontWeight: '700', color: P.navy, marginBottom: 14, letterSpacing: -0.3 },
    sectionLabel: {
        fontSize: 12, fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase', color: P.label, marginBottom: 6,
    },
    groupLabel: {
        fontSize: 12, fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase', color: P.label,
        marginTop: 16, marginBottom: 8,
    },
    card: {
        backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: P.border, borderRadius: 20, padding: 16,
        shadowColor: '#0A1F7A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 8, elevation: 2,
    },
    searchBar: {
        flexDirection: 'row', alignItems: 'center', height: 48, backgroundColor: '#FFFFFF',
        borderWidth: 1, borderColor: '#E3E8F2', borderRadius: 24, paddingHorizontal: 16,
    },
    searchInput: { flex: 1, marginLeft: 10, paddingVertical: 0, fontSize: 14, color: P.ink },
    filterRow: { flexDirection: 'row', marginTop: 12, marginBottom: 14 },
    filterChip: {
        flexDirection: 'row', alignItems: 'center', height: 44, paddingHorizontal: 16, marginRight: 8,
        borderRadius: 22, borderWidth: 1, borderColor: '#E3E8F2', backgroundColor: '#FFFFFF',
    },
    filterChipOn: { backgroundColor: P.navy, borderColor: P.navy },
    filterText: { fontSize: 13, fontWeight: '600', color: P.ink },
    filterTextOn: { color: '#FFFFFF' },
    badge: {
        position: 'absolute', top: -4, right: -2, minWidth: 18, height: 18, borderRadius: 9,
        backgroundColor: '#D32F2F', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4,
    },
    badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
    tabRow: { flexDirection: 'row', marginTop: 8, marginBottom: 14 },
    tab: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: '#E3E8F2' },
    tabOn: { borderBottomColor: P.navy },
    tabText: { fontSize: 14, color: P.muted },
    tabTextOn: { color: P.navy, fontWeight: '700' },
    buttonBase: { flex: 1, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
    gradientLabel: { color: '#FFFFFF', fontWeight: '600', textAlign: 'center' },
    outlineLabel: { fontWeight: '600', textAlign: 'center' },
    disabled: { opacity: 0.5 },
    footer: {
        flexDirection: 'row', backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: P.border,
        paddingHorizontal: 20, paddingTop: 14, paddingBottom: 14,
    },
    infoBox: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14 },
    infoIcon: { marginTop: 1, marginRight: 10 },
    infoText: { flex: 1, fontSize: 13, lineHeight: 18 },
    empty: { fontSize: 14, lineHeight: 20, color: P.muted, textAlign: 'center', marginTop: 28 },
    errorBanner: { backgroundColor: P.redBg, borderRadius: 14, padding: 14, marginBottom: 12 },
    errorText: { fontSize: 13, color: P.redInk },
    stepRow: { flexDirection: 'row' },
    step: { flex: 1, height: 6, borderRadius: 3 },
    stepGap: { marginRight: 6 },
    sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 26 },
    grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: P.borderStrong, marginBottom: 14 },
    sheetHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 14 },
    sheetTitle: { fontSize: 20, fontWeight: '700', color: P.ink, marginBottom: 4 },
    sheetSubtitle: { fontSize: 14, lineHeight: 20, color: P.muted },
    field: {
        flexDirection: 'row', alignItems: 'center', minHeight: 52, backgroundColor: '#FFFFFF',
        borderWidth: 1.5, borderColor: P.borderStrong, borderRadius: 14, paddingHorizontal: 14,
    },
    fieldMulti: { alignItems: 'flex-start', minHeight: 96, paddingTop: 10 },
    prefix: { fontSize: 15, fontWeight: '700', color: P.ink, marginRight: 6 },
    fieldInput: { flex: 1, fontSize: 15, color: P.ink, paddingVertical: 0, minWidth: 0 },
    fieldInputMulti: { minHeight: 76 },
});



const ConversationServiceProvider = ({ navigation, route }) => {
    const conversationId = route?.params?.conversationId;
    const contactName = route?.params?.contactName || TEXT.defaultConversationName;
    const subject = route?.params?.jobTitle || '';
    const isOnline = route?.params?.isOnline ?? false;
    const [messages, setMessages] = useState([]);
    const [draft, setDraft] = useState('');
    const [loading, setLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);
    const [sending, setSending] = useState(false);
    const [meta, setMeta] = useState(null);
    const listRef = useRef(null);
    const insets = useSafeAreaInsets();
    const [keyboardVisible, setKeyboardVisible] = useState(false);
    const rootRef = useRef(null);
    const [keyboardOffset, setKeyboardOffset] = useState(0);
    const requestNumber = meta?.requestNumber ?? conversationId;
    const requestStatus = meta?.status ?? route?.params?.requestStatus;

    const loadMessages = useCallback(async () => {
        if (!conversationId) {
            setLoadFailed(true);
            return;
        }
        try {
            const data = await getConversationMessages(conversationId);
            setMessages(data?.messages ?? []);
            if (data?.conversation) setMeta(data.conversation);
            setLoadFailed(false);
        } catch (error) {
            setLoadFailed(true);
        }
    }, [conversationId]);

    useFocusEffect(
        useCallback(() => {
            openConversation(conversationId);
            loadMessages().finally(() => setLoading(false));
            const timer = setInterval(loadMessages, POLL_INTERVAL_MS);
            return () => {
                clearInterval(timer);
                closeConversation(conversationId);
            };
        }, [loadMessages, conversationId]),
    );

    useEffect(() => {
        listRef.current?.scrollToEnd({ animated: true });
    }, [messages.length]);

    useEffect(() => {
        let timers = [];
        const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
        const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
        const showSub = Keyboard.addListener(showEvent, (e) => {
            setKeyboardVisible(true);
            const keyboardTop = e.endCoordinates.screenY;
            const updateOffset = () => {
                rootRef.current?.measureInWindow((x, y, width, height) => {
                    setKeyboardOffset(Math.max(0, Math.round(y + height - keyboardTop)));
                });
            };
            updateOffset();
            timers.push(setTimeout(updateOffset, 150));
            timers.push(setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 200));
        });
        const hideSub = Keyboard.addListener(hideEvent, () => {
            timers.forEach(clearTimeout);
            timers = [];
            setKeyboardVisible(false);
            setKeyboardOffset(0);
        });
        return () => {
            timers.forEach(clearTimeout);
            showSub.remove();
            hideSub.remove();
        };
    }, []);

    const handleSend = async () => {
        const text = draft.trim();
        if (!text || sending || !conversationId) return;
        const tempId = `temp-${Date.now()}`;
        setMessages((prev) => [...prev, { id: tempId, text, sender: SENDER.PROVIDER, createdAt: new Date().toISOString() }]);
        setDraft('');
        setSending(true);
        try {
            const data = await sendConversationMessage(conversationId, text);
            if (data?.message) {
                setMessages((prev) => prev.map((m) => (m.id === tempId ? data.message : m)));
            } else {
                loadMessages();
            }
        } catch (error) {
            setMessages((prev) => prev.filter((m) => m.id !== tempId));
            setDraft(text);
            Alert.alert(TEXT.messageNotSentTitle, error.message || TEXT.messageNotSentFallback);
        } finally {
            setSending(false);
        }
    };

    const renderMessageItem = ({ item }) => {
        const isSent = item.sender === SENDER.PROVIDER;
        return (
            <View>
                <Text style={[styles.timestamp, isSent && styles.timestampSent]}>{formatDateTime(item.createdAt)}</Text>
                {isSent ? (
                    <LinearGradient
                        colors={[P.navy, P.blue]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={[styles.bubble, styles.bubbleSent]}
                    >
                        <Text style={styles.bubbleTextSent}>{item.text}</Text>
                    </LinearGradient>
                ) : (
                    <View style={[styles.bubble, styles.bubbleReceived]}>
                        <Text style={styles.bubbleTextReceived}>{item.text}</Text>
                    </View>
                )}
            </View>
        );
    };

    return (
        <View ref={rootRef} collapsable={false} style={[styles.flex, { paddingBottom: keyboardOffset }]}>
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <View style={styles.topBar}>
                <View style={styles.topRow}>
                    <BackButton onPress={() => navigation.goBack()} />
                    <View style={styles.avatarWrap}>
                        <Avatar name={contactName} size={44} />
                        {isOnline && <View style={styles.onlineDot} accessibilityLabel={TEXT.online} />}
                    </View>
                    <View style={styles.topText}>
                        <Text style={styles.senderName} numberOfLines={1}>{contactName}</Text>
                        {!!subject && <Text style={styles.subject} numberOfLines={1}>{subject}</Text>}
                    </View>
                </View>
                {!!requestNumber && (
                    <View style={styles.requestIndicator}>
                        <Text style={styles.requestIndicatorText}>Request #{requestNumber}</Text>
                        {!!requestStatus && (
                            <Chip label={requestStatus} tone={toneForStatus(requestStatus)} style={styles.statusChip} />
                        )}
                    </View>
                )}
            </View>

            <FlatList
                ref={listRef}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
                data={messages}
                keyExtractor={(item) => String(item.id)}
                renderItem={renderMessageItem}
                contentContainerStyle={styles.listContent}
                showsVerticalScrollIndicator={false}
                ListHeaderComponent={
                    <View>
                        {loadFailed && (
                            <TouchableOpacity onPress={loadMessages}>
                                <Text style={styles.loadErrorText}>{TEXT.loadMessagesFailed}</Text>
                            </TouchableOpacity>
                        )}
                        {loading && <ActivityIndicator color={P.blue} style={styles.loader} />}
                    </View>
                }
                ListEmptyComponent={
                    !loading && !loadFailed ? <Text style={styles.emptyThreadText}>{TEXT.noMessagesSayHi}</Text> : null
                }
            />

            <View style={[styles.inputBar, { paddingBottom: keyboardVisible ? 12 : 12 + insets.bottom }]}>
                <TextInput
                    style={styles.textInput}
                    placeholder={TEXT.messagePlaceholder}
                    placeholderTextColor="#8A93A6"
                    value={draft}
                    onChangeText={setDraft}
                    multiline
                    accessibilityLabel="Message"
                />
                <TouchableOpacity
                    onPress={handleSend}
                    activeOpacity={0.8}
                    disabled={sending}
                    accessibilityRole="button"
                    accessibilityLabel="Send"
                >
                    <LinearGradient
                        colors={P.gradient}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={[styles.sendButton, sending && styles.sendDisabled]}
                    >
                        <SendIcon width={22} height={22} color="#FFFFFF" />
                    </LinearGradient>
                </TouchableOpacity>
            </View>
        </SafeAreaView>
        </View>
    );
};

const styles = StyleSheet.create({
    flex: { flex: 1, backgroundColor: P.bg },
    safeArea: { flex: 1, backgroundColor: P.bg },
    topBar: {
        backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: P.border,
        paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12,
    },
    topRow: { flexDirection: 'row', alignItems: 'center' },
    avatarWrap: { marginLeft: 10 },
    onlineDot: {
        position: 'absolute', right: 0, bottom: 0, width: 12, height: 12, borderRadius: 6,
        backgroundColor: P.green, borderWidth: 2, borderColor: '#FFFFFF',
    },
    topText: { flex: 1, minWidth: 0, marginLeft: 10 },
    senderName: { fontSize: 17, fontWeight: '700', color: P.ink },
    subject: { fontSize: 13, color: P.muted, marginTop: 1 },
    requestIndicator: { flexDirection: 'row', alignItems: 'center', marginTop: 10, paddingLeft: 2 },
    requestIndicatorText: { fontSize: 13, fontWeight: '700', color: P.navy },
    statusChip: { marginLeft: 8 },
    listContent: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, flexGrow: 1 },
    loadErrorText: { fontSize: 13, color: P.redInk, textAlign: 'center', marginVertical: 8 },
    emptyThreadText: { fontSize: 14, color: P.muted, textAlign: 'center', marginTop: 24 },
    loader: { marginVertical: 8 },
    timestamp: { fontSize: 11, color: P.muted, marginTop: 10, marginBottom: 3, marginLeft: 4 },
    timestampSent: { textAlign: 'right', marginRight: 4 },
    bubble: { maxWidth: '78%', paddingVertical: 10, paddingHorizontal: 14, borderRadius: 18 },
    bubbleReceived: { alignSelf: 'flex-start', backgroundColor: '#EEF1F6', borderBottomLeftRadius: 6 },
    bubbleSent: { alignSelf: 'flex-end', borderBottomRightRadius: 6, overflow: 'hidden' },
    bubbleTextReceived: { fontSize: 15, lineHeight: 21, color: P.ink },
    bubbleTextSent: { fontSize: 15, lineHeight: 21, color: '#FFFFFF' },
    inputBar: {
        flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 16, paddingTop: 12,
        borderTopWidth: 1, borderTopColor: P.border, backgroundColor: '#FFFFFF',
    },
    textInput: {
        flex: 1, minHeight: 48, maxHeight: 110, borderWidth: 1.5, borderColor: P.borderStrong, borderRadius: 24,
        paddingHorizontal: 18, paddingTop: 13, paddingBottom: 13, fontSize: 15, color: P.ink, marginRight: 10,
    },
    sendButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
    sendDisabled: { opacity: 0.5 },
});

export default ConversationServiceProvider;
