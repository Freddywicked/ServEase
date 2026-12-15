import React, { useState } from 'react';
import {
    View, Text, Image, TouchableOpacity, Modal, ScrollView, StyleSheet, Linking, useWindowDimensions,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { formatMoney } from '../utils/historyHelpers';
import Svg, { Path } from 'react-native-svg';
import { ChevronLeftIcon, CloseIcon } from '../assets/icons/icons';


// Local design values (self-contained on purpose: no shared file).
const COLORS = {
    bg: '#F5F7FB',
    blue: '#0057B8',
    body: '#3B4557',
    border: '#E6EAF2',
    ink: '#0B1B4D',
    muted: '#5B6475',
    navy: '#0A1F7A',
    star: '#E2A82C',
    starEmpty: '#D5DAE5',
    surface: '#FFFFFF',
};
const GRADIENT = ['#0057B8', '#00897B'];
const SHADOW_CARD = {
    shadowColor: '#0A1F7A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
};

// Icons: the ones available in your icon files come from assets/icons; the rest are drawn inline.
const LIB = {
    'chevron-left': ChevronLeftIcon,
    x: CloseIcon,
};

const Icon = ({ name, size = 24, color = '#0A1F7A', strokeWidth = 2 }) => {
    const Lib = LIB[name];
    if (Lib) return <Lib width={size} height={size} color={color} strokeWidth={strokeWidth} />;
    return null;
};

// Filled play triangle (the icon set has no play icon).
const PlayIcon = ({ size = 24 }) => (
    <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d="M8 5v14l11-7z" fill="#FFFFFF" />
    </Svg>
);

// Figma specifies Roboto (header). Fill in the font name you load in the app (e.g. 'Roboto-Bold').
export const FONTS = { header: undefined };

export const BackHeader = ({ onBack, title }) => (
    <View>
        <TouchableOpacity
            style={styles.backButton}
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Go back"
        >
            <Icon name="chevron-left" size={22} color="#0A1F7A" />
        </TouchableOpacity>
        <Text style={styles.header} accessibilityRole="header">{title}</Text>
    </View>
);

// Avatar + name (+ rating) + address (+ distance).
export const PersonCard = ({ person }) => (
    <View style={styles.personRow}>
        {person.photo ? (
            <Image source={{ uri: person.photo }} style={styles.avatar} />
        ) : (
            <View style={styles.avatar} />
        )}
        <View style={styles.personBody}>
            <View style={styles.personTopRow}>
                <Text style={styles.personName} numberOfLines={1}>{person.name}</Text>
                {person.rating !== null && <Text style={styles.personRating}>★ {Number(person.rating).toFixed(1)}</Text>}
            </View>
            <View style={styles.personBottomRow}>
                <Text style={styles.personAddress} numberOfLines={1}>{person.address}</Text>
                {person.distanceKm !== null && (
                    <Text style={styles.personDistance}>{Number(person.distanceKm).toFixed(1)} km away</Text>
                )}
            </View>
        </View>
    </View>
);

// Up to 4 tiles; the 4th shows "+N" when there are more. Tap opens a full-screen viewer.
export const AttachmentRow = ({ attachments }) => {
    const { width } = useWindowDimensions();
    const [viewerIndex, setViewerIndex] = useState(null);
    if (!attachments || attachments.length === 0) return null;
    const visible = attachments.slice(0, 4);
    const extra = attachments.length - visible.length;

    return (
        <View style={styles.attachmentRow}>
            {visible.map((item, index) => (
                <TouchableOpacity
                    key={item.id}
                    activeOpacity={0.85}
                    style={[styles.tile, index > 0 && styles.tileSpacing]}
                    onPress={() => setViewerIndex(index)}
                    accessibilityRole="imagebutton"
                    accessibilityLabel={item.isVideo ? 'Open video' : 'Open photo'}
                >
                    {!item.isVideo && <Image source={{ uri: item.url }} style={styles.tileImage} />}
                    {item.isVideo && (
                        <PlayIcon size={28} />
                    )}
                    {extra > 0 && index === visible.length - 1 && (
                        <View style={styles.tileOverlay}>
                            <Text style={styles.tileOverlayText}>+{extra}</Text>
                        </View>
                    )}
                </TouchableOpacity>
            ))}

            <Modal visible={viewerIndex !== null} transparent animationType="fade" onRequestClose={() => setViewerIndex(null)}>
                <View style={styles.viewerBackdrop}>
                    <ScrollView
                        horizontal
                        pagingEnabled
                        showsHorizontalScrollIndicator={false}
                        contentOffset={{ x: (viewerIndex ?? 0) * width, y: 0 }}
                    >
                        {attachments.map((item) => (
                            <View key={item.id} style={[styles.viewerPage, { width }]}>
                                {item.isVideo ? (
                                    <TouchableOpacity onPress={() => Linking.openURL(item.url)} style={styles.viewerVideo}>
                                        <PlayIcon size={56} />
                                        <Text style={styles.viewerVideoText}>Tap to play video</Text>
                                    </TouchableOpacity>
                                ) : (
                                    <Image source={{ uri: item.url }} style={styles.viewerImage} resizeMode="contain" />
                                )}
                            </View>
                        ))}
                    </ScrollView>
                    <TouchableOpacity style={styles.viewerClose} onPress={() => setViewerIndex(null)} accessibilityRole="button" accessibilityLabel="Close viewer">
                        <Icon name="x" size={24} color="#FFFFFF" />
                    </TouchableOpacity>
                </View>
            </Modal>
        </View>
    );
};

export const TimelineSection = ({ steps }) => {
    if (!steps || steps.length === 0) return null;
    return (
        <View style={styles.section}>
            <Text style={styles.sectionLabel}>Timeline</Text>
            {steps.map((step) => (
                <View key={step.key} style={styles.stepRow}>
                    <View style={styles.stepDot} />
                    <Text style={styles.stepLabel} numberOfLines={1}>{step.label}</Text>
                    <Text style={styles.stepDate}>{step.date}</Text>
                </View>
            ))}
        </View>
    );
};

export const PaymentSection = ({ title, rows }) => {
    if (!rows || rows.length === 0) return null;
    return (
        <View style={styles.section}>
            <Text style={styles.sectionLabel}>{title}</Text>
            {rows.map((row) => (
                <View key={row.key} style={styles.kvRow}>
                    <Text style={[styles.kvLabel, row.bold && styles.kvBold]}>{row.label}</Text>
                    <Text style={[styles.kvValue, row.bold && styles.kvBold]}>{formatMoney(row.value)}</Text>
                </View>
            ))}
        </View>
    );
};

// Stays blank (grey stars, no comment) until the customer submits a review.
export const ReviewSection = ({ review }) => {
    const filled = Math.round(review?.rating ?? 0);
    return (
        <View style={styles.section}>
            <View style={styles.reviewHeader}>
                <Text style={styles.sectionLabel}>Customer Review</Text>
                <View style={styles.starsRow}>
                    {[0, 1, 2, 3, 4].map((i) => (
                        <Text key={i} style={[styles.star, { color: i < filled ? COLORS.star : COLORS.starEmpty }]}>★</Text>
                    ))}
                </View>
            </View>
            {!!review?.comment && <Text style={styles.reviewComment}>{review.comment}</Text>}
        </View>
    );
};

export const GradientButton = ({ label, onPress, style }) => (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={[styles.buttonWrap, style]}>
        <LinearGradient
            colors={GRADIENT}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.button}
        >
            <Text style={styles.buttonText}>{label}</Text>
        </LinearGradient>
    </TouchableOpacity>
);

export const GoldButton = ({ label, onPress, style }) => (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={[styles.buttonWrap, style]}>
        <View style={[styles.button, styles.goldButton]}>
            <Text style={[styles.buttonText, styles.goldButtonText]}>{label}</Text>
        </View>
    </TouchableOpacity>
);

export const detailStyles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: COLORS.bg },
    content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40 },
    requestTitle: { fontSize: 18, lineHeight: 26, fontWeight: '700', color: COLORS.ink, marginTop: 4 },
    // Section labels: small caps style, like the improved lists ("TODAY", "DECEMBER 2026")
    sectionLabel: { fontSize: 12, lineHeight: 16, fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase', color: '#4A5368' },
    labelSpacing: { marginTop: 22 },
    concernText: { fontSize: 14, lineHeight: 21, color: COLORS.body, marginTop: 6 },
    centerMessage: { fontSize: 15, lineHeight: 22, color: COLORS.muted, textAlign: 'center', marginTop: 32 },
    buttonRow: { flexDirection: 'row', marginTop: 26, marginHorizontal: -6 },
    buttonRowItem: { flex: 1, marginHorizontal: 6 },
    buttonFull: { marginTop: 26 },
});

const styles = StyleSheet.create({
    // 44px round white back button, 28/700 navy title (Inter in the design; falls back to the system font)
    backButton: {
        alignSelf: 'flex-start', marginBottom: 8,
        width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.surface,
        borderWidth: 1, borderColor: '#E3E8F2', alignItems: 'center', justifyContent: 'center',
    },
    header: { fontFamily: FONTS.header, fontSize: 28, lineHeight: 34, fontWeight: '700', color: COLORS.navy, marginBottom: 14 },

    // Person card: white rounded card
    personRow: {
        flexDirection: 'row', alignItems: 'center', marginTop: 8, padding: 14,
        backgroundColor: COLORS.surface, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, ...SHADOW_CARD,
    },
    avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#C9D1E0' },
    personBody: { flex: 1, marginLeft: 12 },
    personTopRow: { flexDirection: 'row', alignItems: 'center' },
    personName: { flexShrink: 1, fontSize: 15, lineHeight: 21, fontWeight: '600', color: COLORS.ink },
    personRating: { marginLeft: 10, fontSize: 13, lineHeight: 18, fontWeight: '600', color: '#8A5300' },
    personBottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    personAddress: { flex: 1, fontSize: 13, lineHeight: 18, color: COLORS.muted },
    personDistance: { marginLeft: 8, fontSize: 12, lineHeight: 16, color: COLORS.muted },

    attachmentRow: { flexDirection: 'row', marginTop: 14 },
    tile: { width: 72, height: 96, borderRadius: 14, backgroundColor: '#E6EBF4', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    tileSpacing: { marginLeft: 10 },
    tileImage: { width: '100%', height: '100%' },
    playIcon: { width: 28, height: 28, resizeMode: 'contain' },
    tileOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(11, 27, 77, 0.45)', alignItems: 'center', justifyContent: 'center' },
    tileOverlayText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
    viewerBackdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.92)', justifyContent: 'center' },
    viewerPage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    viewerImage: { width: '100%', height: '80%' },
    viewerVideo: { alignItems: 'center' },
    viewerPlay: { width: 56, height: 56, resizeMode: 'contain' },
    viewerVideoText: { color: '#FFFFFF', marginTop: 10, fontSize: 14 },
    viewerClose: { position: 'absolute', top: 48, right: 16, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    viewerCloseText: { color: '#FFFFFF', fontSize: 22 },

    // Timeline / payment / review sections become white cards
    section: {
        marginTop: 16, padding: 16, backgroundColor: COLORS.surface,
        borderRadius: 20, borderWidth: 1, borderColor: COLORS.border, ...SHADOW_CARD,
    },
    stepRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
    stepDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: COLORS.blue },
    stepLabel: { flex: 1, marginLeft: 10, fontSize: 14, lineHeight: 20, fontWeight: '500', color: COLORS.ink },
    stepDate: { fontSize: 13, lineHeight: 18, color: COLORS.muted, textAlign: 'right' },

    kvRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
    kvLabel: { fontSize: 14, lineHeight: 20, color: COLORS.muted },
    kvValue: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: COLORS.ink },
    kvBold: { fontWeight: '700', color: COLORS.ink },

    reviewHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    starsRow: { flexDirection: 'row' },
    star: { fontSize: 18, lineHeight: 22, marginLeft: 3 },
    reviewComment: { fontSize: 14, lineHeight: 21, color: COLORS.body, marginTop: 8 },

    buttonWrap: { borderRadius: 16 },
    button: { minHeight: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 10 },
    goldButton: { backgroundColor: COLORS.star },
    buttonText: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: '#FFFFFF' },
    goldButtonText: { color: COLORS.ink },
});