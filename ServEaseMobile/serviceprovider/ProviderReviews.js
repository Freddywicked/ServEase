// ProviderReviews.js
// Ratings & Reviews screen for the logged-in service provider.
// All data (summary, bars, reviews) comes from the backend via api/reviews_api.js.
// The bottom navbar is rendered by ServiceProviderNavBar (outside the screens),
// so it is NOT drawn here; we only leave room for it at the bottom.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, ScrollView, ActivityIndicator,
  StyleSheet, Platform, StatusBar,
} from 'react-native';
import RatingSummary from '../components/RatingSummary';
import { getMyReviewSummary, getMyReviews } from '../api/reviews_api';

// TODO: set these to the font names you linked.
const FONTS = {
  robotoBold: 'Roboto-Bold',
  robotoMedium: 'Roboto-Medium',
  robotoRegular: 'Roboto-Regular',
  sfPro: 'SFPro-Regular', // falls back to system font if not linked
};

// Filter chips are static UI options (not data).
const FILTERS = [
  { key: 'all', label: 'All', rating: null },
  { key: '5', label: '5 ★', rating: 5 },
  { key: '4', label: '4 ★', rating: 4 },
  { key: '3', label: '3 ★', rating: 3 },
  { key: '2', label: '2 ★', rating: 2 },
  { key: '1', label: '1 ★', rating: 1 },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const formatDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

const PAGE_SIZE = 10;

export default function ProviderReviews({ navigation }) {
  const [summary, setSummary] = useState(null);
  const [filter, setFilter] = useState('all');
  const [reviews, setReviews] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0); // ignore stale responses when switching chips quickly

  const loadSummary = useCallback(async () => {
    try {
      setSummary(await getMyReviewSummary());
    } catch (e) {
      setError('Unable to load ratings. Please try again.');
    }
  }, []);

  const loadReviews = useCallback(async (key, nextPage = 1) => {
    const id = ++requestId.current;
    const rating = FILTERS.find((f) => f.key === key)?.rating ?? null;
    nextPage === 1 ? setLoading(true) : setLoadingMore(true);
    try {
      const res = await getMyReviews({ rating, page: nextPage, limit: PAGE_SIZE });
      if (id !== requestId.current) return;
      setReviews((prev) => (nextPage === 1 ? res.reviews : [...prev, ...res.reviews]));
      setPage(nextPage);
      setHasMore(!!res.has_more);
      setError('');
    } catch (e) {
      if (id !== requestId.current) return;
      setError('Unable to load reviews. Please try again.');
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, []);

  useEffect(() => { loadSummary(); }, [loadSummary]);
  useEffect(() => { loadReviews(filter, 1); }, [filter, loadReviews]);

  const onEndReached = () => {
    if (hasMore && !loading && !loadingMore) loadReviews(filter, page + 1);
  };

  const renderReview = ({ item }) => (
    <View style={styles.review}>
      <View style={styles.reviewRow}>
        <View style={styles.avatar} />
        <Text style={styles.reviewer} numberOfLines={1}>{item.reviewer_name}</Text>
        <Text style={styles.date}>{formatDate(item.created_at)}</Text>
      </View>
      <View style={styles.stars}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Text key={n} style={[styles.reviewStar, { color: n <= item.rating ? '#FFDD03' : '#D9D9D9' }]}>★</Text>
        ))}
      </View>
      {!!item.service_availed && (
        <Text style={styles.service}>Service Availed: {item.service_availed}</Text>
      )}
      {!!item.comment && <Text style={styles.comment}>{item.comment}</Text>}
    </View>
  );

  const header = (
    <View>
      <TouchableOpacity
        onPress={() => navigation.goBack()}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        style={styles.back}
      >
        <View style={styles.chevron} />
      </TouchableOpacity>
      <Text style={styles.title}>Ratings & Reviews</Text>

      {summary && (
        <View style={styles.summaryCard}>
          <RatingSummary
            average={summary.average}
            total={summary.total}
            distribution={summary.distribution}
          />
        </View>
      )}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filters} contentContainerStyle={styles.filtersContent}>
        {FILTERS.map((f) => {
          const active = filter === f.key;
          return (
            <TouchableOpacity
              key={f.key}
              activeOpacity={0.8}
              onPress={() => setFilter(f.key)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{f.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );

  return (
    <View style={styles.screen}>
      <FlatList
        data={reviews}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderReview}
        ListHeaderComponent={header}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={styles.state} color="#183468" />
          ) : (
            <Text style={styles.stateText}>{error || 'No reviews yet.'}</Text>
          )
        }
        ListFooterComponent={loadingMore ? <ActivityIndicator style={styles.state} color="#183468" /> : null}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.4}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

const TOP = Platform.OS === 'ios' ? 62 : (StatusBar.currentHeight || 24) + 14;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { paddingHorizontal: 19, paddingTop: TOP, paddingBottom: 120 }, // room for the navbar
  back: { width: 24, height: 24, justifyContent: 'center', marginTop: 14 },
  chevron: {
    width: 11, height: 11, borderLeftWidth: 2.5, borderBottomWidth: 2.5, borderColor: '#000',
    transform: [{ rotate: '45deg' }], marginLeft: 4,
  },
  // Screen/header title: same font as ServiceProviderEditProfile.js headerTitle
  // (system font, 26 / bold / #1B2A8C). No fontFamily so fontWeight '700' applies on Android.
  title: { fontSize: 26, fontWeight: '700', color: '#1B2A8C', marginTop: 16, marginLeft: 4 },
  summaryCard: {
    marginTop: 22, backgroundColor: '#FDFFFF', borderWidth: 1, borderColor: 'rgba(179,179,179,0.46)',
    borderRadius: 10, paddingVertical: 14, paddingHorizontal: 12,
  },
  filters: { marginTop: 16, marginBottom: 12, flexGrow: 0 },
  filtersContent: { paddingRight: 4 },
  chip: {
    height: 30, paddingHorizontal: 18, borderRadius: 16, borderWidth: 1, borderColor: '#C4BEBE',
    backgroundColor: '#FFFFFF', justifyContent: 'center', marginRight: 8,
  },
  chipActive: { backgroundColor: '#183468', borderColor: '#183468' },
  chipText: { fontFamily: FONTS.robotoMedium, fontSize: 12, lineHeight: 14, color: '#032147' },
  chipTextActive: { color: '#FFFFFF' },
  review: {
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#BBBBBB', borderRadius: 14,
    paddingVertical: 10, paddingHorizontal: 14, marginBottom: 16,
  },
  reviewRow: { flexDirection: 'row', alignItems: 'center', height: 30 },
  avatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#CACACA', marginRight: 8 },
  reviewer: { flex: 1, fontFamily: FONTS.robotoBold, fontSize: 13, lineHeight: 15, color: '#032147' },
  date: { fontFamily: FONTS.robotoRegular, fontSize: 11, lineHeight: 13, color: '#586880' },
  stars: { flexDirection: 'row', marginTop: 5 },
  reviewStar: { fontSize: 15, marginRight: 3 },
  service: { fontFamily: FONTS.sfPro, fontSize: 10, lineHeight: 12, color: '#292727', marginTop: 5 },
  comment: { fontFamily: FONTS.robotoRegular, fontSize: 10, lineHeight: 12, color: '#292727', marginTop: 5 },
  state: { marginTop: 30 },
  stateText: { textAlign: 'center', marginTop: 30, fontFamily: FONTS.robotoRegular, fontSize: 12, color: '#586880' },
});