import React from 'react';
import {
    View, Text, ScrollView, Modal, Pressable, TouchableOpacity,
    StyleSheet, useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { TERMS_BLOCKS } from './TermsContent';
import { CloseIcon } from '../assets/icons/icons';

// Local design values (self-contained on purpose: no shared file).
const COLORS = {
    blue: '#0057B8',
    border: '#E6EAF2',
    borderStrong: '#CBD3E3',
    navy: '#0A1F7A',
    surface: '#FFFFFF',
    tint: '#EAF1FB',
};
const GRADIENT = ['#0057B8', '#00897B'];
const GRADIENT_PROPS = { colors: GRADIENT, start: { x: 0, y: 0 }, end: { x: 1, y: 0 } };

// Icons: the ones available in your icon files come from assets/icons; the rest are drawn inline.
const LIB = {
    x: CloseIcon,
};

const Icon = ({ name, size = 24, color = '#0A1F7A', strokeWidth = 2 }) => {
    const Lib = LIB[name];
    if (Lib) return <Lib width={size} height={size} color={color} strokeWidth={strokeWidth} />;
    return null;
};

const SHEET_TOP_GAP = 96; // space left above the sheet so the screen underneath still shows

const TermsBlock = ({ block }) => {
    switch (block.type) {
        case 'gap':
            return <View style={styles.gap} />;
        case 'h':
            return <Text style={styles.heading} accessibilityRole="header">{block.text}</Text>;
        case 'b':
            return (
                <View style={styles.listRow}>
                    <View style={styles.bulletDot} />
                    <Text style={[styles.text, styles.listText]}>{block.text}</Text>
                </View>
            );
        case 'n':
            return (
                <View style={styles.listRow}>
                    <View style={styles.numberBadge}>
                        <Text style={styles.numberText}>{block.num}</Text>
                    </View>
                    <Text style={[styles.text, styles.listText]}>{block.text}</Text>
                </View>
            );
        default: // 'p'
            return <Text style={styles.text}>{block.text}</Text>;
    }
};

// Mounted fresh each time the modal opens, so the scroll position always starts at the top.
const TermsBody = ({ onClose }) => {
    const { height } = useWindowDimensions();
    const insets = useSafeAreaInsets();

    return (
        <View style={styles.backdrop}>
            {/* Tap the dimmed area above the sheet to close */}
            <Pressable
                style={StyleSheet.absoluteFill}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Close terms"
            />

            <View style={[styles.sheet, { height: height - SHEET_TOP_GAP }]}>
                <View style={styles.handle} />

                <View style={styles.header}>
                    <Text style={styles.title} accessibilityRole="header">
                        Terms of Service and Privacy Policy
                    </Text>
                    <TouchableOpacity
                        style={styles.closeButton}
                        onPress={onClose}
                        accessibilityRole="button"
                        accessibilityLabel="Close"
                    >
                        <Icon name="x" size={18} color={COLORS.navy} />
                    </TouchableOpacity>
                </View>

                <ScrollView
                    style={styles.body}
                    contentContainerStyle={styles.bodyContent}
                    showsVerticalScrollIndicator
                    nestedScrollEnabled
                >
                    {TERMS_BLOCKS.map((block, i) => (
                        <TermsBlock key={i} block={block} />
                    ))}
                </ScrollView>

                <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
                    <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={onClose}
                        style={styles.doneWrap}
                        accessibilityRole="button"
                        accessibilityLabel="Done"
                    >
                        <LinearGradient {...GRADIENT_PROPS} style={styles.doneButton}>
                            <Text style={styles.doneText}>Done</Text>
                        </LinearGradient>
                    </TouchableOpacity>
                </View>
            </View>
        </View>
    );
};

const TermsAndPrivacy = ({ visible, onClose }) => (
    <Modal
        transparent
        animationType="slide"
        visible={visible}
        statusBarTranslucent
        onRequestClose={onClose}
    >
        <TermsBody onClose={onClose} />
    </Modal>
);

const styles = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(11,27,77,0.55)', justifyContent: 'flex-end' },

    // Bottom sheet with a grab handle, like the improved design.
    sheet: {
        backgroundColor: COLORS.surface,
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        overflow: 'hidden',
    },
    handle: {
        width: 40, height: 4, borderRadius: 2, backgroundColor: COLORS.borderStrong,
        alignSelf: 'center', marginTop: 10, marginBottom: 6,
    },
    header: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        paddingHorizontal: 20, paddingTop: 6, paddingBottom: 12,
        borderBottomWidth: 1, borderBottomColor: COLORS.border,
    },
    title: { flex: 1, marginRight: 12, fontSize: 19, lineHeight: 24, fontWeight: '700', color: COLORS.navy },
    closeButton: {
        width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.surface,
        borderWidth: 1, borderColor: '#E3E8F2', alignItems: 'center', justifyContent: 'center',
    },
    closeText: { fontSize: 16, fontWeight: '600', color: COLORS.navy },

    body: { flex: 1 },
    bodyContent: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24 },

    text: { fontSize: 14, lineHeight: 22, color: '#2A3347' },
    heading: { fontSize: 15, lineHeight: 22, fontWeight: '700', color: COLORS.navy, marginTop: 18, marginBottom: 8 },
    gap: { height: 12 },
    listRow: { flexDirection: 'row', marginBottom: 8 },
    listText: { flex: 1 },
    bulletDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: COLORS.blue, marginTop: 8, marginRight: 10 },
    numberBadge: {
        width: 22, height: 22, borderRadius: 11, backgroundColor: COLORS.tint,
        alignItems: 'center', justifyContent: 'center', marginTop: 0, marginRight: 10,
    },
    numberText: { fontSize: 12, fontWeight: '700', color: COLORS.blue },

    footer: { paddingHorizontal: 20, paddingTop: 12, borderTopWidth: 1, borderTopColor: COLORS.border, backgroundColor: COLORS.surface },
    doneWrap: { borderRadius: 16, overflow: 'hidden' },
    doneButton: { height: 52, alignItems: 'center', justifyContent: 'center' },
    doneText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});

export default TermsAndPrivacy;