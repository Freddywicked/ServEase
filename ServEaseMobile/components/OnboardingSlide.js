// components/OnboardingSlide.js  - renders ONE slide; use as renderItem in OnboardingTutorial's FlatList
import React from 'react';
import { View, Text, Image, StyleSheet, useWindowDimensions } from 'react-native';

const ELLIPSE = require('../assets/tutorial/icon_bigellipse.png');      // gradient circle (use @2x/@3x automatically by RN)
const STAR = require('../assets/tutorial/icon_star.png');               // yellow rating stars
const STAR_WHITE = require('../assets/tutorial/icon_star_white.png');   // white star inside the gradient circle

export default function OnboardingSlide({ item }) {
  const { width, height } = useWindowDimensions();
  const cardW = width - 56;                   // card margin 28 each side
  const innerW = cardW - 32;                  // card padding 16 each side
  const cardH = height * 0.44;
  // Space left for the illustration = card height - padding - circle - gap.
  const maxImgH = cardH - 32 - 56 - 12;
  // Use the real image dimensions so a re-exported/replaced PNG never needs its aspect edited.
  const src = item.image ? Image.resolveAssetSource(item.image) : null;
  const aspect = src && src.width && src.height ? src.width / src.height : (item.aspect || 1);
  // fit: use the full inner width; if that is too tall, shrink to the available height.
  let imgW = innerW, imgH = innerW / aspect;
  if (item.image && imgH > maxImgH) { imgH = maxImgH; imgW = maxImgH * aspect; }

  return (
    <View style={{ width }}>
      <View style={[styles.card, { width: cardW, height: cardH }]}>
        {item.stars ? (
          <>
            <View style={styles.circleWrap}>
              <Image source={ELLIPSE} style={styles.circle} />
              <Image source={STAR_WHITE} style={{ position: 'absolute', width: 28, height: 26 }} resizeMode="contain" />
            </View>
            <View style={styles.stars}>
              {[0, 1, 2, 3, 4].map((i) => <Image key={i} source={STAR} style={styles.bigStar} resizeMode="contain" />)}
            </View>
          </>
        ) : (
          <>
            <View style={styles.circleWrap}>
              <Image source={ELLIPSE} style={styles.circle} />
              <Image source={item.icon} style={{ position: 'absolute', width: item.iconSize, height: item.iconSize }} resizeMode="contain" />
            </View>
            <Image source={item.image} style={{ width: imgW, height: imgH, marginTop: 12 }} resizeMode="contain" />
          </>
        )}
      </View>
      <Text style={styles.title}>{item.title}</Text>
      <Text style={styles.body}>{item.body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: 'center', backgroundColor: '#F4F8F7', borderRadius: 20, alignItems: 'center', justifyContent: 'center', padding: 16 },
  circleWrap: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 56, height: 56 },
  stars: { flexDirection: 'row', marginTop: 20 },
  bigStar: { width: 34, height: 32, marginHorizontal: 4 },
  title: { marginTop: 24, textAlign: 'center', fontSize: 20, fontWeight: '700', color: '#0B1F6B' },
  body: { marginTop: 8, paddingHorizontal: 32, textAlign: 'center', fontSize: 13, lineHeight: 19, color: '#5A6472' },
});