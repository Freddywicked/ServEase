import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Image, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { getCategories, browseServiceProviders } from '../api/servicerequest_api';
import { SearchIcon, PinIcon, StarIcon, ShieldIcon } from '../assets/icons';

// Local palette (this screen is self-contained on purpose).
const C = {
    bg: '#F5F7FB',
    ink: '#0B1B4D',
    navy: '#0A1F7A',
    blue: '#0057B8',
    teal: '#00897B',
    muted: '#5B6475',
    border: '#E3E8F2',
    cardBorder: '#E6EAF2',
    star: '#B7791F',
    availableBg: '#E3F6EA',
    availableFg: '#176B3A',
    unavailableBg: '#FDECEA',
    unavailableFg: '#C62828',
};

const SEARCH_DEBOUNCE_MS = 400;

// Fixed chips shown first. The category chips after them come from the backend.
const STATIC_FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'available', label: 'Available' },
    { id: 'top_rated', label: 'Top-rated' },
];

const getInitials = (name) => {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
};

const Avatar = ({ name, uri, size = 48 }) => {
    const box = { width: size, height: size, borderRadius: size / 2 };
    if (uri) return <Image source={{ uri }} style={[box, styles.avatarImage]} />;
    return (
        <LinearGradient colors={[C.blue, C.teal]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[box, styles.avatarFallback]}>
            <Text style={styles.avatarText}>{getInitials(name)}</Text>
        </LinearGradient>
    );
};

const FindServiceProvider = ({ navigation }) => {
    const [categories, setCategories] = useState([]);
    const [selectedFilter, setSelectedFilter] = useState(STATIC_FILTERS[0]);
    const [searchQuery, setSearchQuery] = useState('');
    const [providers, setProviders] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const latestRequest = useRef(0); // ignores responses that arrive after a newer request

    const filterChips = [
        ...STATIC_FILTERS,
        ...categories.map((label) => ({ id: `category:${label}`, label, category: label })),
    ];

    const loadProviders = useCallback(async (filter, query) => {
        const requestId = ++latestRequest.current;
        setIsLoading(true);
        setLoadError('');
        try {
            const params = {};
            const search = query.trim();
            if (search) params.search = search;
            if (filter.category) params.category = filter.category;
            if (filter.id === 'available') params.available = true;
            if (filter.id === 'top_rated') params.sort = 'rating';

            let list = await browseServiceProviders(params);

            // Safety net in case the endpoint ignores `available` / `sort`.
            if (filter.id === 'available') list = list.filter((provider) => provider.available);
            if (filter.id === 'top_rated') list = [...list].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));

            if (requestId !== latestRequest.current) return;
            setProviders(list);
        } catch (error) {
            if (requestId !== latestRequest.current) return;
            setProviders([]);
            setLoadError(error.message || 'Could not load service providers.');
        } finally {
            if (requestId === latestRequest.current) setIsLoading(false);
        }
    }, []);

    // Category chips: once on mount (the row falls back to just the fixed chips).
    useEffect(() => {
        getCategories()
            .then((list) => setCategories(list.map((c) => c.label)))
            .catch(() => {});
    }, []);

    useEffect(() => {
        const timer = setTimeout(
            () => loadProviders(selectedFilter, searchQuery),
            searchQuery.trim() ? SEARCH_DEBOUNCE_MS : 0,
        );
        return () => clearTimeout(timer);
    }, [selectedFilter, searchQuery, loadProviders]);

    const skipFirstFocus = useRef(true);
    useEffect(() => {
        const unsubscribe = navigation.addListener('focus', () => {
            if (skipFirstFocus.current) {
                skipFirstFocus.current = false;
                return;
            }
            loadProviders(selectedFilter, searchQuery);
        });
        return unsubscribe;
    }, [navigation, loadProviders, selectedFilter, searchQuery]);

    const handleProviderPress = (provider) => {
        navigation.navigate('ProviderDetails', { providerId: provider.id, provider });
    };

    const renderProviderCard = (provider) => (
        <TouchableOpacity
            key={provider.id}
            style={styles.providerCard}
            onPress={() => handleProviderPress(provider)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={`${provider.name}, ${provider.available ? 'available' : 'unavailable'}. View profile`}
        >
            <Avatar name={provider.name} uri={provider.photoUrl} />

            <View style={styles.cardBody}>
                <View style={styles.nameRow}>
                    <Text style={styles.providerName} numberOfLines={1}>{provider.name}</Text>
                    <View accessible accessibilityRole="image" accessibilityLabel="Verified">
                        <ShieldIcon width={16} height={16} color={C.blue} />
                    </View>
                </View>

                <View style={styles.locationRow}>
                    <PinIcon width={14} height={14} color={C.muted} />
                    <Text style={styles.locationText} numberOfLines={1}>{provider.locationName}</Text>
                </View>

                <View style={styles.bottomRow}>
                    <View style={styles.ratingRow}>
                        <StarIcon width={14} height={14} color={C.star} />
                        <Text style={styles.ratingValue}>{provider.rating ?? '—'}</Text>
                        <Text style={styles.ratingLabel}>· Reviews</Text>
                    </View>
                    <View
                        style={[
                            styles.availabilityChip,
                            { backgroundColor: provider.available ? C.availableBg : C.unavailableBg },
                        ]}
                    >
                        <Text
                            style={[
                                styles.availabilityText,
                                { color: provider.available ? C.availableFg : C.unavailableFg },
                            ]}
                        >
                            {provider.available ? 'Available' : 'Unavailable'}
                        </Text>
                    </View>
                </View>
            </View>
        </TouchableOpacity>
    );

    const renderBody = () => {
        if (isLoading) return <ActivityIndicator color={C.blue} style={styles.loader} />;
        if (loadError) {
            return (
                <TouchableOpacity onPress={() => loadProviders(selectedFilter, searchQuery)}>
                    <Text style={styles.emptyText}>Couldn't load providers. Tap to retry.{'\n'}{loadError}</Text>
                </TouchableOpacity>
            );
        }
        if (providers.length === 0) {
            return (
                <Text style={styles.emptyText}>
                    {searchQuery.trim()
                        ? `No service providers found for "${searchQuery.trim()}".`
                        : 'No verified service providers found.'}
                </Text>
            );
        }
        return providers.map(renderProviderCard);
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView
                contentContainerStyle={styles.scrollContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
            >
                <Text style={styles.headerTitle} accessibilityRole="header">Find Service Providers</Text>

                <View style={styles.searchBox}>
                    <SearchIcon width={20} height={20} color={C.muted} />
                    <TextInput
                        style={styles.searchInput}
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        placeholder="Search services or service providers..."
                        placeholderTextColor="#727272"
                        returnKeyType="search"
                        autoCorrect={false}
                        autoCapitalize="none"
                        clearButtonMode="while-editing"
                        multiline={false}
                        numberOfLines={1}
                        allowFontScaling={false}
                        accessibilityLabel="Search services or service providers"
                    />
                </View>

                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    style={styles.chipScroll}
                    contentContainerStyle={styles.chipRow}
                >
                    {filterChips.map((chip) => {
                        const isSelected = chip.id === selectedFilter.id;
                        return (
                            <TouchableOpacity
                                key={chip.id}
                                style={[styles.chip, isSelected && styles.chipSelected]}
                                onPress={() => setSelectedFilter(chip)}
                                accessibilityRole="button"
                                accessibilityState={{ selected: isSelected }}
                            >
                                <Text style={[styles.chipText, isSelected && styles.chipTextSelected]}>{chip.label}</Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>

                <View style={styles.list}>{renderBody()}</View>
            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: C.bg,
    },
    scrollContent: {
        paddingTop: 28,
        paddingBottom: 24,
    },
    headerTitle: {
        fontSize: 28,
        lineHeight: 34,
        fontWeight: '700',
        color: C.navy,
        paddingHorizontal: 20,
        marginBottom: 14,
        letterSpacing: -0.28,
    },
    searchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        height: 48,
        marginHorizontal: 20,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 24,
        paddingHorizontal: 16,
    },
    searchInput: {
        flex: 1,
        marginLeft: 10,
        paddingVertical: 0,
        fontSize: 14,
        color: C.ink,
        textAlignVertical: 'center',
        includeFontPadding: false,
    },
    chipScroll: {
        marginTop: 12,
        flexGrow: 0,
    },
    chipRow: {
        paddingHorizontal: 20,
        paddingRight: 32,
    },
    chip: {
        height: 44,
        paddingHorizontal: 18,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: C.border,
        borderRadius: 22,
        marginRight: 8,
    },
    chipSelected: {
        backgroundColor: C.navy,
        borderColor: C.navy,
    },
    chipText: {
        fontSize: 13,
        fontWeight: '600',
        color: C.ink,
    },
    chipTextSelected: {
        color: '#FFFFFF',
    },
    list: {
        marginTop: 4,
        paddingHorizontal: 20,
    },
    loader: {
        marginTop: 24,
    },
    emptyText: {
        fontSize: 14,
        color: C.muted,
        textAlign: 'center',
        marginTop: 24,
        lineHeight: 20,
    },
    providerCard: {
        flexDirection: 'row',
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: C.cardBorder,
        borderRadius: 20,
        padding: 14,
        marginTop: 10,
        shadowColor: C.navy,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 1,
    },
    avatarImage: {
        backgroundColor: '#D9D9D9',
    },
    avatarFallback: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    avatarText: {
        fontSize: 15,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    cardBody: {
        flex: 1,
        minWidth: 0,
        marginLeft: 12,
    },
    nameRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    providerName: {
        flexShrink: 1,
        fontSize: 15,
        lineHeight: 20,
        fontWeight: '600',
        color: C.ink,
        marginRight: 6,
    },
    locationRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 3,
    },
    locationText: {
        flex: 1,
        fontSize: 13,
        lineHeight: 18,
        color: C.muted,
        marginLeft: 4,
    },
    bottomRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 8,
    },
    ratingRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    ratingValue: {
        fontSize: 13,
        fontWeight: '600',
        color: C.ink,
        marginLeft: 4,
    },
    ratingLabel: {
        fontSize: 13,
        color: C.muted,
        marginLeft: 4,
    },
    availabilityChip: {
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 4,
    },
    availabilityText: {
        fontSize: 12,
        lineHeight: 16,
        fontWeight: '600',
    },
});

export default FindServiceProvider;