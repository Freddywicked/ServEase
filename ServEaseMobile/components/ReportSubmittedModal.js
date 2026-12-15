import React from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { CheckIcon, CloseIcon } from '../assets/icons/icons';

// Local design values (self-contained on purpose: no shared file).
const COLORS = {
    body: '#3B4557',
    ink: '#0B1B4D',
    muted: '#5B6475',
    surface: '#FFFFFF',
};
const GRADIENT = ['#0057B8', '#00897B'];
const GRADIENT_PROPS = { colors: GRADIENT, start: { x: 0, y: 0 }, end: { x: 1, y: 0 } };

// Icons: the ones available in your icon files come from assets/icons; the rest are drawn inline.
const LIB = {
    x: CloseIcon,
    check: CheckIcon,
};

const Icon = ({ name, size = 24, color = '#0A1F7A', strokeWidth = 2 }) => {
    const Lib = LIB[name];
    if (Lib) return <Lib width={size} height={size} color={color} strokeWidth={strokeWidth} />;
    return null;
};

const ReportSubmittedModal = ({
    visible,
    onClose,
    title = 'Report Submitted',
    message = 'Your report has been submitted, the admin will be notified about this.',
}) => (
    <Modal
        visible={visible}
        transparent
        animationType="fade"
        onRequestClose={onClose}
    >
        <View style={styles.overlay}>
            <View style={styles.card}>
                <TouchableOpacity
                    style={styles.closeButton}
                    onPress={onClose}
                    hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                >
                    <Icon name="x" size={20} color={COLORS.muted} />
                </TouchableOpacity>

                <LinearGradient {...GRADIENT_PROPS} style={styles.checkCircle}>
                    <Icon name="check" size={28} color="#FFFFFF" strokeWidth={3} />
                </LinearGradient>

                <Text style={styles.title} accessibilityRole="header">{title}</Text>
                <Text style={styles.message}>{message}</Text>

                <TouchableOpacity
                    style={styles.doneWrap}
                    onPress={onClose}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel="Done"
                >
                    <LinearGradient {...GRADIENT_PROPS} style={styles.doneButton}>
                        <Text style={styles.doneText}>Done</Text>
                    </LinearGradient>
                </TouchableOpacity>
            </View>
        </View>
    </Modal>
);

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: 'rgba(11, 27, 77, 0.5)',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 28,
    },
    card: {
        width: '100%',
        backgroundColor: COLORS.surface,
        borderRadius: 24,
        paddingTop: 32,
        paddingBottom: 24,
        paddingHorizontal: 24,
        alignItems: 'center',
    },
    closeButton: {
        position: 'absolute',
        top: 8,
        right: 8,
        width: 44,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
    },
    closeText: {
        fontSize: 18,
        fontWeight: '600',
        color: COLORS.muted,
    },
    checkCircle: {
        width: 52,
        height: 52,
        borderRadius: 26,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 14,
    },
    checkText: {
        fontSize: 26,
        lineHeight: 30,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    title: {
        fontSize: 20,
        lineHeight: 26,
        fontWeight: '700',
        color: COLORS.ink,
        marginBottom: 8,
    },
    message: {
        fontSize: 14,
        lineHeight: 21,
        color: COLORS.body,
        textAlign: 'center',
        marginBottom: 22,
    },
    doneWrap: {
        alignSelf: 'stretch',
        borderRadius: 14,
        overflow: 'hidden',
    },
    doneButton: {
        height: 48,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
    },
    doneText: {
        color: '#FFFFFF',
        fontSize: 15,
        fontWeight: '700',
    },
});

export default ReportSubmittedModal;