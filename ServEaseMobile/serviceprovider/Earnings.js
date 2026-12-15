import React, { useState, useCallback, useMemo } from 'react';
import {
    View,
    Text,
    ScrollView,
    StyleSheet,
    ActivityIndicator,
    RefreshControl,
    TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import LinearGradient from 'react-native-linear-gradient';
import { getProviderEarnings } from '../api/providerWork_api';
import { formatPeso, formatShortDate } from '../utils/provider_formatters';
import { WalletIcon, ChevronLeftIcon } from '../assets/icons';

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

const GroupLabel = ({ children, style }) => <Text style={[ui.groupLabel, style]}>{children}</Text>;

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



const Earnings = ({ navigation }) => {
    const [summary, setSummary] = useState(null);
    const [transactions, setTransactions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadFailed, setLoadFailed] = useState(false);
    const loadEarnings = useCallback(async () => {
        try {
            const data = await getProviderEarnings();
            setSummary(data?.summary ?? null);
            setTransactions(data?.transactions ?? []);
            setLoadFailed(false);
        } catch (error) {
            setLoadFailed(true);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            loadEarnings().finally(() => setLoading(false));
        }, [loadEarnings]),
    );

    const handleRefresh = async () => {
        setRefreshing(true);
        await loadEarnings();
        setRefreshing(false);
    };

    const handleTransactionPress = (transactionId) => {
        navigation.navigate('TransactionDetail', { transactionId });
    };

    // Group transactions under their date, keeping the API order.
    const groups = useMemo(() => {
        const map = [];
        transactions.forEach((transaction) => {
            const label = formatShortDate(transaction.date);
            const existing = map.find((group) => group.label === label);
            if (existing) existing.items.push(transaction);
            else map.push({ label, items: [transaction] });
        });
        return map;
    }, [transactions]);

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView
                contentContainerStyle={styles.scrollContent}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
            >
                <BackButton onPress={() => navigation.goBack()} />
                <ScreenTitle style={styles.title}>Earnings</ScreenTitle>

                {loadFailed && <ErrorBanner onPress={loadEarnings}>Couldn't load your earnings. Tap to retry.</ErrorBanner>}

                <View style={styles.statsRow}>
                    <LinearGradient
                        colors={P.gradient}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={[styles.statCard, styles.statSpacing]}
                    >
                        <Text style={styles.statLabelLight}>This week</Text>
                        <Text style={styles.statAmountLight} numberOfLines={1} adjustsFontSizeToFit>{formatPeso(summary?.thisWeek)}</Text>
                    </LinearGradient>
                    <View style={[styles.statCard, styles.pendingCard]}>
                        <Text style={styles.statLabelDark}>Pending payment</Text>
                        <Text style={styles.statAmountDark} numberOfLines={1} adjustsFontSizeToFit>{formatPeso(summary?.pendingPayment)}</Text>
                    </View>
                </View>

                <GroupLabel style={styles.groupTop}>Recent transactions</GroupLabel>

                {loading ? (
                    <ActivityIndicator style={styles.loader} color={P.blue} />
                ) : groups.length > 0 ? (
                    groups.map((group) => (
                        <View key={group.label}>
                            <Text style={styles.dateLabel}>{group.label}</Text>
                            {group.items.map((transaction) => (
                                <Card
                                    key={transaction.id}
                                    style={styles.row}
                                    onPress={() => handleTransactionPress(transaction.id)}
                                    accessibilityRole="button"
                                >
                                    <View style={styles.rowIcon}>
                                        <WalletIcon width={20} height={20} color={P.greenInk} />
                                    </View>
                                    <View style={styles.rowText}>
                                        <Text style={styles.rowTitle} numberOfLines={1}>Request #{transaction.requestNumber}</Text>
                                        <Text style={styles.rowSub} numberOfLines={1}>{transaction.customerName}</Text>
                                    </View>
                                    <Text style={styles.rowAmount}>+{formatPeso(transaction.amount)}</Text>
                                </Card>
                            ))}
                        </View>
                    ))
                ) : (
                    !loadFailed && <EmptyText>No transactions yet</EmptyText>
                )}
            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: P.bg },
    scrollContent: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 120 },
    title: { marginTop: 12 },
    statsRow: { flexDirection: 'row' },
    statCard: { flex: 1, borderRadius: 20, padding: 16 },
    statSpacing: { marginRight: 12 },
    pendingCard: { backgroundColor: P.amberBg },
    statLabelLight: { fontSize: 13, color: '#FFFFFF' },
    statAmountLight: { fontSize: 28, fontWeight: '700', color: '#FFFFFF', marginTop: 4 },
    statLabelDark: { fontSize: 13, color: '#5C3A00' },
    statAmountDark: { fontSize: 28, fontWeight: '700', color: '#5C3A00', marginTop: 4 },
    groupTop: { marginTop: 22 },
    dateLabel: { fontSize: 13, fontWeight: '600', color: P.muted, marginTop: 4, marginBottom: 8 },
    row: { flexDirection: 'row', alignItems: 'center', padding: 14, marginBottom: 10 },
    rowIcon: {
        width: 40, height: 40, borderRadius: 12, backgroundColor: P.greenBg,
        alignItems: 'center', justifyContent: 'center', marginRight: 12,
    },
    rowText: { flex: 1, marginRight: 8 },
    rowTitle: { fontSize: 15, fontWeight: '600', color: P.ink },
    rowSub: { fontSize: 13, color: P.muted, marginTop: 2 },
    rowAmount: { fontSize: 17, fontWeight: '700', color: P.greenInk },
    loader: { marginTop: 30 },
});

export default Earnings;
