import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, ScrollView, ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import RatingSummary from '../components/RatingSummary';
import { getMyReviewSummary, getMyReviews } from '../api/reviews_api';
import { COLORS, card } from '../components/profile_ui';
import { ChevronLeftIcon } from '../assets/icons';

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
        <View style={styles.avatar}>
          <Text style={styles.initial}>{(item.reviewer_name || '').trim().charAt(0).toUpperCase()}</Text>
        </View>
        <View style={styles.who}>
          <Text style={styles.reviewer} numberOfLines={1}>{item.reviewer_name}</Text>
          <Text style={styles.date}>{formatDate(item.created_at)}</Text>
        </View>
        <View style={styles.stars} accessible accessibilityLabel={`${item.rating} out of 5 stars`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Text key={n} style={[styles.star, n <= item.rating && styles.starOn]}>★</Text>
          ))}
        </View>
      </View>
      {!!item.service_availed && (
        <View style={styles.service}>
          <Text style={styles.serviceText}>Service availed: {item.service_availed}</Text>
        </View>
      )}
      <Text style={item.comment ? styles.comment : styles.noComment}>{item.comment || 'No written review'}</Text>
    </View>
  );

  const header = (
    <View>
      <TouchableOpacity
        onPress={() => navigation.goBack()}
        style={styles.back}
        accessibilityRole="button"
        accessibilityLabel="Go back"
      >
        <ChevronLeftIcon width={22} height={22} color={COLORS.title} />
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
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{f.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <FlatList
        data={reviews}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderReview}
        ListHeaderComponent={header}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={styles.state} color={COLORS.title} />
          ) : (
            <Text style={styles.stateText}>{error || 'No reviews yet.'}</Text>
          )
        }
        ListFooterComponent={loadingMore ? <ActivityIndicator style={styles.state} color={COLORS.title} /> : null}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.4}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 120 }, // room for the navbar
  back: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.surface,
    borderWidth: 1, borderColor: '#E3E8F2', alignItems: 'center', justifyContent: 'center',
  },
  title: { fontSize: 28, fontWeight: '700', color: COLORS.title, marginTop: 12, marginBottom: 14 },
  summaryCard: { ...card, padding: 16 },
  filters: { marginVertical: 14, flexGrow: 0 },
  filtersContent: { gap: 8 },
  chip: {
    height: 44, paddingHorizontal: 18, borderRadius: 22, borderWidth: 1, borderColor: '#E3E8F2',
    backgroundColor: COLORS.surface, justifyContent: 'center',
  },
  chipActive: { backgroundColor: COLORS.title, borderColor: COLORS.title },
  chipText: { fontSize: 13, fontWeight: '600', color: COLORS.ink },
  chipTextActive: { color: '#FFFFFF' },
  review: { ...card, padding: 16, marginBottom: 12 },
  reviewRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 42, height: 42, borderRadius: 21, backgroundColor: '#C9D1E0',
    alignItems: 'center', justifyContent: 'center',
  },
  initial: { fontSize: 14, fontWeight: '700', color: COLORS.title },
  who: { flex: 1 },
  reviewer: { fontSize: 15, fontWeight: '600', color: COLORS.ink },
  date: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
  stars: { flexDirection: 'row' },
  star: { fontSize: 16, color: '#D5DAE5' },
  starOn: { color: '#E2A82C' },
  service: {
    alignSelf: 'flex-start', backgroundColor: '#E6EFFD', borderRadius: 999,
    paddingHorizontal: 10, paddingVertical: 4, marginTop: 8,
  },
  serviceText: { fontSize: 12, fontWeight: '600', color: '#1A4FA3' },
  comment: { fontSize: 14, lineHeight: 20, color: COLORS.ink, marginTop: 6 },
  noComment: { fontSize: 13, fontStyle: 'italic', color: COLORS.muted, marginTop: 6 },
  state: { marginTop: 30 },
  stateText: { textAlign: 'center', marginTop: 30, fontSize: 14, color: COLORS.muted },
});