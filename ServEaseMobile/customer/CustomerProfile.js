import React from 'react';
import { Alert, View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth, VERIFIED_STATUS } from '../context/auth_context';
import { setActiveMode } from '../api/client';
import { Avatar, RoleChip, COLORS, card, roleLabelOf } from '../components/profile_ui';
import {
    ArrowLeftRightIcon, BriefcaseBusinessIcon, ChevronRightIcon, ClockIcon, LogOutIcon,
    TriangleAlertIcon, UserPenIcon,
} from '../assets/icons';

export const SWITCH_TO_PROVIDER_LABEL = 'Switch as Service Provider';

const CustomerProfile = ({ navigation }) => {
    const { user, provider, refreshUser, signOut } = useAuth();

    const name = user?.name || '';
    const email = user?.email || '';
    const address = user?.address || '';
    const phone = user?.phone_number || '';
    const hasProviderAccount = provider?.verification_status === VERIFIED_STATUS;
    const isApplicationPending = provider?.verification_status === 'pending';

    const handleEditProfile = () => {
        navigation.navigate('CustomerEditProfile');
    };

    const handleApplyAsServiceProvider = () => {
        navigation.navigate('ServiceProviderServiceCategory');
    };

    const handleReportProblem = () => {
        navigation.navigate('ReportProblemCustomer');
    };

    const handleSwitchAccount = async () => {
        try {
            await setActiveMode('service_provider');
            await refreshUser();
            navigation.reset({
                index: 0,
                routes: [{ name: 'ServiceProviderDashboard' }],
            });
        } catch (error) {
            Alert.alert('Unable to switch account', error.message || 'Please try again.');
        }
    };

    const handleLogout = () => {
        Alert.alert('Log out', 'Are you sure you want to log out?', [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Log out',
                style: 'destructive',
                onPress: async () => {
                    await signOut();
                    navigation.reset({
                        index: 0,
                        routes: [{ name: 'LoginScreen' }],
                    });
                },
            },
        ]);
    };

    const details = [['Email', email], ['Phone', phone], ['Address', address]];

    let providerRow;
    if (hasProviderAccount) {
        providerRow = { Icon: ArrowLeftRightIcon, label: SWITCH_TO_PROVIDER_LABEL, onPress: handleSwitchAccount };
    } else if (isApplicationPending) {
        providerRow = { Icon: ClockIcon, label: 'Application Under Review' };
    } else {
        providerRow = { Icon: BriefcaseBusinessIcon, label: 'Apply as Service Provider', onPress: handleApplyAsServiceProvider };
    }

    const menu = [
        { Icon: UserPenIcon, label: 'Edit Profile', onPress: handleEditProfile },
        providerRow,
        { Icon: TriangleAlertIcon, label: 'Report a problem', onPress: handleReportProblem, color: COLORS.warn, tint: COLORS.warnSoft },
        { Icon: LogOutIcon, label: 'Log out', onPress: handleLogout, color: COLORS.danger, tint: COLORS.dangerSoft, textColor: COLORS.danger },
    ];

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                <Text style={styles.headerTitle}>Profile</Text>

                <View style={styles.profileHeader}>
                    <Avatar uri={user?.photoUrl} name={name} size={84} />
                    <Text style={styles.name}>{name}</Text>
                    <RoleChip label={roleLabelOf(user?.role)} />
                </View>

                <View style={styles.detailsCard}>
                    <Text style={styles.detailsTitle}>Account Details</Text>
                    {details.map(([label, value], i) => (
                        <View key={label} style={[styles.detailsRow, i < details.length - 1 && styles.divider]}>
                            <Text style={styles.detailsLabel}>{label}</Text>
                            <Text style={styles.detailsValue}>{value || '—'}</Text>
                        </View>
                    ))}
                </View>

                <View style={styles.menuCard}>
                    {menu.map(({ Icon, label, onPress, color = COLORS.blue, tint = COLORS.blueSoft, textColor }, i) => (
                        <TouchableOpacity
                            key={label}
                            style={[styles.menuItem, i < menu.length - 1 && styles.divider, !onPress && styles.menuItemPending]}
                            onPress={onPress}
                            disabled={!onPress}
                            accessibilityRole="button"
                            accessibilityLabel={label}
                        >
                            <View style={[styles.menuIconBox, { backgroundColor: tint }]}>
                                <Icon width={22} height={22} color={color} />
                            </View>
                            <Text style={[styles.menuLabel, textColor && { color: textColor }]}>{label}</Text>
                            {onPress ? <ChevronRightIcon width={18} height={18} color={COLORS.chevron} /> : null}
                        </TouchableOpacity>
                    ))}
                </View>
            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: COLORS.bg },
    scrollContent: { paddingHorizontal: 20, paddingTop: 28, paddingBottom: 120 }, // clears the bottom navbar
    headerTitle: { fontSize: 28, fontWeight: '700', color: COLORS.title, marginBottom: 10 },
    profileHeader: { alignItems: 'center' },
    name: { fontSize: 20, fontWeight: '700', color: COLORS.ink, marginTop: 10, marginBottom: 4 },
    detailsCard: { ...card, marginTop: 14, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
    detailsTitle: { fontSize: 16, fontWeight: '700', color: COLORS.ink },
    detailsRow: { paddingVertical: 8 },
    divider: { borderBottomWidth: 1, borderBottomColor: '#EEF1F6' },
    detailsLabel: { fontSize: 12, color: COLORS.muted },
    detailsValue: { fontSize: 15, fontWeight: '600', color: COLORS.ink, marginTop: 1 },
    menuCard: { ...card, marginTop: 14, paddingHorizontal: 16 },
    menuItem: { flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 14 },
    menuItemPending: { opacity: 0.5 },
    menuIconBox: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    menuLabel: { flex: 1, fontSize: 15, fontWeight: '500', color: COLORS.ink },
});

export default CustomerProfile;