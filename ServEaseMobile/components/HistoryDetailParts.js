import React, { useState } from 'react';
import {
    View, Text, Image, TouchableOpacity, Modal, ScrollView, StyleSheet, Linking, useWindowDimensions,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { formatMoney } from '../utils/historyHelpers';

// Figma specifies Roboto (header). Fill in the font name you load in the app (e.g. 'Roboto-Bold').
export const FONTS = { header: undefined };

export const BackHeader = ({ onBack, title }) => (
    <View>
        <TouchableOpacity
            style={styles.backButton}
            onPress={onBack}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Go back"
        >
            <Image source={require('../assets/icon_back_button.png')} style={styles.backIcon} />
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
                >
                    {!item.isVideo && <Image source={{ uri: item.url }} style={styles.tileImage} />}
                    {item.isVideo && (
                        <Image source={require('../assets/icon_play_white.png')} style={styles.playIcon} />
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
                                        <Image source={require('../assets/icon_play_white.png')} style={styles.viewerPlay} />
                                        <Text style={styles.viewerVideoText}>Tap to play video</Text>
                                    </TouchableOpacity>
                                ) : (
                                    <Image source={{ uri: item.url }} style={styles.viewerImage} resizeMode="contain" />
                                )}
                            </View>
                        ))}
                    </ScrollView>
                    <TouchableOpacity style={styles.viewerClose} onPress={() => setViewerIndex(null)}>
                        <Text style={styles.viewerCloseText}>✕</Text>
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
                        <Text key={i} style={[styles.star, { color: i < filled ? '#FFDD03' : '#C4BEBE' }]}>★</Text>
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
            colors={['#0255AF', '#04A5A5']}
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
            <Text style={styles.buttonText}>{label}</Text>
        </View>
    </TouchableOpacity>
);

export const detailStyles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: '#FFFFFF' },
    content: { paddingHorizontal: 30, paddingTop: 16, paddingBottom: 40 },
    requestTitle: { fontSize: 16, lineHeight: 24, fontWeight: '700', color: '#292727', marginTop: 4 },
    sectionLabel: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: '#5B5959' },
    labelSpacing: { marginTop: 22 },
    concernText: { fontSize: 12, lineHeight: 19, color: '#292727', marginTop: 6 },
    centerMessage: { fontSize: 15, lineHeight: 22, color: '#595959', textAlign: 'center', marginTop: 32 },
    buttonRow: { flexDirection: 'row', marginTop: 26, marginHorizontal: -10 },
    buttonRowItem: { flex: 1, marginHorizontal: 5 },
    buttonFull: { marginTop: 26, marginHorizontal: -10 },
});

const styles = StyleSheet.create({
    backButton: { alignSelf: 'flex-start', marginBottom: 8 },
    backIcon: { width: 24, height: 24, resizeMode: 'contain' },
    // Figma: Roboto 700 / 24 / line-height 28 / #052680
    header: { fontFamily: FONTS.header, fontSize: 24, lineHeight: 28, fontWeight: '700', color: '#052680', marginBottom: 14 },

    personRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
    avatar: { width: 49, height: 49, borderRadius: 25, backgroundColor: '#D9D9D9' },
    personBody: { flex: 1, marginLeft: 14 },
    personTopRow: { flexDirection: 'row', alignItems: 'center' },
    personName: { flexShrink: 1, fontSize: 14, lineHeight: 20, fontWeight: '700', color: '#5B5959' },
    personRating: { marginLeft: 12, fontSize: 12, lineHeight: 16, color: '#5B5959' },
    personBottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    personAddress: { flex: 1, fontSize: 13, lineHeight: 20, color: '#5B5959' },
    personDistance: { marginLeft: 8, fontSize: 11, lineHeight: 16, color: '#5B5959', textDecorationLine: 'underline' },

    attachmentRow: { flexDirection: 'row', marginTop: 14 },
    tile: { width: 70, height: 96, backgroundColor: '#D9D9D9', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    tileSpacing: { marginLeft: 10 },
    tileImage: { width: '100%', height: '100%' },
    playIcon: { width: 25, height: 25, resizeMode: 'contain' },
    tileOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0, 0, 0, 0.35)', alignItems: 'center', justifyContent: 'center' },
    tileOverlayText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
    viewerBackdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.92)', justifyContent: 'center' },
    viewerPage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    viewerImage: { width: '100%', height: '80%' },
    viewerVideo: { alignItems: 'center' },
    viewerPlay: { width: 56, height: 56, resizeMode: 'contain' },
    viewerVideoText: { color: '#FFFFFF', marginTop: 10, fontSize: 14 },
    viewerClose: { position: 'absolute', top: 54, right: 24, padding: 8 },
    viewerCloseText: { color: '#FFFFFF', fontSize: 22 },

    section: { marginTop: 22 },
    stepRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
    stepDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#021E79' },
    stepLabel: { flex: 1, marginLeft: 10, fontSize: 12, lineHeight: 16, fontWeight: '500', color: '#5B5959' },
    stepDate: { fontSize: 12, lineHeight: 16, color: '#586880', textAlign: 'right' },

    kvRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 7 },
    kvLabel: { fontSize: 12, lineHeight: 16, color: '#5B5959' },
    kvValue: { fontSize: 12, lineHeight: 16, fontWeight: '500', color: '#5B5959' },
    kvBold: { fontWeight: '700' },

    reviewHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    starsRow: { flexDirection: 'row' },
    star: { fontSize: 16, lineHeight: 18, marginLeft: 3 },
    reviewComment: { fontSize: 12, lineHeight: 16, color: '#5B5959', marginTop: 6 },

    buttonWrap: { borderRadius: 10 },
    button: { minHeight: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 10 },
    goldButton: { backgroundColor: 'rgba(202, 189, 103, 0.95)' },
    buttonText: { fontSize: 15, lineHeight: 18, fontWeight: '700', color: '#FFFFFF' },
});