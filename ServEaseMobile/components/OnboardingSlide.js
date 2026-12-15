import React from 'react';
import { View, Text, Image, StyleSheet, useWindowDimensions } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { StarIcon as StarSvg } from '../assets/icons/icons';

// Local design values (self-contained on purpose: no shared file).
const COLORS = {
    blue: '#0057B8',
    navy: '#0A1F7A',
};
const SHADOW_FLOAT = {
    shadowColor: '#0A1F7A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 10,
};


// Filled star: the star icon from your icon files, with its fill set to the color.
const StarIcon = ({ size = 24, color = '#FFFFFF' }) => (
  <StarSvg width={size} height={size} color={color} fill={color} />
);

const CIRCLE = 72;   // hero circle (was 56)
const CARD_PAD = 16;

export default function OnboardingSlide({ item }) {
  const { width, height } = useWindowDimensions();
  const cardW = width - 40;                   // card margin 20 each side
  const innerW = cardW - CARD_PAD * 2;
  const cardH = height * 0.44;
  // Space left for the illustration = card height - padding - circle - gap.
  const maxImgH = cardH - CARD_PAD * 2 - CIRCLE - 12;
  // Use the real image dimensions so a re-exported/replaced PNG never needs its aspect edited.
  const src = item.image ? Image.resolveAssetSource(item.image) : null;
  const aspect = src && src.width && src.height ? src.width / src.height : (item.aspect || 1);
  // fit: use the full inner width; if that is too tall, shrink to the available height.
  let imgW = innerW, imgH = innerW / aspect;
  if (item.image && imgH > maxImgH) { imgH = maxImgH; imgW = maxImgH * aspect; }

  return (
    <View style={{ width }}>
      <LinearGradient
        colors={['#EAF3FB', '#F4F8FB']}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={[styles.card, { width: cardW, height: cardH }]}
      >
        {item.stars ? (
          <>
            <View style={styles.circleWrap}>
              <LinearGradient colors={['#0057B8', '#00897B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.circle} />
              <View style={styles.circleIcon}><StarIcon size={32} color="#FFFFFF" /></View>
            </View>
            <View style={styles.stars}>
              {[0, 1, 2, 3, 4].map((i) => <View key={i} style={styles.bigStar}><StarIcon size={36} color="#E2A82C" /></View>)}
            </View>
          </>
        ) : (
          <>
            <View style={styles.circleWrap}>
              <LinearGradient colors={['#0057B8', '#00897B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.circle} />
              <View style={styles.circleIcon}>
                {item.icon && item.icon.$$typeof || typeof item.icon === 'function'
                  ? <item.icon width={item.iconSize} height={item.iconSize} color="#FFFFFF" stroke="#FFFFFF" />
                  : <Image source={item.icon} style={{ width: item.iconSize, height: item.iconSize }} resizeMode="contain" />}
              </View>
            </View>
            <Image source={item.image} style={{ width: imgW, height: imgH, marginTop: 12 }} resizeMode="contain" />
          </>
        )}
      </LinearGradient>
      <Text style={styles.title} accessibilityRole="header">{item.title}</Text>
      <Text style={styles.body}>{item.body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: 'center', borderRadius: 28, alignItems: 'center', justifyContent: 'center', padding: CARD_PAD, overflow: 'hidden' },
  circleWrap: {
    width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2, alignItems: 'center', justifyContent: 'center',
    ...SHADOW_FLOAT, shadowColor: COLORS.blue, shadowOpacity: 0.25, elevation: 6,
  },
  circle: { width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2 },
  circleIcon: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  stars: { flexDirection: 'row', marginTop: 24 },
  bigStar: { marginHorizontal: 4 },
  title: { marginTop: 26, paddingHorizontal: 20, textAlign: 'center', fontSize: 26, lineHeight: 32, fontWeight: '700', color: COLORS.navy },
  body: { marginTop: 8, paddingHorizontal: 28, textAlign: 'center', fontSize: 16, lineHeight: 24, color: '#4A5368' },
});