import React from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';

// Shared confirmation modal shown after a report is submitted.
// Used by both ReportUserServiceProvider and ReportSystemErrorServiceProvider.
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
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                >
                    <Text style={styles.closeText}>✕</Text>
                </TouchableOpacity>

                <Text style={styles.title}>{title}</Text>
                <Text style={styles.message}>{message}</Text>

                <TouchableOpacity
                    onPress={onClose}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel="Done"
                >
                    <LinearGradient
                        colors={['#0A5CB8', '#00A3AD']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.doneButton}
                    >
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
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 24,
    },
    card: {
        width: '100%',
        backgroundColor: '#FFFFFF',
        borderRadius: 8,
        paddingTop: 36,
        paddingBottom: 32,
        paddingHorizontal: 28,
        alignItems: 'center',
    },
    closeButton: {
        position: 'absolute',
        top: 10,
        right: 14,
    },
    closeText: {
        fontSize: 20,
        fontWeight: '600',
        color: '#000000',
    },
    title: {
        fontSize: 13,
        fontWeight: '700',
        color: '#1A1A1A',
        marginBottom: 20,
    },
    message: {
        fontSize: 11,
        lineHeight: 16,
        color: '#444444',
        textAlign: 'center',
        marginBottom: 32,
    },
    doneButton: {
        width: 104,
        height: 28,
        borderRadius: 6,
        alignItems: 'center',
        justifyContent: 'center',
    },
    doneText: {
        color: '#FFFFFF',
        fontSize: 11,
        fontWeight: '700',
    },
});

export default ReportSubmittedModal;