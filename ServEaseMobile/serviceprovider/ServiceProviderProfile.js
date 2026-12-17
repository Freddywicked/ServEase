import React, { useCallback, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, ActivityIndicator, Alert,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/auth_context';
import RatingSummary from '../components/RatingSummary';
import { getMyReviewSummary } from '../api/reviews_api';
import { fetchMyProviderProfile } from '../api/providerProfile';
import { setActiveMode } from '../api/client';
import { Avatar, COLORS, card } from '../components/profile_ui';
import {
  ArrowLeftRightIcon, ChevronRightIcon, LogOutIcon, SparkleIcon, TriangleAlertIcon, UserRoundIcon,
} from '../assets/icons';

const mapProfile = (p = {}) => ({
  name: p.fullName || '',
  title: p.specialty || '',
  years: p.yearsExperience ?? null,
  avatarUrl: p.photoUrl || null,
  email: p.account?.email || '',
  address: p.account?.address || '',
  phone: p.account?.phoneNumber || '',
  category: p.specialty || '',
  availability: [
    Array.isArray(p.other?.availabilityDays) ? p.other.availabilityDays.join(', ') : '',
    p.other?.availabilityHours || '',
  ].filter(Boolean).join(' · '),
  companyAddress: p.other?.companyAddress || '',
  companyName: p.other?.companyName || '',
});

const Section = ({ title, rows }) => (
  <View style={styles.section}>
    <Text style={styles.cardTitle}>{title}</Text>
    {rows.map(([label, value], i) => (
      <View key={label} style={[styles.row, i < rows.length - 1 && styles.divider]}>
        <Text style={styles.fieldLabel}>{label}</Text>
        <Text style={styles.fieldValue}>{value || '—'}</Text>
      </View>
    ))}
  </View>
);

export default function ServiceProviderProfile({ navigation }) {
  const { signOut, refreshUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Reload on focus so new reviews / edited details appear when coming back.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        try {
          const [p, s] = await Promise.all([fetchMyProviderProfile(), getMyReviewSummary()]);
          if (!active) return;
          setProfile(mapProfile(p?.provider || p));
          setSummary(s);
          setError('');
        } catch (e) {
          if (active) setError('Unable to load your profile. Please try again.');
        } finally {
          if (active) setLoading(false);
        }
      })();
      return () => { active = false; };
    }, [])
  );

  if (loading) {
    return <View style={[styles.screen, styles.center]}><ActivityIndicator color={COLORS.title} /></View>;
  }
  if (!profile) {
    return <View style={[styles.screen, styles.center]}><Text style={styles.error}>{error}</Text></View>;
  }

  const hasReviews = (summary?.total ?? 0) > 0;
  const years = profile.years;

  const switchToCustomer = async () => {
    try {
      await setActiveMode('customer');
      await refreshUser();
      navigation.reset({ index: 0, routes: [{ name: 'CustomerDashboard' }] });
    } catch (e) {
      Alert.alert('Unable to switch account', e.message || 'Please try again.');
    }
  };

  const logout = () => {
    Alert.alert('Log out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log out',
        style: 'destructive',
        onPress: async () => {
          await signOut();
          navigation.reset({ index: 0, routes: [{ name: 'LoginScreen' }] });
        },
      },
    ]);
  };

  const menu = [
    { label: 'Edit Profile', Icon: UserRoundIcon, onPress: () => navigation.navigate('ServiceProviderEditProfile') },
    { label: 'Switch as Customer', Icon: ArrowLeftRightIcon, onPress: switchToCustomer },
    { label: 'Report a Problem', Icon: TriangleAlertIcon, onPress: () => navigation.navigate('ReportProblemServiceProvider'), color: COLORS.warn, tint: COLORS.warnSoft },
    { label: 'Log out', Icon: LogOutIcon, onPress: logout, color: COLORS.danger, tint: COLORS.dangerSoft, textColor: COLORS.danger },
  ];

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>Profile</Text>

        <View style={styles.header}>
          <Avatar uri={profile.avatarUrl} name={profile.name} size={84} />
          <View style={styles.headerText}>
            <Text style={styles.name}>{profile.name}</Text>
            {!!profile.title && <Text style={styles.sub}>{profile.title}</Text>}
            {years != null && (
              <Text style={styles.sub}>{years} {Number(years) === 1 ? 'year' : 'years'} experience</Text>
            )}
          </View>
        </View>

        <View style={styles.insights}>
          <View style={styles.iconBox}>
            <SparkleIcon width={22} height={22} color={COLORS.blue} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.sub}>AI summary insights</Text>
            <Text style={styles.insightsText}>
              {hasReviews && summary?.positive_feedback_percent != null
                ? `${summary.positive_feedback_percent}% positive feedback`
                : 'No feedback yet'}
            </Text>
            <View style={styles.tags}>
              {(summary?.tags || []).slice(0, 2).map((t) => (
                <View key={t} style={styles.tag}><Text style={styles.tagText}>{t}</Text></View>
              ))}
            </View>
          </View>
        </View>

        <View style={styles.ratingsHeader}>
          <Text style={styles.cardTitle}>Ratings</Text>
          <TouchableOpacity style={styles.viewButton} onPress={() => navigation.navigate('ProviderReviews')}>
            <Text style={styles.viewRatings}>View ratings</Text>
            <ChevronRightIcon width={16} height={16} color={COLORS.blue} />
          </TouchableOpacity>
        </View>
        <View style={styles.ratingsCard}>
          <RatingSummary
            compact
            average={summary?.average}
            total={summary?.total}
            distribution={summary?.distribution}
          />
        </View>

        <Section
          title="Account details"
          rows={[['Email', profile.email], ['Phone', profile.phone], ['Address', profile.address]]}
        />
        <Section
          title="Other details"
          rows={[
            ['Category', profile.category], ['Availability', profile.availability],
            ['Company name', profile.companyName], ['Company address', profile.companyAddress],
          ]}
        />

        <View style={styles.menuCard}>
          {menu.map(({ label, Icon, onPress, color = COLORS.blue, tint = COLORS.blueSoft, textColor }, i) => (
            <TouchableOpacity
              key={label}
              style={[styles.menuItem, i < menu.length - 1 && styles.divider]}
              onPress={onPress}
              accessibilityRole="button"
            >
              <View style={[styles.iconBox, { backgroundColor: tint }]}>
                <Icon width={22} height={22} color={color} />
              </View>
              <Text style={[styles.menuLabel, textColor && { color: textColor }]}>{label}</Text>
              <ChevronRightIcon width={18} height={18} color={COLORS.chevron} />
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}


const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: COLORS.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  error: { fontSize: 14, color: COLORS.muted },
  content: { paddingHorizontal: 20, paddingTop: 28, paddingBottom: 120 },
  title: { fontSize: 28, fontWeight: '700', color: COLORS.title, marginBottom: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  headerText: { flex: 1 },
  name: { fontSize: 21, fontWeight: '700', color: COLORS.ink },
  sub: { fontSize: 14, color: COLORS.muted, marginTop: 2 },
  insights: { ...card, flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 14, marginTop: 16 },
  insightsText: { fontSize: 16, fontWeight: '700', color: COLORS.ink },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  tag: { backgroundColor: '#E6EFFD', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  tagText: { fontSize: 12, fontWeight: '600', color: '#1A4FA3' },
  ratingsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  viewButton: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  viewRatings: { fontSize: 14, fontWeight: '600', color: COLORS.blue },
  ratingsCard: { ...card, padding: 16 },
  section: { ...card, marginTop: 14, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: COLORS.ink },
  row: { paddingVertical: 8 },
  divider: { borderBottomWidth: 1, borderBottomColor: '#EEF1F6' },
  fieldLabel: { fontSize: 12, color: COLORS.muted },
  fieldValue: { fontSize: 15, fontWeight: '600', color: COLORS.ink, marginTop: 1 },
  menuCard: { ...card, marginTop: 14, paddingHorizontal: 16 },
  menuItem: { flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 14 },
  iconBox: { width: 40, height: 40, borderRadius: 12, backgroundColor: COLORS.blueSoft, alignItems: 'center', justifyContent: 'center' },
  menuLabel: { flex: 1, fontSize: 15, fontWeight: '500', color: COLORS.ink },
});