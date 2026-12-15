import React from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { ChevronRightIcon } from '../assets/icons/icons';

// Local design values (self-contained on purpose: no shared file).
const COLORS = {
    blue: '#0057B8',
    border: '#E6EAF2',
    ink: '#0B1B4D',
    muted: '#5B6475',
    surface: '#FFFFFF',
};
const SHADOW_CARD = {
    shadowColor: '#0A1F7A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
};

// Icons: the ones available in your icon files come from assets/icons; the rest are drawn inline.
const LIB = {
    'chevron-right': ChevronRightIcon,
};

const Icon = ({ name, size = 24, color = '#0A1F7A', strokeWidth = 2 }) => {
    const Lib = LIB[name];
    if (Lib) return <Lib width={size} height={size} color={color} strokeWidth={strokeWidth} />;
    return null;
};

export const DashboardSection = ({ title, actionLabel = 'View all', onActionPress, style, children }) => (
    <View style={[styles.section, style]}>
        <View style={styles.headerRow}>
            <Text style={styles.title} accessibilityRole="header">{title}</Text>
            {onActionPress ? (
                <TouchableOpacity
                    onPress={onActionPress}
                    hitSlop={{ top: 14, bottom: 14, left: 14, right: 10 }}
                    accessibilityRole="button"
                    accessibilityLabel={`${actionLabel} ${title}`}
                >
                    <Text style={styles.action}>{actionLabel} ›</Text>
                </TouchableOpacity>
            ) : null}
        </View>
        {children}
    </View>
);

// One row inside the card: "Roof Leakage | #SR-0000" + a one-line summary.
// `right` is optional (e.g. a status chip); rows are separated by a hairline instead of nested boxes.
export const DashboardItem = ({ title, summary, onPress, isFirst, right }) => (
    <TouchableOpacity
        style={[styles.item, isFirst ? styles.itemFirst : styles.itemNext]}
        activeOpacity={0.7}
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : undefined}
    >
        <View style={styles.itemText}>
            <Text style={styles.itemTitle} numberOfLines={1}>{title}</Text>
            {summary ? <Text style={styles.itemSummary} numberOfLines={1}>{summary}</Text> : null}
        </View>
        {right || (onPress ? <View style={styles.chevron}><Icon name="chevron-right" size={20} color="#8A93A6" /></View> : null)}
    </TouchableOpacity>
);

// Placeholder that occupies the same space as two item rows, so the card keeps its size.
export const DashboardEmpty = ({ message, loading = false, onPress }) => (
    <TouchableOpacity style={styles.empty} activeOpacity={0.7} onPress={onPress} disabled={!onPress}>
        {loading ? <ActivityIndicator color={COLORS.blue} /> : <Text style={styles.emptyText}>{message}</Text>}
    </TouchableOpacity>
);

const styles = StyleSheet.create({
    section: {
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 20,
        backgroundColor: COLORS.surface,
        paddingHorizontal: 16,
        paddingTop: 14,
        paddingBottom: 8,
        ...SHADOW_CARD,
    },
    headerRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        minHeight: 24,
    },
    title: {
        fontSize: 16,
        lineHeight: 22,
        fontWeight: '700',
        color: COLORS.ink,
    },
    action: {
        fontSize: 13,
        lineHeight: 18,
        fontWeight: '600',
        color: COLORS.blue,
    },
    item: {
        minHeight: 56,
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 8,
    },
    itemFirst: {
        marginTop: 6,
    },
    itemNext: {
        borderTopWidth: 1,
        borderTopColor: '#EEF1F6',
    },
    itemText: {
        flex: 1,
        minWidth: 0,
    },
    itemTitle: {
        fontSize: 15,
        lineHeight: 21,
        fontWeight: '600',
        color: COLORS.ink,
    },
    itemSummary: {
        fontSize: 13,
        lineHeight: 18,
        color: COLORS.muted,
    },
    chevron: {
        marginLeft: 8,
    },
    empty: {
        minHeight: 112,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 8,
    },
    emptyText: {
        fontSize: 13,
        lineHeight: 18,
        fontWeight: '500',
        color: COLORS.muted,
        textAlign: 'center',
    },
});