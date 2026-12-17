import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';

export const COLORS = {
    bg: '#F5F7FB', surface: '#FFFFFF', ink: '#0B1B4D', title: '#0A1F7A', muted: '#5B6475',
    blue: '#0057B8', blueSoft: '#EAF1FB', line: '#E6EAF2', chevron: '#8A93A6',
    warn: '#8A5300', warnSoft: '#FFF1D6', danger: '#B3261E', dangerSoft: '#FDECEA',
};
export const GRADIENT = ['#0057B8', '#00897B'];

export const roleLabelOf = (role) => (role ? role.charAt(0).toUpperCase() + role.slice(1) : 'Customer');

const initialsOf = (name) =>
    (name || '').trim().split(/\s+/).filter(Boolean)
        .filter((_, i, all) => i === 0 || i === all.length - 1)
        .map((part) => part[0].toUpperCase()).join('');

export const Avatar = ({ uri, name, size }) => {
    const shape = { width: size, height: size, borderRadius: size / 2 };
    if (uri) return <Image source={{ uri }} style={[styles.photo, shape]} />;
    return (
        <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.center, shape]}>
            <Text style={[styles.initials, { fontSize: size / 3 }]}>{initialsOf(name)}</Text>
        </LinearGradient>
    );
};

export const RoleChip = ({ label }) => (
    <View style={styles.chip}><Text style={styles.chipText}>{label}</Text></View>
);

export const card = {
    backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.line, borderRadius: 20,
};

const styles = StyleSheet.create({
    photo: { backgroundColor: '#D9D9D9' },
    center: { alignItems: 'center', justifyContent: 'center' },
    initials: { color: '#FFFFFF', fontWeight: '700' },
    chip: { backgroundColor: '#E6EFFD', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
    chipText: { color: '#1A4FA3', fontSize: 12, fontWeight: '600' },
});
