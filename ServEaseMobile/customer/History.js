import React, { useState, useCallback, useMemo } from 'react';
import {
    View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, ActivityIndicator, RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { getMyServiceRequests } from '../api/servicerequest_api';
import { formatShortDate } from '../utils/formatters';
import { ROUTES } from '../navigation/routes';
import { ChevronLeftIcon, SearchIcon, CloseIcon, WrenchIcon, LaptopIcon } from '../assets/icons';

// Local palette (this screen is self-contained on purpose).
const C = {
    bg: '#F5F7FB',
    ink: '#0B1B4D',
    navy: '#0A1F7A',
    blue: '#0057B8',
    muted: '#5B6475',
    border: '#E3E8F2',
    cardBorder: '#E6EAF2',
    tile: '#EAF1FB',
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
    if (/(complete|paid|done|finish)/.test(s)) return TONES.green;
    if (/(pending|await|quotation|negotiat|review)/.test(s)) return TONES.amber;
    if (/closed/.test(s)) return TONES.grey;
    return TONES.blue;
};

const getCategoryIcon = (category) =>
    /\bit\b|device|laptop|computer/i.test(String(category || '')) ? LaptopIcon : WrenchIcon;

const getMonthLabel = (iso) => {
    const date = new Date(iso);
    if (!iso || Number.isNaN(date.getTime())) return 'Earlier';
    return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
};

const buildSearchText = (item) => {
    const parts = [];
    Object.values(item || {}).forEach((value) => {
        if ((typeof value === 'string' && !/^https?:\/\//i.test(value)) || typeof value === 'number') parts.push(String(value));
    });
    (item?.providers || []).forEach((p) => {
        if (p?.name) parts.push(p.name);
    });
    if (item?.createdAt) parts.push(formatShortDate(item.createdAt));
    return parts.join(' ').toLowerCase();
};

// Flat list with month headings mixed in, so FlatList keeps pull-to-refresh and empty states as before.
const withMonthHeadings = (items) => {
    const rows = [];
    let lastLabel = null;
    items.forEach((item) => {
        const label = getMonthLabel(item.createdAt);
        if (label !== lastLabel) {
            rows.push({ rowType: 'heading', key: `heading-${label}`, label });
            lastLabel = label;
        }
        rows.push({ rowType: 'item', key: `item-${item.id}`, item });
    });
    return rows;
};

const History = ({ navigation }) => {
    const [query, setQuery] = useState('');
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadFailed, setLoadFailed] = useState(false);
    const loadHistory = useCallback(async () => {
        try {
            setRequests(await getMyServiceRequests());
            setLoadFailed(false);
        } catch (error) {
            setLoadFailed(true);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            loadHistory().finally(() => setLoading(false));
        }, [loadHistory]),
    );

    const handleRefresh = async () => {
        setRefreshing(true);
        await loadHistory();
        setRefreshing(false);
    };

    const searchTerm = query.trim().toLowerCase();
    const rows = useMemo(() => {
        const filtered = searchTerm ? requests.filter((item) => buildSearchText(item).includes(searchTerm)) : requests;
        return withMonthHeadings(filtered);
    }, [requests, searchTerm]);

    const renderRow = ({ item: row }) => {
        if (row.rowType === 'heading') return <Text style={styles.groupHeading}>{row.label}</Text>;
        const item = row.item;
        const tone = getStatusTone(item.status);
        const CategoryIcon = getCategoryIcon(item.category);
        return (
            <TouchableOpacity
                style={styles.card}
                activeOpacity={0.8}
                onPress={() => navigation.navigate('HistoryDetails', { requestId: item.id })}
                accessibilityRole="button"
                accessibilityLabel={`${item.category}, request ${item.id}, ${item.status}`}
            >
                <View style={styles.iconTile}>
                    <CategoryIcon width={22} height={22} color={C.blue} />
                </View>
                <View style={styles.cardBody}>
                    <Text style={styles.cardTitle} numberOfLines={1}>{item.category}</Text>
                    <Text style={styles.cardText} numberOfLines={1}>{item.id}</Text>
                </View>
                <View style={styles.cardRight}>
                    <View style={[styles.chip, { backgroundColor: tone.bg }]}>
                        <Text style={[styles.chipText, { color: tone.fg }]} numberOfLines={1}>{item.status}</Text>
                    </View>
                    <Text style={styles.cardDate}>{formatShortDate(item.createdAt)}</Text>
                </View>
            </TouchableOpacity>
        );
    };

    const emptyMessage = () => {
        if (loadFailed) return "Couldn't load your history. Pull down to retry.";
        if (searchTerm) return 'No matching history found.';
        return 'No service requests yet.';
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <FlatList
                data={rows}
                keyExtractor={(row) => row.key}
                renderItem={renderRow}
                contentContainerStyle={styles.listContent}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
                ListEmptyComponent={
                    loading ? (
                        <ActivityIndicator color={C.navy} style={{ marginTop: 32 }} />
                    ) : (
                        <Text style={styles.emptyText}>{emptyMessage()}</Text>
                    )
                }
                ListHeaderComponent={
                    <View>
                        {/* Back button -> always returns to the dashboard */}
                        <TouchableOpacity
                            style={styles.backButton}
                            onPress={() => navigation.navigate(ROUTES.CUSTOMER_HOME)}
                            accessibilityRole="button"
                            accessibilityLabel="Back to dashboard"
                        >
                            <ChevronLeftIcon width={22} height={22} color={C.navy} />
                        </TouchableOpacity>
                        <Text style={styles.header} accessibilityRole="header">
                            History
                        </Text>
                        <View style={styles.searchBar}>
                            <SearchIcon width={20} height={20} color={C.muted} />
                            <TextInput
                                style={styles.searchInput}
                                value={query}
                                onChangeText={setQuery}
                                placeholder="Search request details"
                                placeholderTextColor="#727272"
                                returnKeyType="search"
                                autoCorrect={false}
                                autoCapitalize="none"
                                accessibilityLabel="Search request details"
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
                    </View>
                }
            />
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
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
    backButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: C.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
    header: {
        fontSize: 28,
        lineHeight: 34,
        fontWeight: '700',
        color: C.navy,
        marginTop: 12,
        marginBottom: 14,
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
    },
    searchInput: {
        flex: 1,
        marginLeft: 10,
        paddingVertical: 0,
        fontSize: 14,
        color: C.ink,
    },
    groupHeading: {
        fontSize: 12,
        lineHeight: 16,
        fontWeight: '600',
        letterSpacing: 0.96,
        textTransform: 'uppercase',
        color: '#4A5368',
        marginTop: 16,
        marginBottom: 8,
    },
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: C.cardBorder,
        borderRadius: 20,
        backgroundColor: '#FFFFFF',
        padding: 14,
        marginBottom: 10,
        shadowColor: C.navy,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 1,
    },
    iconTile: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: C.tile,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
    },
    cardBody: {
        flex: 1,
        minWidth: 0,
    },
    cardTitle: {
        fontSize: 15,
        lineHeight: 20,
        fontWeight: '600',
        color: C.ink,
    },
    cardText: {
        fontSize: 13,
        lineHeight: 18,
        color: C.muted,
        marginTop: 2,
    },
    cardRight: {
        alignItems: 'flex-end',
        marginLeft: 12,
    },
    chip: {
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 4,
    },
    chipText: {
        fontSize: 12,
        lineHeight: 16,
        fontWeight: '600',
    },
    cardDate: {
        fontSize: 13,
        lineHeight: 18,
        color: C.muted,
        marginTop: 4,
    },
    emptyText: {
        fontSize: 15,
        lineHeight: 22,
        color: C.muted,
        textAlign: 'center',
        marginTop: 32,
    },
});

export default History;