import React, { useState, useCallback, useMemo } from 'react';
import {
    View,
    Text,
    FlatList,
    StyleSheet,
    ActivityIndicator,
    RefreshControl,
    TextInput,
    TouchableOpacity,
} from 'react-native';
import { ChevronLeftIcon, SearchIcon, XIcon } from '../assets/icons';
import LinearGradient from 'react-native-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { getProviderHistory } from '../api/history_api';
import { formatShortDate } from '../utils/formatters';
import { statusLabel } from '../utils/historyHelpers';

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

const ScreenTitle = ({ children, style }) => (
    <Text style={[ui.title, style]} accessibilityRole="header">{children}</Text>
);

const Card = ({ children, style, onPress, ...rest }) => {
    if (onPress) {
        return (
            <TouchableOpacity style={[ui.card, style]} onPress={onPress} activeOpacity={0.85} {...rest}>
                {children}
            </TouchableOpacity>
        );
    }
    return <View style={[ui.card, style]} {...rest}>{children}</View>;
};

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

const EmptyText = ({ children, onPress }) => (
    onPress ? (
        <TouchableOpacity onPress={onPress}><Text style={ui.empty}>{children}</Text></TouchableOpacity>
    ) : (
        <Text style={ui.empty}>{children}</Text>
    )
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



const buildSearchText = (item) => {
    const parts = [];
    Object.values(item || {}).forEach((value) => {
        if ((typeof value === 'string' && !/^https?:\/\//i.test(value)) || typeof value === 'number') parts.push(String(value));
    });
    if (item?.customer?.name) parts.push(item.customer.name);
    if (item?.createdAt) parts.push(formatShortDate(item.createdAt));
    return parts.join(' ').toLowerCase();
};

const ServiceProviderHistory = ({ navigation }) => {
    const [query, setQuery] = useState('');
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadFailed, setLoadFailed] = useState(false);

    const loadHistory = useCallback(async () => {
        try {
            setItems(await getProviderHistory());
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
    const history = useMemo(
        () => (searchTerm ? items.filter((item) => buildSearchText(item).includes(searchTerm)) : items),
        [items, searchTerm],
    );

    const handleBack = () => {
        if (navigation.canGoBack()) navigation.goBack();
    };

    const renderHistoryItem = ({ item }) => {
        const customer = item.customerName || item.customer_name || item.customer?.name || item.category;
        const secondLine = [item.category && customer !== item.category ? item.category : null, item.id]
            .filter(Boolean)
            .join(' · ');
        const label = statusLabel(item.statusLabel || item.status);
        return (
            <Card
                style={styles.card}
                onPress={() => navigation.navigate('ProviderHistoryDetails', { requestId: item.id })}
                accessibilityRole="button"
            >
                <Avatar name={customer} />
                <View style={styles.cardBody}>
                    <Text style={styles.cardTitle} numberOfLines={1}>{customer}</Text>
                    <Text style={styles.cardText} numberOfLines={1}>{secondLine}</Text>
                </View>
                <View style={styles.cardRight}>
                    <Chip label={label} tone={toneForStatus(label)} />
                    <Text style={styles.cardDate}>{formatShortDate(item.createdAt)}</Text>
                </View>
            </Card>
        );
    };

    const emptyMessage = () => {
        if (loadFailed) return "Couldn't load your history. Pull down to retry.";
        if (searchTerm) return 'No matching history found.';
        return 'No history yet.';
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <FlatList
                data={history}
                keyExtractor={(item) => String(item.id)}
                renderItem={renderHistoryItem}
                contentContainerStyle={styles.listContent}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
                ListEmptyComponent={
                    loading ? <ActivityIndicator color={P.blue} style={styles.loader} /> : <EmptyText>{emptyMessage()}</EmptyText>
                }
                ListHeaderComponent={
                    <View>
                        <BackButton onPress={handleBack} label="Back to dashboard" />
                        <ScreenTitle style={styles.title}>History</ScreenTitle>
                        <SearchBar value={query} onChangeText={setQuery} placeholder="Search request details" />
                        <View style={styles.spacer} />
                    </View>
                }
            />
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: P.bg },
    listContent: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 120, flexGrow: 1 },
    title: { marginTop: 12 },
    spacer: { height: 16 },
    loader: { marginTop: 32 },
    card: { flexDirection: 'row', alignItems: 'center', padding: 14, marginBottom: 10 },
    cardBody: { flex: 1, minWidth: 0, marginLeft: 12, marginRight: 8 },
    cardTitle: { fontSize: 15, fontWeight: '600', color: P.ink },
    cardText: { fontSize: 13, color: P.muted, marginTop: 2 },
    cardRight: { alignItems: 'flex-end' },
    cardDate: { fontSize: 13, color: P.muted, marginTop: 4 },
});

export default ServiceProviderHistory;
