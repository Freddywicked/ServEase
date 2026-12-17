import React, { useState } from 'react';
import { View, Image, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import Svg, { Path, Rect } from 'react-native-svg';
import {
    CheckIcon, ChevronLeftIcon, ChevronRightIcon, CloseIcon,
    HomeIcon, LaptopIcon, PlusIcon, WrenchIcon,
} from '../assets/icons';
import RadiusSlider, { DEFAULT_PROVIDER_RADIUS_KM } from '../components/RadiusSlider';

const SERVICE_CATEGORIES = [
    'IT-Related Device Repair',
    'Phone Repair',
    'Automotive Services',
    'Home Repair Services',
];

const HOME_REPAIR_CATEGORY = 'Home Repair Services';
const HOME_REPAIR_SERVICES = [
    'Plumbing',
    'Carpentry',
    'Electrical',
    'Appliance Repair',
    'General Handyman',
];

const GRADIENT = ['#0057B8', '#00897B'];
const START = { x: 0, y: 0 };
const END = { x: 1, y: 0 };

// Not in the icon set, so drawn here.
const PhoneIcon = ({ size, color }) => (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <Rect x="7" y="2" width="10" height="20" rx="2" />
        <Path d="M11 18h2" />
    </Svg>
);
const MinusIcon = ({ size, color }) => (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M5 12h14" />
    </Svg>
);

const CATEGORY_ICONS = {
    'IT-Related Device Repair': LaptopIcon,
    'Phone Repair': PhoneIcon,
    'Automotive Services': WrenchIcon,
    'Home Repair Services': HomeIcon,
};

const ServiceProviderServiceCategory = ({ navigation, route }) => {
    const [selectedCategories, setSelectedCategories] = useState([]);
    const [companyName, setCompanyName] = useState('');
    const [companyAddress, setCompanyAddress] = useState('');
    const [homeRepairServices, setHomeRepairServices] = useState([]);
    const [dropdownOpen, setDropdownOpen] = useState(false);
    const [otherServiceInput, setOtherServiceInput] = useState('');
    const [otherServices, setOtherServices] = useState([]);
    const [yearsOfExperience, setYearsOfExperience] = useState('');
    const [offersHomeServices, setOffersHomeServices] = useState(null); // 'yes' | 'no'
    const [homeServiceRadiusKm, setHomeServiceRadiusKm] = useState(DEFAULT_PROVIDER_RADIUS_KM);
    const isHomeRepairSelected = selectedCategories.includes(HOME_REPAIR_CATEGORY);
    const toggleCategory = (category) => {
        const isSelected = selectedCategories.includes(category);
        setSelectedCategories((prev) =>
            isSelected ? prev.filter((item) => item !== category) : [...prev, category]
        );
        if (isSelected && category === HOME_REPAIR_CATEGORY) {
            setHomeRepairServices([]);
            setDropdownOpen(false);
        }
    };

    const toggleHomeRepairService = (service) => {
        setHomeRepairServices((prev) =>
            prev.includes(service) ? prev.filter((item) => item !== service) : [...prev, service]
        );
    };

    const addOtherService = () => {
        const value = otherServiceInput.trim();
        if (!value) return;
        const exists = otherServices.some((item) => item.toLowerCase() === value.toLowerCase());
        if (!exists) {
            setOtherServices((prev) => [...prev, value]);
        }
        setOtherServiceInput('');
    };

    const removeOtherService = (service) => {
        setOtherServices((prev) => prev.filter((item) => item !== service));
    };

    const stepYears = (delta) => {
        setYearsOfExperience((prev) => String(Math.min(99, Math.max(0, (Number(prev) || 0) + delta))));
    };

    const handleNext = () => {
        const pending = otherServiceInput.trim();
        const finalOtherServices =
            pending && !otherServices.some((item) => item.toLowerCase() === pending.toLowerCase())
                ? [...otherServices, pending]
                : otherServices;

        // Required-field validation before moving to the next step.
        if (selectedCategories.length === 0) {
            Alert.alert('Service Category Required', 'Please select at least one service category.');
            return;
        }
        if (!companyName.trim()) {
            Alert.alert('Company Name Required', 'Please enter your company or work name. Write "Freelance" if you have none.');
            return;
        }
        if (!companyAddress.trim()) {
            Alert.alert('Work Address Required', 'Please enter your work address.');
            return;
        }
        if (isHomeRepairSelected && homeRepairServices.length === 0 && finalOtherServices.length === 0) {
            Alert.alert('Services Required', 'Please select the home repair services you provide.');
            return;
        }
        if (!yearsOfExperience.trim()) {
            Alert.alert('Years of Experience Required', 'Please enter your years of experience.');
            return;
        }
        if (offersHomeServices === null) {
            Alert.alert('Home Services Required', 'Please indicate whether you offer home services.');
            return;
        }
        navigation.navigate('ServiceProviderVerificationRequirements', {
            ...route.params,
            serviceCategory: {
                selectedCategories,
                companyName: companyName.trim(),
                companyAddress: companyAddress.trim(),
                homeRepairServices: isHomeRepairSelected ? homeRepairServices : [],
                otherServices: finalOtherServices,
                yearsOfExperience, // string, as before
                offersHomeServices, // 'yes' | 'no', as before
                homeServiceRadiusKm: offersHomeServices === 'yes' ? homeServiceRadiusKm : null,
            },
        });
    };

    const renderCategory = (category) => {
        const selected = selectedCategories.includes(category);
        const Icon = CATEGORY_ICONS[category];
        return (
            <TouchableOpacity
                key={category}
                style={[styles.category, selected && styles.categorySelected]}
                onPress={() => toggleCategory(category)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
            >
                <Icon width={26} height={26} size={26} color="#0057B8" />
                <Text style={styles.categoryText}>{category}</Text>
                {selected && (
                    <View style={styles.categoryCheck}>
                        <CheckIcon width={14} height={14} color="#FFFFFF" />
                    </View>
                )}
            </TouchableOpacity>
        );
    };

    const renderSegment = (value, label) => {
        const selected = offersHomeServices === value;
        return (
            <TouchableOpacity
                style={[styles.segment, selected && styles.segmentSelected]}
                onPress={() => setOffersHomeServices(value)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
            >
                <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{label}</Text>
            </TouchableOpacity>
        );
    };

    return (
        <SafeAreaView style={styles.safeArea}>
            <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
                <TouchableOpacity
                    style={styles.backButton}
                    onPress={() => navigation.goBack()}
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                >
                    <ChevronLeftIcon width={22} height={22} color="#0A1F7A" />
                </TouchableOpacity>
                <Text style={styles.title}>Apply as Service Provider</Text>
                <View style={styles.progressContainer}>
                    <LinearGradient colors={GRADIENT} start={START} end={END} style={styles.progressSegment} />
                    <View style={styles.progressSegment} />
                </View>
                <Text style={styles.stepText}>Step 1 of 2 · Service details</Text>

                <Text style={styles.sectionTitle}>Service category</Text>
                <Text style={[styles.hint, styles.categoryHint]}>Select all that apply.</Text>
                <View style={styles.categoryGrid}>{SERVICE_CATEGORIES.map(renderCategory)}</View>

                <View style={styles.field}>
                    <Text style={styles.label}>Company name</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="Company or work name"
                        placeholderTextColor="#6B7385"
                        value={companyName}
                        onChangeText={setCompanyName}
                        autoCapitalize="words"
                        returnKeyType="next"
                    />
                    <Text style={styles.hint}>Write "Freelance" if you are self-employed.</Text>
                </View>

                <View style={styles.field}>
                    <Text style={styles.label}>Work address</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="Work address"
                        placeholderTextColor="#6B7385"
                        value={companyAddress}
                        onChangeText={setCompanyAddress}
                        autoCapitalize="words"
                        returnKeyType="next"
                    />
                </View>

                <View style={styles.field}>
                    <Text style={styles.label}>What services do you provide?</Text>

                    {isHomeRepairSelected && (
                        <View style={styles.dropdownWrapper}>
                            <TouchableOpacity
                                style={[styles.input, styles.dropdown]}
                                activeOpacity={0.8}
                                onPress={() => setDropdownOpen((prev) => !prev)}
                                accessibilityRole="button"
                                accessibilityState={{ expanded: dropdownOpen }}
                            >
                                <Text
                                    style={[styles.dropdownText, homeRepairServices.length === 0 && styles.placeholder]}
                                    numberOfLines={1}
                                >
                                    {homeRepairServices.length > 0 ? homeRepairServices.join(', ') : 'Home repair services'}
                                </Text>
                                <View style={{ transform: [{ rotate: dropdownOpen ? '-90deg' : '90deg' }] }}>
                                    <ChevronRightIcon width={20} height={20} color="#0A1F7A" />
                                </View>
                            </TouchableOpacity>

                            {dropdownOpen && (
                                <View style={styles.dropdownList}>
                                    {HOME_REPAIR_SERVICES.map((service) => {
                                        const checked = homeRepairServices.includes(service);
                                        return (
                                            <TouchableOpacity
                                                key={service}
                                                style={styles.dropdownItem}
                                                onPress={() => toggleHomeRepairService(service)}
                                                accessibilityRole="checkbox"
                                                accessibilityState={{ checked }}
                                            >
                                                <Text style={[styles.dropdownItemText, checked && styles.dropdownItemTextActive]}>
                                                    {service}
                                                </Text>
                                                {checked && <CheckIcon width={18} height={18} color="#0057B8" />}
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            )}
                        </View>
                    )}

                    <View style={styles.addRow}>
                        <TextInput
                            style={[styles.input, styles.addInput]}
                            placeholder="Other services"
                            placeholderTextColor="#6B7385"
                            value={otherServiceInput}
                            onChangeText={setOtherServiceInput}
                            onSubmitEditing={addOtherService}
                            returnKeyType="done"
                        />
                        <TouchableOpacity style={styles.addButton} onPress={addOtherService} accessibilityRole="button">
                            <LinearGradient colors={GRADIENT} start={START} end={END} style={styles.addGradient}>
                                <Text style={styles.addButtonText}>Add</Text>
                            </LinearGradient>
                        </TouchableOpacity>
                    </View>

                    {otherServices.length > 0 && (
                        <View style={styles.chipsContainer}>
                            {otherServices.map((service) => (
                                <TouchableOpacity
                                    key={service}
                                    style={styles.chip}
                                    onPress={() => removeOtherService(service)}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Remove ${service}`}
                                >
                                    <Text style={styles.chipText}>{service}</Text>
                                    <CloseIcon width={14} height={14} color="#0A1F7A" />
                                </TouchableOpacity>
                            ))}
                        </View>
                    )}
                </View>

                <View style={styles.field}>
                    <Text style={styles.label}>Years of experience</Text>
                    <View style={styles.stepperRow}>
                        <TouchableOpacity
                            style={styles.stepperButton}
                            onPress={() => stepYears(-1)}
                            accessibilityRole="button"
                            accessibilityLabel="Decrease years"
                        >
                            <MinusIcon size={20} color="#0A1F7A" />
                        </TouchableOpacity>
                        <TextInput
                            style={styles.stepperInput}
                            placeholder="0"
                            placeholderTextColor="#6B7385"
                            value={yearsOfExperience}
                            onChangeText={(text) => setYearsOfExperience(text.replace(/[^0-9]/g, ''))}
                            keyboardType="number-pad"
                            maxLength={2}
                            accessibilityLabel="Years of experience"
                        />
                        <TouchableOpacity
                            style={styles.stepperButton}
                            onPress={() => stepYears(1)}
                            accessibilityRole="button"
                            accessibilityLabel="Increase years"
                        >
                            <PlusIcon width={20} height={20} color="#0A1F7A" />
                        </TouchableOpacity>
                    </View>
                </View>

                <View style={styles.field}>
                    <Text style={styles.label}>Do you offer home services?</Text>
                    <View style={styles.segmented}>
                        {renderSegment('yes', 'Yes')}
                        {renderSegment('no', 'No')}
                    </View>
                </View>

                {offersHomeServices === 'yes' && (
                    <View style={styles.radiusCard}>
                        <Text style={styles.radiusTitle}>How far will you travel?</Text>
                        <RadiusSlider
                            label="Home service range"
                            value={homeServiceRadiusKm}
                            onChange={setHomeServiceRadiusKm}
                        />
                    </View>
                )}

                <TouchableOpacity style={styles.primaryButton} onPress={handleNext} accessibilityRole="button">
                    <LinearGradient colors={GRADIENT} start={START} end={END} style={styles.primaryGradient}>
                        <Text style={styles.primaryText}>Next</Text>
                    </LinearGradient>
                </TouchableOpacity>
            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: '#F5F7FB' },
    container: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 },
    backButton: {
        width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF',
        borderWidth: 1, borderColor: '#E3E8F2', alignItems: 'center', justifyContent: 'center',
    },
    title: { fontSize: 26, fontWeight: '700', color: '#0A1F7A', textAlign: 'center', marginTop: 14 },
    progressContainer: { flexDirection: 'row', gap: 8, marginTop: 14, marginBottom: 6 },
    progressSegment: { flex: 1, height: 6, borderRadius: 3, backgroundColor: '#DDE3EF' },
    stepText: { fontSize: 14, color: '#5B6475', marginBottom: 14 },
    sectionTitle: { fontSize: 18, fontWeight: '700', color: '#0A1F7A', marginBottom: 4 },
    label: {
        fontSize: 12, fontWeight: '600', color: '#4A5368', letterSpacing: 1,
        textTransform: 'uppercase', marginBottom: 6,
    },
    hint: { fontSize: 12, color: '#5B6475', marginTop: 6 },
    primaryButton: { borderRadius: 16, overflow: 'hidden' },
    primaryGradient: { height: 54, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
    categoryHint: { marginTop: 0, marginBottom: 10 },
    categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10, marginBottom: 18 },
    category: {
        width: '48.5%', minHeight: 88, padding: 12, gap: 8, borderRadius: 16,
        borderWidth: 1.5, borderColor: '#CBD3E3', backgroundColor: '#FFFFFF',
    },
    categorySelected: { borderColor: '#0057B8', backgroundColor: '#EAF1FB' },
    categoryText: { fontSize: 14, fontWeight: '600', color: '#0B1B4D' },
    categoryCheck: {
        position: 'absolute', top: 10, right: 10, width: 22, height: 22, borderRadius: 11,
        backgroundColor: '#0057B8', alignItems: 'center', justifyContent: 'center',
    },
    field: { marginBottom: 14 },
    input: {
        minHeight: 52, borderWidth: 1.5, borderColor: '#CBD3E3', borderRadius: 14,
        backgroundColor: '#FFFFFF', paddingHorizontal: 14, fontSize: 15, color: '#0B1B4D',
    },
    placeholder: { color: '#6B7385' },
    dropdownWrapper: { marginBottom: 10 },
    dropdown: { flexDirection: 'row', alignItems: 'center' },
    dropdownText: { flex: 1, fontSize: 15, color: '#0B1B4D', marginRight: 8 },
    dropdownList: {
        marginTop: 6, borderWidth: 1, borderColor: '#E6EAF2', borderRadius: 14,
        backgroundColor: '#FFFFFF', paddingVertical: 4,
    },
    dropdownItem: {
        minHeight: 44, flexDirection: 'row', alignItems: 'center',
        justifyContent: 'space-between', paddingHorizontal: 14,
    },
    dropdownItemText: { fontSize: 14, color: '#0B1B4D' },
    dropdownItemTextActive: { color: '#0057B8', fontWeight: '600' },
    addRow: { flexDirection: 'row', gap: 10 },
    addInput: { flex: 1 },
    addButton: { width: 88, borderRadius: 14, overflow: 'hidden' },
    addGradient: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    addButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
    chipsContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
    chip: {
        flexDirection: 'row', alignItems: 'center', gap: 8, height: 36,
        paddingHorizontal: 12, borderRadius: 18, backgroundColor: '#EAF1FB',
    },
    chipText: { fontSize: 13, fontWeight: '600', color: '#0A1F7A' },
    stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    stepperButton: {
        width: 44, height: 44, borderRadius: 14, borderWidth: 1.5, borderColor: '#CBD3E3',
        backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    },
    stepperInput: {
        minWidth: 56, padding: 0, textAlign: 'center', fontSize: 20, fontWeight: '700', color: '#0B1B4D',
    },
    segmented: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 14, backgroundColor: '#E6EBF4' },
    segment: { flex: 1, height: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    segmentSelected: { backgroundColor: '#FFFFFF', elevation: 2, shadowColor: '#0A1F7A', shadowOpacity: 0.15, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
    segmentText: { fontSize: 14, fontWeight: '600', color: '#4A5368' },
    segmentTextSelected: { color: '#0A1F7A' },
    radiusCard: {
        backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E6EAF2',
        borderRadius: 20, padding: 16, marginBottom: 18,
    },
    radiusTitle: { fontSize: 14, fontWeight: '600', color: '#0B1B4D', marginBottom: 8 },
});

export default ServiceProviderServiceCategory;