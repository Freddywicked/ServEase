import React, { useState, useCallback, useMemo } from 'react';
import {
    View, Image, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, ActivityIndicator, RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { getProviderHistory } from '../api/history_api';
import { formatShortDate } from '../utils/formatters';
import { statusLabel } from '../utils/historyHelpers';

// Figma specifies Roboto (header) and Quicksand (search placeholder). Fill these in with the loaded font names.
const FONTS = {
    header: undefined, // Roboto Bold
    search: undefined, // Quicksand Medium
};

// Everything about a history row that the search box can match (customer, category, id, status, date,
// earnings...). Whatever the backend sends is searchable; nothing is hard-coded.
const buildSearchText = (item) => {
    const parts = [];
    Object.values(item || {}).forEach((value) => {
        if ((typeof value === 'string' && !/^https?:\/\//i.test(value)) || typeof value === 'number') parts.push(String(value));
    });
    if (item?.customer?.name) parts.push(item.customer.name);
    if (item?.createdAt) parts.push(formatShortDate(item.createdAt));
    return parts.join(' ').toLowerCase();
};

// Opened from "View All" in the History container of ServiceProviderDashboard.
// One merged history: every repair together with its transaction.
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
        const secondLine = [item.category && customer !== item.category ? item.category : null, item.id, formatShortDate(item.createdAt)]
            .filter(Boolean)
            .join(' · ');
        return (
            <TouchableOpacity
                style={styles.card}
                activeOpacity={0.8}
                onPress={() => navigation.navigate('ProviderHistoryDetails', { requestId: item.id })}
            >
                <View style={styles.cardBody}>
                    <Text style={styles.cardTitle} numberOfLines={1}>{customer}</Text>
                    <Text style={styles.cardText} numberOfLines={1}>{secondLine}</Text>
                </View>
                <Text style={styles.cardStatus}>{statusLabel(item.statusLabel || item.status)}</Text>
            </TouchableOpacity>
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
                    loading ? (
                        <ActivityIndicator color="#021E79" style={{ marginTop: 32 }} />
                    ) : (
                        <Text style={styles.emptyText}>{emptyMessage()}</Text>
                    )
                }
                ListHeaderComponent={
                    <View>
                        <TouchableOpacity
                            style={styles.backButton}
                            onPress={handleBack}
                            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                            accessibilityRole="button"
                            accessibilityLabel="Back to dashboard"
                        >
                            <Image source={require('../assets/icon_back_button.png')} style={styles.backIcon} />
                        </TouchableOpacity>
                        <Text style={styles.header} accessibilityRole="header">History</Text>
                        <View style={styles.searchBar}>
                            <Image source={require('../assets/icon_search_colored.png')} style={styles.searchIcon} />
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
                                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                                    accessibilityRole="button"
                                    accessibilityLabel="Clear search"
                                >
                                    <Text style={styles.clearText}>✕</Text>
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
    safeArea: { flex: 1, backgroundColor: '#FFFFFF' },
    listContent: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 24, flexGrow: 1 },
    backButton: { alignSelf: 'flex-start', marginBottom: 8 },
    backIcon: { width: 24, height: 24, resizeMode: 'contain' },
    header: { fontFamily: FONTS.header, fontSize: 24, lineHeight: 28, fontWeight: '700', color: '#021E79', marginBottom: 20 },

    // Search bar. Figma: white, 1px #E4ECF4 border, radius 10, 40 tall, soft shadow,
    // grey (#9A9A9A) search icon on the left, Quicksand 500 placeholder #727272.
    searchBar: {
        flexDirection: 'row', alignItems: 'center', height: 44, paddingHorizontal: 14, marginBottom: 24,
        borderWidth: 1, borderColor: '#E4ECF4', borderRadius: 10, backgroundColor: '#FFFFFF',
        shadowColor: '#032147', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 16, elevation: 3,
    },
    searchIcon: { width: 18, height: 18, resizeMode: 'contain', tintColor: '#9A9A9A' },
    searchInput: {
        flex: 1, marginLeft: 10, paddingVertical: 0, fontFamily: FONTS.search,
        fontSize: 14, lineHeight: 20, fontWeight: '500', color: '#292727',
    },
    clearText: { marginLeft: 8, fontSize: 14, color: '#9A9A9A' },

    card: {
        flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#C9C2C2', borderRadius: 14,
        backgroundColor: '#FFFFFF', paddingVertical: 16, paddingHorizontal: 16, minHeight: 80, marginBottom: 16,
    },
    cardBody: { flex: 1 },
    cardTitle: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: '#1F1F1F' },
    cardText: { fontSize: 14, lineHeight: 20, color: '#414141', marginTop: 4 },
    cardStatus: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: '#021E79', marginLeft: 12 },
    emptyText: { fontSize: 15, lineHeight: 22, color: '#595959', textAlign: 'center', marginTop: 32 },
});

export default ServiceProviderHistory;