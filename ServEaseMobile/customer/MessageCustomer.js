import React, { useState, useCallback, useMemo } from 'react';
import {
    View, Image, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, ActivityIndicator, RefreshControl, Alert, Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import LinearGradient from 'react-native-linear-gradient';
import { getConversations, deleteConversation } from '../api/providerWork_api';
import { openConversation, syncUnreadFromConversations } from '../utils/chatUnread';
import { POLL_INTERVAL_MS, ROUTES, TEXT } from '../constants/messaging';
import { SearchIcon, CloseIcon, MessageIcon } from '../assets/icons';

// Local palette (this screen is self-contained on purpose).
const C = {
    bg: '#F5F7FB',
    ink: '#0B1B4D',
    navy: '#0A1F7A',
    blue: '#0057B8',
    teal: '#00897B',
    muted: '#5B6475',
    border: '#E3E8F2',
    divider: '#EEF1F6',
    tile: '#EAF1FB',
    error: '#B3261E',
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

const MessageCustomer = ({ navigation }) => {
    const [conversations, setConversations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadFailed, setLoadFailed] = useState(false);
    const [query, setQuery] = useState('');

    const loadConversations = useCallback(async () => {
        try {
            const data = await getConversations();
            const list = data?.conversations ?? [];
            setConversations(list);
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

    // Long-press a chat to delete it for this customer only. The provider keeps their history.
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);

    const handleConfirmDelete = async () => {
        if (!deleteTarget || deleting) return;
        setDeleting(true);
        try {
            await deleteConversation(deleteTarget.id);
            const remaining = conversations.filter((c) => c.id !== deleteTarget.id);
            setConversations(remaining);
            syncUnreadFromConversations(remaining); // keeps the navbar number in step with the list
            setDeleteTarget(null);
        } catch (error) {
            setDeleteTarget(null);
            Alert.alert('Message not deleted', error.message || 'Something went wrong. Please try again.');
        } finally {
            setDeleting(false);
        }
    };

    const searchTerm = query.trim().toLowerCase();
    const visibleConversations = useMemo(() => {
        if (!searchTerm) return conversations;
        return conversations.filter((c) =>
            [c.name, c.requestNumber, c.requestStatus, c.jobTitle, c.lastMessage]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(searchTerm),
        );
    }, [conversations, searchTerm]);

    const modal = (
        <Modal
            visible={!!deleteTarget}
            transparent
            animationType="fade"
            statusBarTranslucent
            onRequestClose={() => !deleting && setDeleteTarget(null)}
        >
            <View style={styles.deleteOverlay}>
                <View style={styles.deleteCard}>
                    <Text style={styles.deletePrompt}>Are you sure you want to delete this message?</Text>
                    <View style={styles.deleteButtonRow}>
                        <TouchableOpacity
                            style={[styles.deleteButton, styles.deleteNoButton]}
                            onPress={() => setDeleteTarget(null)}
                            disabled={deleting}
                            activeOpacity={0.8}
                            accessibilityRole="button"
                        >
                            <Text style={styles.deleteNoText}>No</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.deleteButton, styles.deleteYesButton]}
                            onPress={handleConfirmDelete}
                            disabled={deleting}
                            activeOpacity={0.8}
                            accessibilityRole="button"
                        >
                            {deleting ? (
                                <ActivityIndicator color="#FFFFFF" size="small" />
                            ) : (
                                <Text style={styles.deleteYesText}>Yes</Text>
                            )}
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        </Modal>
    );

    const handleOpenConversation = (conversation) => {
        // Opening a thread marks it read: its dot goes away and the navbar number drops by one.
        if (conversation.hasUnread) {
            setConversations((prev) => prev.map((c) => (c.id === conversation.id ? { ...c, hasUnread: false } : c)));
        }
        openConversation(conversation.id);
        navigation.navigate(ROUTES.CONVERSATION_CUSTOMER, {
            conversationId: conversation.id,
            contactName: conversation.name,
            jobTitle: conversation.jobTitle,
            isOnline: conversation.isOnline,
            requestStatus: conversation.requestStatus,
        });
    };

    const renderMessageItem = ({ item }) => {
        const tone = getStatusTone(item.requestStatus);
        return (
            <TouchableOpacity
                style={styles.row}
                onPress={() => handleOpenConversation(item)}
                onLongPress={() => setDeleteTarget(item)}
                delayLongPress={400}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`${item.name}${item.hasUnread ? ', unread' : ''}`}
                accessibilityHint="Long press to delete"
            >
                {item.avatarUrl ? (
                    <Image source={{ uri: item.avatarUrl }} style={styles.avatar} />
                ) : (
                    <LinearGradient
                        colors={[C.blue, C.teal]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={[styles.avatar, styles.avatarFallback]}
                    >
                        <Text style={styles.avatarText}>{getInitials(item.name)}</Text>
                    </LinearGradient>
                )}
                <View style={styles.cardContent}>
                    <Text style={[styles.senderName, item.hasUnread && styles.senderNameUnread]} numberOfLines={1}>
                        {item.name}
                    </Text>
                    {!!item.requestNumber && (
                        <View style={styles.requestRow}>
                            <Text style={styles.requestTag} numberOfLines={1}>Request #{item.requestNumber}</Text>
                            {!!item.requestStatus && (
                                <View style={[styles.statusChip, { backgroundColor: tone.bg }]}>
                                    <Text style={[styles.statusChipText, { color: tone.fg }]}>{item.requestStatus}</Text>
                                </View>
                            )}
                        </View>
                    )}
                    <Text style={[styles.lastMessage, item.hasUnread && styles.lastMessageUnread]} numberOfLines={1}>
                        {item.lastMessage || TEXT.aboutRequest(item.id)}
                    </Text>
                </View>
                {item.hasUnread && <View style={styles.unreadDot} />}
            </TouchableOpacity>
        );
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <FlatList
                data={visibleConversations}
                keyExtractor={(item) => item.id}
                renderItem={renderMessageItem}
                contentContainerStyle={styles.listContent}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
                ListHeaderComponent={
                    <View>
                        <Text style={styles.header} accessibilityRole="header">{TEXT.messagesTitle}</Text>
                        <View style={styles.searchBar}>
                            <SearchIcon width={20} height={20} color={C.muted} />
                            <TextInput
                                style={styles.searchInput}
                                value={query}
                                onChangeText={setQuery}
                                placeholder="Search conversations"
                                placeholderTextColor="#727272"
                                returnKeyType="search"
                                autoCorrect={false}
                                autoCapitalize="none"
                                accessibilityLabel="Search conversations"
                            />
                            {query.length > 0 && (
                                <TouchableOpacity
                                    onPress={() => setQuery('')}
                                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                                    accessibilityRole="button"
                                    accessibilityLabel="Clear search"
                                >
                                    <CloseIcon width={18} height={18} color={C.muted} />
                                </TouchableOpacity>
                            )}
                        </View>
                        {loadFailed && (
                            <TouchableOpacity onPress={loadConversations}>
                                <Text style={styles.errorText}>{TEXT.loadConversationsFailed}</Text>
                            </TouchableOpacity>
                        )}
                        {loading && <ActivityIndicator color={C.blue} style={styles.loader} />}
                    </View>
                }
                ListEmptyComponent={
                    !loading ? (
                        <View style={styles.emptyState}>
                            <View style={styles.emptyIcon}>
                                <MessageIcon width={28} height={28} color={C.blue} />
                            </View>
                            <Text style={styles.emptyStateText}>
                                {searchTerm ? 'No matching conversations.' : TEXT.noMessagesYet}
                            </Text>
                        </View>
                    ) : null
                }
            />
            {modal}
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    // Delete-message popup
    deleteOverlay: {
        flex: 1,
        backgroundColor: 'rgba(11, 27, 77, 0.5)',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 24,
    },
    deleteCard: {
        width: '100%',
        maxWidth: 340,
        backgroundColor: '#FFFFFF',
        borderRadius: 24,
        paddingTop: 28,
        paddingBottom: 24,
        paddingHorizontal: 24,
        alignItems: 'center',
    },
    deletePrompt: {
        fontSize: 18,
        lineHeight: 26,
        fontWeight: '600',
        color: C.ink,
        textAlign: 'center',
    },
    deleteButtonRow: {
        flexDirection: 'row',
        marginTop: 24,
        alignSelf: 'stretch',
    },
    deleteButton: {
        flex: 1,
        height: 48,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        marginHorizontal: 6,
    },
    deleteNoButton: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1.5,
        borderColor: '#CBD3E3',
    },
    deleteYesButton: {
        backgroundColor: C.error,
    },
    deleteNoText: {
        fontSize: 15,
        fontWeight: '600',
        color: C.ink,
    },
    deleteYesText: {
        fontSize: 15,
        fontWeight: '600',
        color: '#FFFFFF',
    },
    safeArea: {
        flex: 1,
        backgroundColor: C.bg,
    },
    listContent: {
        paddingHorizontal: 20,
        paddingTop: 28,
        paddingBottom: 24,
        flexGrow: 1,
    },
    header: {
        fontSize: 28,
        lineHeight: 34,
        fontWeight: '700',
        color: C.navy,
        marginBottom: 14,
        letterSpacing: -0.28,
    },
    searchBar: {
        flexDirection: 'row',
        alignItems: 'center',
        height: 48,
        paddingHorizontal: 16,
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 24,
        backgroundColor: '#FFFFFF',
        marginBottom: 8,
    },
    searchInput: {
        flex: 1,
        marginLeft: 10,
        paddingVertical: 0,
        fontSize: 14,
        color: C.ink,
    },
    loader: {
        marginVertical: 12,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: C.divider,
    },
    avatar: {
        width: 52,
        height: 52,
        borderRadius: 26,
        backgroundColor: '#D9D9D9',
        marginRight: 14,
    },
    avatarFallback: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    avatarText: {
        fontSize: 17,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    cardContent: {
        flex: 1,
        minWidth: 0,
    },
    senderName: {
        fontSize: 15,
        lineHeight: 20,
        fontWeight: '600',
        color: C.ink,
    },
    senderNameUnread: {
        fontWeight: '700',
    },
    requestRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 2,
    },
    requestTag: {
        flexShrink: 1,
        fontSize: 13,
        lineHeight: 18,
        fontWeight: '600',
        color: C.navy,
    },
    statusChip: {
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 2,
        marginLeft: 8,
    },
    statusChipText: {
        fontSize: 11,
        lineHeight: 14,
        fontWeight: '600',
    },
    lastMessage: {
        fontSize: 14,
        lineHeight: 20,
        color: C.muted,
        marginTop: 2,
    },
    lastMessageUnread: {
        color: C.ink,
        fontWeight: '600',
    },
    unreadDot: {
        width: 10,
        height: 10,
        borderRadius: 5,
        backgroundColor: C.blue,
        marginLeft: 10,
    },
    errorText: {
        fontSize: 13,
        color: C.error,
        textAlign: 'center',
        marginTop: 8,
        marginBottom: 4,
    },
    emptyState: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingTop: 80,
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
    emptyStateText: {
        fontSize: 14,
        lineHeight: 20,
        color: C.muted,
        textAlign: 'center',
    },
});

export default MessageCustomer;