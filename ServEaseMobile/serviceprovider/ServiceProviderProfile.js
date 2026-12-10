// ServiceProviderProfile.js
// Provider profile, refined to the latest Figma:
//  - AI Summary Insights (positive feedback % + tags)  <- backend
//  - NEW Ratings container (summary bars + "View Ratings" -> ProviderReviews) <- backend
//  - Account Details / Other Details                    <- backend
//  - Edit Profile / Switch to Customer / Report a problem / Log out
// No hard-coded data: every value shown comes from the backend.
import React, { useCallback, useState } from 'react';
import {
  View, Text, Image, ScrollView, TouchableOpacity, ActivityIndicator, Alert,
  StyleSheet, Platform, StatusBar,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/auth_context';
import RatingSummary from '../components/RatingSummary';
import { getMyReviewSummary } from '../api/reviews_api';
import { fetchMyProviderProfile } from '../api/providerProfile';
import { setActiveMode } from '../api/client';

// TODO: set these to the font names you linked.
const FONTS = {
  robotoBold: 'Roboto-Bold',
  quicksandBold: 'Quicksand-Bold',
  sfPro: 'SFPro-Regular',
  sfProBold: 'SFPro-Bold',
  sfProItalic: 'SFPro-Italic',
};

const ICONS = {
  edit: require('../assets/icon_edit_profile.png'),
  switchAccount: require('../assets/icon_switch_account.png'),
  report: require('../assets/icon_report.png'),
  logout: require('../assets/icon_exit.png'),
};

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

const Field = ({ label, value, style }) => (
  <View style={style}>
    <Text style={styles.fieldLabel}>{label}</Text>
    <Text style={styles.fieldValue}>{value || '—'}</Text>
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
    return <View style={[styles.screen, styles.center]}><ActivityIndicator color="#183468" /></View>;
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
    { key: 'edit', label: 'Edit Profile', icon: ICONS.edit, onPress: () => navigation.navigate('ServiceProviderEditProfile') },
    { key: 'switch', label: 'Switch as Customer', icon: ICONS.switchAccount, onPress: () => switchToCustomer?.() },
    { key: 'report', label: 'Report a Problem', icon: ICONS.report, onPress: () => navigation.navigate('ReportProblemServiceProvider') },
    { key: 'logout', label: 'Log out', icon: ICONS.logout, onPress: () => logout?.() },
  ];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={styles.title}>Profile</Text>

      {/* Header */}
      <View style={styles.header}>
        <View>
          {profile.avatarUrl
            ? <Image source={{ uri: profile.avatarUrl }} style={styles.avatar} />
            : <View style={styles.avatar} />}
          <TouchableOpacity
            style={styles.avatarEdit}
            onPress={() => navigation.navigate('ServiceProviderEditProfile')}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Image source={ICONS.edit} style={styles.avatarEditIcon} />
          </TouchableOpacity>
        </View>
        <View style={styles.headerText}>
          <Text style={styles.name}>{profile.name}</Text>
          {!!profile.title && <Text style={styles.specialty}>{profile.title}</Text>}
          {years != null && (
            <Text style={styles.years}>{years} {Number(years) === 1 ? 'year' : 'years'} experience</Text>
          )}
        </View>
      </View>

      {/* AI Summary Insights */}
      <View style={styles.insights}>
        <View style={{ flexShrink: 1 }}>
          <Text style={styles.insightsTitle}>AI Summary Insights</Text>
          <Text style={styles.insightsText}>
            {hasReviews && summary?.positive_feedback_percent != null
              ? `${summary.positive_feedback_percent}% Positive Feedback`
              : 'No feedback yet'}
          </Text>
        </View>
        <View style={styles.tags}>
          {(summary?.tags || []).slice(0, 2).map((t) => (
            <View key={t} style={styles.tag}><Text style={styles.tagText}>{t}</Text></View>
          ))}
        </View>
      </View>

      {/* Ratings container (NEW) */}
      <View style={[styles.card, { marginTop: 22 }]}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>Ratings</Text>
          <TouchableOpacity onPress={() => navigation.navigate('ProviderReviews')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Text style={styles.viewRatings}>View Ratings</Text>
          </TouchableOpacity>
        </View>
        <RatingSummary
          compact
          average={summary?.average}
          total={summary?.total}
          distribution={summary?.distribution}
        />
      </View>

      {/* Account Details */}
      <View style={[styles.card, { marginTop: 12 }]}>
        <Text style={styles.cardTitle}>Account Details</Text>
        <View style={styles.cols}>
          <Field label="Email Address" value={profile.email} style={styles.col} />
          <Field label="Address Details" value={profile.address} style={styles.col} />
          <Field label="Phone Number" value={profile.phone} style={styles.col} />
        </View>
      </View>

      {/* Other Details */}
      <View style={[styles.card, { marginTop: 12 }]}>
        <Text style={styles.cardTitle}>Other Details</Text>
        <View style={styles.cols2}>
          <Field label="Category" value={profile.category} style={styles.col2} />
          <Field label="Availability" value={profile.availability} style={styles.col2} />
        </View>
        <View style={[styles.cols2, { marginTop: 14 }]}>
          <Field label="Company Address" value={profile.companyAddress} style={styles.col2} />
          <Field label="Company Name" value={profile.companyName} style={styles.col2} />
        </View>
      </View>

      {/* Menu */}
      <View style={styles.menu}>
        {menu.map((m) => (
          <TouchableOpacity key={m.key} style={styles.menuItem} onPress={m.onPress} activeOpacity={0.7}>
            <Image source={m.icon} style={styles.menuIcon} resizeMode="contain" />
            <Text style={styles.menuLabel}>{m.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </ScrollView>
  );
}

const TOP = Platform.OS === 'ios' ? 62 : (StatusBar.currentHeight || 24) + 14;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  center: { alignItems: 'center', justifyContent: 'center' },
  error: { fontFamily: FONTS.sfPro, fontSize: 12, color: '#484040' },
  content: { paddingHorizontal: 24, paddingTop: TOP, paddingBottom: 120 }, // room for the navbar
  // Screen/header title: same font as ServiceProviderEditProfile.js headerTitle
  // (system font, 26 / bold / #1B2A8C). No fontFamily so fontWeight '700' applies on Android.
  title: { fontSize: 26, fontWeight: '700', color: '#1B2A8C', marginTop: 24 },

  header: { flexDirection: 'row', alignItems: 'center', marginTop: 22 },
  avatar: { width: 71, height: 71, borderRadius: 36, backgroundColor: '#D9D9D9' },
  avatarEdit: {
    position: 'absolute', right: -2, bottom: -2, width: 20, height: 20, borderRadius: 10,
    backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
  },
  avatarEditIcon: { width: 14, height: 14, resizeMode: 'contain' },
  headerText: { flex: 1, marginLeft: 16 },
  name: { fontFamily: FONTS.sfProBold, fontSize: 16, lineHeight: 19, color: '#484040' },
  specialty: { fontFamily: FONTS.sfProItalic, fontStyle: 'italic', fontSize: 12, lineHeight: 14, color: '#484040', marginTop: 2 },
  years: { fontFamily: FONTS.sfPro, fontSize: 12, lineHeight: 14, color: '#484040', marginTop: 2 },

  insights: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 12 },
  insightsTitle: { fontFamily: FONTS.sfProBold, fontSize: 12, lineHeight: 14, color: '#484040' },
  insightsText: { fontFamily: FONTS.sfPro, fontSize: 12, lineHeight: 14, color: '#484040', marginTop: 4 },
  tags: { flexDirection: 'row' },
  tag: {
    height: 21, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: '#818080',
    backgroundColor: '#FFFFFF', justifyContent: 'center', marginLeft: 4,
  },
  tagText: { fontFamily: FONTS.sfPro, fontSize: 9, lineHeight: 11, color: '#484040', textAlign: 'center' },

  card: {
    backgroundColor: '#FDFFFF', borderWidth: 1, borderColor: 'rgba(0,0,0,0.46)',
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10,
  },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  cardTitle: { fontFamily: FONTS.quicksandBold, fontSize: 11, lineHeight: 14, color: '#292727' },
  viewRatings: { fontFamily: FONTS.sfProBold, fontSize: 9, lineHeight: 11, color: '#18315B', textDecorationLine: 'underline' },

  cols: { flexDirection: 'row', marginTop: 8 },
  col: { flex: 1, paddingRight: 6 },
  cols2: { flexDirection: 'row', marginTop: 8 },
  col2: { flex: 1, paddingRight: 8 },
  fieldLabel: { fontFamily: FONTS.sfPro, fontSize: 10, lineHeight: 17, color: '#484040' },
  fieldValue: { fontFamily: FONTS.sfProBold, fontSize: 10, lineHeight: 17, color: '#000000' },

  menu: { marginTop: 28 },
  menuItem: { flexDirection: 'row', alignItems: 'center', height: 36, marginBottom: 8, paddingLeft: 4 },
  menuIcon: { width: 24, height: 24, marginRight: 18 },
  menuLabel: { fontFamily: FONTS.sfPro, fontSize: 13, lineHeight: 16, color: '#484040' },
});