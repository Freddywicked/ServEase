// components/RatingSummary.js
// Shared rating block (big score + review count + 5..1 bars).
// Used by ServiceProviderProfile (compact) and ProviderReviews (full size).
// Every number comes from props, which come from the backend.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

// TODO: set these to the font names you linked for Roboto / Quicksand.
const FONTS = {
  robotoBold: 'Roboto-Bold',
  robotoMedium: 'Roboto-Medium',
  robotoRegular: 'Roboto-Regular',
  quicksand: 'Quicksand-Regular',
};

export default function RatingSummary({ average = 0, total = 0, distribution = {}, compact = false }) {
  const c = compact;
  const max = Math.max(total, 1);
  const label = `${total} review${total === 1 ? '' : 's'}`;

  return (
    <View style={[styles.row, c && styles.rowCompact]}>
      <View style={[styles.left, c && styles.leftCompact]}>
        <View style={styles.scoreRow}>
          <Text style={[styles.star, c && styles.starCompact]}>★</Text>
          <Text style={[styles.score, c && styles.scoreCompact]}>
            {Number(average || 0).toFixed(1)}
          </Text>
        </View>
        <Text style={[styles.count, c && styles.countCompact]}>{label}</Text>
      </View>

      <View style={styles.bars}>
        {[5, 4, 3, 2, 1].map((n) => {
          const count = Number(distribution[n] ?? distribution[String(n)] ?? 0);
          const pct = total > 0 ? (count / max) * 100 : 0;
          return (
            <View key={n} style={[styles.barRow, c && styles.barRowCompact]}>
              <Text style={[styles.barLabel, c && styles.barLabelCompact]}>{n}</Text>
              <View style={[styles.track, c && styles.trackCompact]}>
                <View style={[styles.fill, c && styles.fillCompact, { width: `${pct}%` }]} />
              </View>
              <Text style={[styles.barCount, c && styles.barCountCompact]}>{count}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  rowCompact: {},
  left: { width: 83, alignItems: 'center', justifyContent: 'center' },
  leftCompact: { width: 70 },
  scoreRow: { flexDirection: 'row', alignItems: 'center' },
  star: { color: '#FFDD03', fontSize: 19, marginRight: 4 },
  starCompact: { fontSize: 16, marginRight: 3 },
  score: { fontFamily: FONTS.robotoBold, fontSize: 20, lineHeight: 23, color: '#292727' },
  scoreCompact: {},
  count: { fontFamily: FONTS.quicksand, fontSize: 10, lineHeight: 12, color: '#484040', marginTop: 6 },
  countCompact: { marginTop: 4 },
  bars: { flex: 1, marginLeft: 8 },
  barRow: { flexDirection: 'row', alignItems: 'center', height: 14 },
  barRowCompact: { height: 10 },
  barLabel: { width: 10, fontFamily: FONTS.robotoMedium, fontSize: 9, color: '#586880' },
  barLabelCompact: { fontSize: 7, width: 8 },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: '#F6FAF9', marginHorizontal: 6, overflow: 'hidden' },
  trackCompact: {},
  fill: { height: 6, borderRadius: 3, backgroundColor: '#0255AF' },
  fillCompact: {},
  barCount: { width: 16, textAlign: 'right', fontFamily: FONTS.robotoRegular, fontSize: 9, color: '#586880' },
  barCountCompact: { fontSize: 7, width: 14 },
});