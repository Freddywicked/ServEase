import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
    View,
    Image,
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
// Same thread endpoints the provider's chat uses — the backend is role-aware and
// marks the thread read for whichever side opens it.
import { getConversationMessages, sendConversationMessage } from '../api/providerWork_api';
import { closeConversation, openConversation } from '../utils/chatUnread';
import { POLL_INTERVAL_MS, SENDER, TEXT } from '../constants/messaging';
import { ChevronLeftIcon, SendIcon, MessageIcon } from '../assets/icons';

// Local palette (this screen is self-contained on purpose).
const C = {
    bg: '#F5F7FB',
    ink: '#0B1B4D',
    navy: '#0A1F7A',
    blue: '#0057B8',
    teal: '#00897B',
    muted: '#5B6475',
    border: '#E3E8F2',
    inputBorder: '#CBD3E3',
    placeholder: '#8A93A6',
    incoming: '#EEF1F6',
    tile: '#EAF1FB',
    sendDisabled: '#C9D1E0',
    error: '#B3261E',
    onlineBg: '#E3F6EA',
    onlineFg: '#176B3A',
};

const TONES = {
    green: { bg: '#E3F6EA', fg: '#176B3A' },
    blue: { bg: '#E6EFFD', fg: '#1A4FA3' },
    amber: { bg: '#FFF1D6', fg: '#8A5300' },
    red: { bg: '#FDECEA', fg: '#B3261E' },
    grey: { bg: '#E6EBF4', fg: '#4A5368' },
};

const getStatusTone = (status) => {
    const s = String(status || '').toLowerCase();
    if (/(declin|reject|cancel)/.test(s)) return TONES.red;
    if (/closed/.test(s)) return TONES.grey;
    if (/(pending|await|quotation|negotiat|review)/.test(s)) return TONES.amber;
    if (/(complete|paid|done|finish|active|approved|progress)/.test(s)) return TONES.green;
    return TONES.blue;
};

const getInitials = (name) => {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
};

// Static suggestions that only fill the input box (nothing is sent until the customer taps send).
const QUICK_REPLIES = ['Hi, I have a question', 'When can you start?', 'Thank you!'];

const validDate = (iso) => {
    const d = new Date(iso);
    return iso && !Number.isNaN(d.getTime()) ? d : null;
};
const formatDay = (iso) => {
    const d = validDate(iso);
    return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
};
const formatTime = (iso) => {
    const d = validDate(iso);
    return d ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
};
const dayKey = (iso) => {
    const d = validDate(iso);
    return d ? d.toDateString() : '';
};

const ConversationCustomer = ({ navigation, route }) => {
    const conversationId = route?.params?.conversationId;
    const contactName = route?.params?.contactName || TEXT.defaultProviderName;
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
    const statusTone = getStatusTone(requestStatus);
    const canSend = !!draft.trim() && !sending;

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

        // Show the message right away, then swap in the saved one from the backend.
        const tempId = `temp-${Date.now()}`;
        setMessages((prev) => [...prev, { id: tempId, text, sender: SENDER.CUSTOMER, createdAt: new Date().toISOString() }]);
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

    const renderMessageItem = ({ item, index }) => {
        const isSent = item.sender === SENDER.CUSTOMER;
        const previous = index > 0 ? messages[index - 1] : null;
        const showDay = !previous || dayKey(previous.createdAt) !== dayKey(item.createdAt);
        return (
            <View>
                {showDay && !!formatDay(item.createdAt) && (
                    <Text style={styles.dayLabel}>{formatDay(item.createdAt)}</Text>
                )}
                {isSent ? (
                    <LinearGradient
                        colors={[C.navy, C.blue]}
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
                <Text style={[styles.messageTime, isSent ? styles.messageTimeSent : styles.messageTimeReceived]}>
                    {formatTime(item.createdAt)}
                </Text>
            </View>
        );
    };

    return (
        <View ref={rootRef} collapsable={false} style={[styles.flex, { paddingBottom: keyboardOffset }]}>
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <View style={styles.topBar}>
                <View style={styles.topBarRow}>
                    <TouchableOpacity
                        style={styles.backButton}
                        onPress={() => navigation.goBack()}
                        accessibilityRole="button"
                        accessibilityLabel="Go back"
                    >
                        <ChevronLeftIcon width={22} height={22} color={C.navy} />
                    </TouchableOpacity>
                    <LinearGradient
                        colors={[C.blue, C.teal]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.topAvatar}
                    >
                        <Text style={styles.topAvatarText}>{getInitials(contactName)}</Text>
                    </LinearGradient>
                    <View style={styles.topBarText}>
                        <View style={styles.nameRow}>
                            <Text style={styles.senderName} numberOfLines={1}>{contactName}</Text>
                            {isOnline && (
                                <View style={styles.onlineBadge}>
                                    <Text style={styles.onlineBadgeText}>{TEXT.online}</Text>
                                </View>
                            )}
                        </View>
                        {!!subject && <Text style={styles.subject} numberOfLines={1}>{subject}</Text>}
                    </View>
                </View>
                {!!requestNumber && (
                    <View style={styles.requestIndicator}>
                        <Text style={styles.requestIndicatorText}>Request #{requestNumber}</Text>
                        {!!requestStatus && (
                            <View style={[styles.requestStatusPill, { backgroundColor: statusTone.bg }]}>
                                <Text style={[styles.requestStatusText, { color: statusTone.fg }]}>{requestStatus}</Text>
                            </View>
                        )}
                    </View>
                )}
            </View>

            <FlatList
                ref={listRef}
                style={styles.list}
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
                        {loading && <ActivityIndicator color={C.blue} style={styles.loader} />}
                    </View>
                }
                ListEmptyComponent={
                    !loading && !loadFailed ? (
                        <View style={styles.emptyWrap}>
                            <View style={styles.emptyIcon}>
                                <MessageIcon width={28} height={28} color={C.blue} />
                            </View>
                            <Text style={styles.emptyThreadText}>{TEXT.noMessagesSayHi}</Text>
                            <View style={styles.quickRow}>
                                {QUICK_REPLIES.map((reply) => (
                                    <TouchableOpacity
                                        key={reply}
                                        style={styles.quickChip}
                                        onPress={() => setDraft(reply)}
                                        accessibilityRole="button"
                                    >
                                        <Text style={styles.quickChipText}>{reply}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        </View>
                    ) : null
                }
            />

            <View style={[styles.inputBar, { paddingBottom: keyboardVisible ? 12 : 12 + insets.bottom }]}>
                <TextInput
                    style={styles.textInput}
                    placeholder={TEXT.messagePlaceholder}
                    placeholderTextColor={C.placeholder}
                    value={draft}
                    onChangeText={setDraft}
                    multiline
                />
                <TouchableOpacity
                    onPress={handleSend}
                    activeOpacity={0.8}
                    disabled={!canSend}
                    accessibilityRole="button"
                    accessibilityLabel={TEXT.send}
                    accessibilityState={{ disabled: !canSend }}
                >
                    <LinearGradient
                        colors={canSend ? [C.blue, C.teal] : [C.sendDisabled, C.sendDisabled]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.sendButton}
                    >
                        <SendIcon width={20} height={20} color="#FFFFFF" />
                    </LinearGradient>
                </TouchableOpacity>
            </View>
        </SafeAreaView>
        </View>
    );
};

const styles = StyleSheet.create({
    flex: {
        flex: 1,
        backgroundColor: '#FFFFFF',
    },
    safeArea: {
        flex: 1,
        backgroundColor: '#FFFFFF',
    },
    topBar: {
        backgroundColor: '#FFFFFF',
        borderBottomWidth: 1,
        borderBottomColor: C.border,
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 12,
    },
    topBarRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    backButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: C.border,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },
    topAvatar: {
        width: 42,
        height: 42,
        borderRadius: 21,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },
    topAvatarText: {
        fontSize: 15,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    topBarText: {
        flex: 1,
        minWidth: 0,
    },
    nameRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    senderName: {
        flexShrink: 1,
        fontSize: 17,
        lineHeight: 22,
        fontWeight: '700',
        color: C.ink,
    },
    onlineBadge: {
        backgroundColor: C.onlineBg,
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 2,
        marginLeft: 8,
    },
    onlineBadgeText: {
        fontSize: 11,
        lineHeight: 14,
        fontWeight: '600',
        color: C.onlineFg,
    },
    subject: {
        fontSize: 13,
        lineHeight: 18,
        color: C.muted,
    },
    requestIndicator: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 10,
    },
    requestIndicatorText: {
        fontSize: 13,
        lineHeight: 18,
        fontWeight: '700',
        color: C.navy,
    },
    requestStatusPill: {
        marginLeft: 8,
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 2,
    },
    requestStatusText: {
        fontSize: 11,
        lineHeight: 16,
        fontWeight: '600',
    },
    list: {
        flex: 1,
        backgroundColor: C.bg,
    },
    listContent: {
        paddingHorizontal: 16,
        paddingTop: 8,
        paddingBottom: 16,
        flexGrow: 1,
    },
    loadErrorText: {
        fontSize: 13,
        color: C.error,
        textAlign: 'center',
        marginVertical: 8,
    },
    loader: {
        marginVertical: 8,
    },
    dayLabel: {
        fontSize: 12,
        lineHeight: 16,
        fontWeight: '600',
        color: C.muted,
        textAlign: 'center',
        marginTop: 14,
        marginBottom: 8,
    },
    bubble: {
        borderRadius: 18,
        paddingVertical: 10,
        paddingHorizontal: 14,
        maxWidth: '78%',
        marginTop: 4,
    },
    bubbleReceived: {
        alignSelf: 'flex-start',
        backgroundColor: C.incoming,
        borderBottomLeftRadius: 6,
    },
    bubbleSent: {
        alignSelf: 'flex-end',
        borderBottomRightRadius: 6,
    },
    bubbleTextReceived: {
        fontSize: 15,
        lineHeight: 21,
        color: C.ink,
    },
    bubbleTextSent: {
        fontSize: 15,
        lineHeight: 21,
        color: '#FFFFFF',
    },
    messageTime: {
        fontSize: 11,
        lineHeight: 14,
        color: C.muted,
        marginTop: 3,
    },
    messageTimeSent: {
        alignSelf: 'flex-end',
    },
    messageTimeReceived: {
        alignSelf: 'flex-start',
    },
    emptyWrap: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 40,
    },
    emptyIcon: {
        width: 64,
        height: 64,
        borderRadius: 32,
        backgroundColor: C.tile,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 12,
    },
    emptyThreadText: {
        fontSize: 14,
        lineHeight: 20,
        color: C.muted,
        textAlign: 'center',
    },
    quickRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        marginTop: 16,
    },
    quickChip: {
        height: 44,
        paddingHorizontal: 16,
        justifyContent: 'center',
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 22,
        margin: 4,
    },
    quickChipText: {
        fontSize: 13,
        fontWeight: '600',
        color: C.ink,
    },
    inputBar: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        paddingHorizontal: 16,
        paddingTop: 12,
        borderTopWidth: 1,
        borderTopColor: C.border,
        backgroundColor: '#FFFFFF',
    },
    textInput: {
        flex: 1,
        minHeight: 48,
        borderWidth: 1.5,
        borderColor: C.inputBorder,
        borderRadius: 24,
        paddingHorizontal: 16,
        paddingVertical: 12,
        fontSize: 15,
        color: C.ink,
        marginRight: 10,
        maxHeight: 110,
    },
    sendButton: {
        width: 48,
        height: 48,
        borderRadius: 24,
        alignItems: 'center',
        justifyContent: 'center',
    },
});

export default ConversationCustomer;