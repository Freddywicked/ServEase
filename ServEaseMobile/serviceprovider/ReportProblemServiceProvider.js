import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, card } from '../components/profile_ui';
import { ChevronLeftIcon, ChevronRightIcon, FlagIcon, ShieldIcon, TriangleAlertIcon } from '../assets/icons';

const OPTIONS = [
    {
        route: 'ReportSystemErrorServiceProvider', title: 'Report a system error',
        text: 'Something in the app is not working as expected.',
        Icon: TriangleAlertIcon, color: COLORS.warn, tint: COLORS.warnSoft,
    },
    {
        route: 'ReportUserServiceProvider', title: 'Report a user',
        text: 'A customer or service provider behaved badly.',
        Icon: FlagIcon, color: COLORS.danger, tint: COLORS.dangerSoft,
    },
];

const ReportProblemServiceProvider = ({ navigation, route }) => {
    const params = route?.params;

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                <TouchableOpacity
                    style={styles.backButton}
                    onPress={() => navigation.goBack()}
                    accessibilityRole="button"
                    accessibilityLabel="Go back"
                >
                    <ChevronLeftIcon width={22} height={22} color={COLORS.title} />
                </TouchableOpacity>

                <Text style={styles.headerTitle}>Report a Problem</Text>
                <Text style={styles.question}>What would you like to report?</Text>

                {OPTIONS.map(({ route: target, title, text, Icon, color, tint }) => (
                    <TouchableOpacity
                        key={target}
                        style={styles.option}
                        activeOpacity={0.85}
                        onPress={() => navigation.navigate(target, params)}
                        accessibilityRole="button"
                    >
                        <View style={[styles.iconBox, { backgroundColor: tint }]}>
                            <Icon width={26} height={26} color={color} />
                        </View>
                        <View style={styles.optionText}>
                            <Text style={styles.optionTitle}>{title}</Text>
                            <Text style={styles.optionSub}>{text}</Text>
                        </View>
                        <ChevronRightIcon width={20} height={20} color={COLORS.chevron} />
                    </TouchableOpacity>
                ))}

                <View style={styles.note}>
                    <ShieldIcon width={18} height={18} color={COLORS.blue} />
                    <Text style={styles.noteText}>Reports are sent to the ServEase team for review.</Text>
                </View>
            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: COLORS.bg },
    scrollContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 140 }, // clears the bottom navbar
    backButton: {
        width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.surface,
        borderWidth: 1, borderColor: '#E3E8F2', alignItems: 'center', justifyContent: 'center',
    },
    headerTitle: { fontSize: 28, fontWeight: '700', color: COLORS.title, marginTop: 14 },
    question: { fontSize: 16, color: COLORS.muted, marginTop: 6, marginBottom: 10 },
    option: { ...card, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 18, marginTop: 14 },
    iconBox: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    optionText: { flex: 1 },
    optionTitle: { fontSize: 16, fontWeight: '600', color: COLORS.ink },
    optionSub: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
    note: { flexDirection: 'row', gap: 8, marginTop: 22 },
    noteText: { flex: 1, fontSize: 13, color: COLORS.muted },
});

export default ReportProblemServiceProvider;