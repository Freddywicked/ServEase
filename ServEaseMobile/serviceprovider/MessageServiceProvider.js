import React, { useState, useCallback, useMemo } from 'react';
import {
    View,
    Image,
    Text,
    TouchableOpacity,
    ScrollView,
    StyleSheet,
    ActivityIndicator,
    RefreshControl,
    Alert,
    Modal,
    TextInput,
} from 'react-native';
import { SearchIcon, XIcon } from '../assets/icons';
import LinearGradient from 'react-native-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { getConversations, deleteConversation } from '../api/providerWork_api';
import { openConversation, syncUnreadFromConversations } from '../utils/chatUnread';
import { AVATAR_URL_PATTERN, POLL_INTERVAL_MS, ROUTES, TEXT } from '../constants/messaging';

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

const ScreenTitle = ({ children, style }) => (
    <Text style={[ui.title, style]} accessibilityRole="header">{children}</Text>
);

const SearchBar = ({ value, onChangeText, placeholder }) => (
    <View style={ui.searchBar}>
        <SearchIcon width={20} height={20} color={P.muted} />
        <TextInput
            style={ui.searchInput}
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            placeholderTextColor={P.muted}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
            accessibilityLabel={placeholder}
        />
        {value ? (
            <TouchableOpacity
                onPress={() => onChangeText('')}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
            >
                <XIcon width={18} height={18} color={P.muted} />
            </TouchableOpacity>
        ) : null}
    </View>
);

const GradientButton = ({ label, onPress, loading, disabled, style, height = 52, fontSize = 16 }) => (
    <TouchableOpacity
        style={[ui.buttonBase, { height }, style, (disabled || loading) && ui.disabled]}
        onPress={onPress}
        disabled={disabled || loading}
        activeOpacity={0.85}
        accessibilityRole="button"
    >
        <LinearGradient colors={P.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
        {loading ? (
            <ActivityIndicator color="#FFFFFF" />
        ) : (
            <Text style={[ui.gradientLabel, { fontSize }]} numberOfLines={1}>{label}</Text>
        )}
    </TouchableOpacity>
);

// tone: 'default' | 'danger' | 'amber' | 'success'
const OutlineButton = ({ label, onPress, disabled, tone = 'default', style, height = 52, fontSize = 15 }) => {
    const palette = {
        default: { fg: P.navy, border: '#C9D1E0', bg: '#FFFFFF' },
        danger: { fg: P.redInk, border: P.redBorder, bg: '#FFFFFF' },
        amber: { fg: P.amberInk, border: '#EBC77A', bg: P.amberSoft },
        success: { fg: P.greenInk, border: '#9ED3B0', bg: '#FFFFFF' },
    }[tone];
    return (
        <TouchableOpacity
            style={[
                ui.buttonBase,
                { height, borderWidth: 1.5, borderColor: palette.border, backgroundColor: palette.bg },
                style,
                disabled && ui.disabled,
            ]}
            onPress={onPress}
            disabled={disabled}
            activeOpacity={0.8}
            accessibilityRole="button"
        >
            <Text style={[ui.outlineLabel, { color: palette.fg, fontSize }]} numberOfLines={1}>{label}</Text>
        </TouchableOpacity>
    );
};

const EmptyText = ({ children, onPress }) => (
    onPress ? (
        <TouchableOpacity onPress={onPress}><Text style={ui.empty}>{children}</Text></TouchableOpacity>
    ) : (
        <Text style={ui.empty}>{children}</Text>
    )
);

const ErrorBanner = ({ children, onPress }) => (
    <TouchableOpacity style={ui.errorBanner} onPress={onPress} activeOpacity={0.8}>
        <Text style={ui.errorText}>{children}</Text>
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



const MessageServiceProvider = ({ navigation }) => {
    const [conversations, setConversations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadFailed, setLoadFailed] = useState(false);
    const [search, setSearch] = useState('');

    const loadConversations = useCallback(async () => {
        try {
            const data = await getConversations();
            const list = data?.conversations ?? [];
            setConversations(list);
            syncUnreadFromConversations(list); // keeps the navbar number in step with the list
            setLoadFailed(false);
        } catch (error) {
            setLoadFailed(true);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            loadConversations().finally(() => setLoading(false));
            const timer = setInterval(loadConversations, POLL_INTERVAL_MS);
            return () => clearInterval(timer);
        }, [loadConversations]),
    );

    const handleRefresh = async () => {
        setRefreshing(true);
        await loadConversations();
        setRefreshing(false);
    };

    // Long-press a chat to delete it for this provider only. The customer keeps their history.
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);

    const handleConfirmDelete = async () => {
        if (!deleteTarget || deleting) return;
        setDeleting(true);
        try {
            await deleteConversation(deleteTarget.id);
            const remaining = conversations.filter((c) => c.id !== deleteTarget.id);
            setConversations(remaining);
            syncUnreadFromConversations(remaining);
            setDeleteTarget(null);
        } catch (error) {
            setDeleteTarget(null);
            Alert.alert('Message not deleted', error.message || 'Something went wrong. Please try again.');
        } finally {
            setDeleting(false);
        }
    };

    const handleOpenConversation = (conversation) => {
        if (conversation.hasUnread) {
            setConversations((prev) => prev.map((c) => (c.id === conversation.id ? { ...c, hasUnread: false } : c)));
        }
        openConversation(conversation.id);
        navigation.navigate(ROUTES.CONVERSATION_PROVIDER, {
            conversationId: conversation.id,
            contactName: conversation.name,
            jobTitle: conversation.jobTitle,
            isOnline: conversation.isOnline,
            requestStatus: conversation.requestStatus,
        });
    };

    const visibleConversations = useMemo(() => {
        const query = search.trim().toLowerCase();
        if (!query) return conversations;
        return conversations.filter((c) =>
            [c.name, c.requestNumber, c.requestStatus, c.lastMessage].filter(Boolean).join(' ').toLowerCase().includes(query),
        );
    }, [conversations, search]);

    const modal = (
        <Modal
            visible={!!deleteTarget}
            transparent
            animationType="fade"
            statusBarTranslucent
            onRequestClose={() => !deleting && setDeleteTarget(null)}
        >
            <View style={styles.overlay}>
                <View style={styles.dialog}>
                    <Text style={styles.dialogTitle}>Delete this conversation?</Text>
                    <Text style={styles.dialogBody}>It is removed for you only. The customer keeps their history.</Text>
                    <View style={styles.dialogButtons}>
                        <OutlineButton label="No" onPress={() => setDeleteTarget(null)} disabled={deleting} height={48} style={styles.dialogGap} />
                        <GradientButton label="Yes, delete" onPress={handleConfirmDelete} loading={deleting} height={48} />
                    </View>
                </View>
            </View>
        </Modal>
    );

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView
                contentContainerStyle={styles.scrollContent}
                keyboardShouldPersistTaps="handled"
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
            >
                <ScreenTitle>{TEXT.messagesTitle}</ScreenTitle>
                <SearchBar value={search} onChangeText={setSearch} placeholder="Search conversations" />

                {loadFailed && <ErrorBanner onPress={loadConversations}>{TEXT.loadConversationsFailed}</ErrorBanner>}

                <View style={styles.list}>
                    {loading ? (
                        <ActivityIndicator style={styles.loader} color={P.blue} />
                    ) : visibleConversations.length > 0 ? (
                        visibleConversations.map((conversation) => (
                            <TouchableOpacity
                                key={conversation.id}
                                style={styles.row}
                                onPress={() => handleOpenConversation(conversation)}
                                onLongPress={() => setDeleteTarget(conversation)}
                                delayLongPress={400}
                                activeOpacity={0.8}
                                accessibilityRole="button"
                            >
                                {AVATAR_URL_PATTERN.test(conversation.avatarUrl || '') ? (
                                    <Image source={{ uri: conversation.avatarUrl }} style={styles.avatar} />
                                ) : (
                                    <Avatar name={conversation.name} size={52} />
                                )}
                                <View style={styles.textWrap}>
                                    <Text style={[styles.name, conversation.hasUnread && styles.nameUnread]} numberOfLines={1}>
                                        {conversation.name}
                                    </Text>
                                    {!!conversation.requestNumber && (
                                        <View style={styles.requestLine}>
                                            <Text style={styles.requestTag} numberOfLines={1}>Request #{conversation.requestNumber}</Text>
                                            {!!conversation.requestStatus && (
                                                <Chip
                                                    label={conversation.requestStatus}
                                                    tone={toneForStatus(conversation.requestStatus)}
                                                    style={styles.statusChip}
                                                />
                                            )}
                                        </View>
                                    )}
                                    <Text style={[styles.lastMessage, conversation.hasUnread && styles.lastMessageUnread]} numberOfLines={1}>
                                        {conversation.lastMessage}
                                    </Text>
                                </View>
                                {conversation.hasUnread ? <View style={styles.unreadDot} /> : null}
                            </TouchableOpacity>
                        ))
                    ) : (
                        !loadFailed && <EmptyText>{search.trim() ? 'No conversations match your search' : TEXT.noMessagesYet}</EmptyText>
                    )}
                </View>
            </ScrollView>
            {modal}
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: P.bg },
    scrollContent: { paddingHorizontal: 20, paddingTop: 28, paddingBottom: 120 },
    list: { marginTop: 8 },
    loader: { marginTop: 30 },
    row: {
        flexDirection: 'row', alignItems: 'center', paddingVertical: 12,
        borderBottomWidth: 1, borderBottomColor: P.divider,
    },
    avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#EEF1F6' },
    textWrap: { flex: 1, minWidth: 0, marginLeft: 14 },
    name: { fontSize: 15, fontWeight: '600', color: P.ink },
    nameUnread: { fontWeight: '700' },
    requestLine: { flexDirection: 'row', alignItems: 'center', marginTop: 3 },
    requestTag: { fontSize: 13, fontWeight: '600', color: P.navy, flexShrink: 1 },
    statusChip: { marginLeft: 8, paddingVertical: 2, paddingHorizontal: 8 },
    lastMessage: { fontSize: 14, color: P.muted, marginTop: 4 },
    lastMessageUnread: { color: P.ink, fontWeight: '600' },
    unreadDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: P.blue, marginLeft: 10 },
    overlay: { flex: 1, backgroundColor: 'rgba(11,27,77,0.5)', justifyContent: 'center', paddingHorizontal: 28 },
    dialog: { backgroundColor: '#FFFFFF', borderRadius: 24, padding: 22 },
    dialogTitle: { fontSize: 20, fontWeight: '700', color: P.ink },
    dialogBody: { fontSize: 14, lineHeight: 20, color: P.muted, marginTop: 6 },
    dialogButtons: { flexDirection: 'row', marginTop: 20 },
    dialogGap: { marginRight: 10 },
});

export default MessageServiceProvider;
