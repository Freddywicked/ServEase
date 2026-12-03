import React, { useState, useCallback, useMemo } from 'react';
import {
    View, Image, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, ActivityIndicator, RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { getMyServiceRequests } from '../api/servicerequest_api';
import { formatShortDate } from '../utils/formatters';
import { ROUTES } from '../navigation/routes';

// Figma specifies Roboto (header) and Quicksand (search placeholder). Fill these in with the
// font names you load in the app (e.g. 'Roboto-Bold', 'Quicksand-Medium').
// Left undefined, the platform default font is used.
const FONTS = {
    header: undefined, // Roboto Bold
    search: undefined, // Quicksand Medium
};

// Everything about a request that the search box can match: its id, category, status, date,
// the provider names and any other text the backend sent (problem details, etc.). Nothing is hard-coded.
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

// One merged history: every repair and its transactions in a single list.
const History = ({ navigation }) => {
    const [query, setQuery] = useState('');
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadFailed, setLoadFailed] = useState(false);

    // The customer's submitted requests, newest first (GET /service-requests).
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
    const history = useMemo(
        () => (searchTerm ? requests.filter((item) => buildSearchText(item).includes(searchTerm)) : requests),
        [requests, searchTerm],
    );

    const renderHistoryItem = ({ item }) => (
        <TouchableOpacity
            style={styles.card}
            activeOpacity={0.8}
            onPress={() => navigation.navigate('HistoryDetails', { requestId: item.id })}
        >
            <View style={styles.cardBody}>
                <Text style={styles.cardTitle}>{item.category}</Text>
                <Text style={styles.cardText}>
                    {item.id} · {formatShortDate(item.createdAt)}
                </Text>
            </View>
            <Text style={styles.cardStatus}>{item.status}</Text>
        </TouchableOpacity>
    );

    const emptyMessage = () => {
        if (loadFailed) return "Couldn't load your history. Pull down to retry.";
        if (searchTerm) return 'No matching history found.';
        return 'No service requests yet.';
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <FlatList
                data={history}
                keyExtractor={(item) => item.id}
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
                        {/* Back button -> always returns to the dashboard */}
                        <TouchableOpacity
                            style={styles.backButton}
                            onPress={() => navigation.navigate(ROUTES.CUSTOMER_HOME)}
                            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                            accessibilityRole="button"
                            accessibilityLabel="Back to dashboard"
                        >
                            <Image source={require('../assets/icon_back_button.png')} style={styles.backIcon} />
                        </TouchableOpacity>
                        <Text style={styles.header} accessibilityRole="header">
                            History
                        </Text>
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
    safeArea: {
        flex: 1,
        backgroundColor: '#FFFFFF',
    },
    listContent: {
        paddingHorizontal: 24,
        paddingTop: 16,
        paddingBottom: 24,
        flexGrow: 1,
    },
    backButton: {
        alignSelf: 'flex-start',
        marginBottom: 8,
    },
    backIcon: {
        width: 24,
        height: 24,
        resizeMode: 'contain',
    },
    // Figma: Roboto 700 / 24 / line-height 28 / #021E79
    header: {
        fontFamily: FONTS.header,
        fontSize: 24,
        lineHeight: 28,
        fontWeight: '700',
        color: '#021E79',
        marginBottom: 20,
    },

    // Search bar. Figma: white, 1px #E4ECF4 border, radius 10, 40 tall, soft shadow,
    // grey (#9A9A9A) search icon on the left, Quicksand 500 placeholder #727272.
    searchBar: {
        flexDirection: 'row',
        alignItems: 'center',
        height: 44,
        paddingHorizontal: 14,
        marginBottom: 24,
        borderWidth: 1,
        borderColor: '#E4ECF4',
        borderRadius: 10,
        backgroundColor: '#FFFFFF',
        shadowColor: '#032147',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.08,
        shadowRadius: 16,
        elevation: 3,
    },
    searchIcon: {
        width: 18,
        height: 18,
        resizeMode: 'contain',
        tintColor: '#9A9A9A',
    },
    searchInput: {
        flex: 1,
        marginLeft: 10,
        paddingVertical: 0,
        fontFamily: FONTS.search,
        fontSize: 14,
        lineHeight: 20,
        fontWeight: '500',
        color: '#292727',
    },
    clearText: {
        marginLeft: 8,
        fontSize: 14,
        color: '#9A9A9A',
    },

    // History cards. Figma: white, 1px #C9C2C2 border, radius 14.
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#C9C2C2',
        borderRadius: 14,
        backgroundColor: '#FFFFFF',
        paddingVertical: 16,
        paddingHorizontal: 16,
        minHeight: 80,
        marginBottom: 16,
    },
    cardBody: {
        flex: 1,
    },
    cardTitle: {
        fontSize: 16,
        lineHeight: 22,
        fontWeight: '700',
        color: '#1F1F1F',
    },
    cardText: {
        fontSize: 14,
        lineHeight: 20,
        color: '#414141',
        marginTop: 4,
    },
    cardStatus: {
        fontSize: 14,
        lineHeight: 20,
        fontWeight: '600',
        color: '#021E79',
        marginLeft: 12,
    },
    emptyText: {
        fontSize: 15,
        lineHeight: 22,
        color: '#595959',
        textAlign: 'center',
        marginTop: 32,
    },
});

export default History;