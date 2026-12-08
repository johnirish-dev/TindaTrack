/** Sales and profit as two lines. Tap a place to read its numbers. */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedProps, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Line, Path, Text as Label } from 'react-native-svg';

import { formatPeso } from '../logic/money';
import type { Point } from '../logic/reports';
import { Text } from './Text';
import { colors, fonts } from './theme';

const W = 304;
const H = 188;
const LEFT = 36;
const BASE = 164;
export const PROFIT_COLOR = '#a86200';
const AnimatedPath = Animated.createAnimatedComponent(Path);

/** A round number of pesos at or above the highest sale. */
function ceiling(centavos: number): number {
  const pesos = Math.max(100, centavos / 100);
  const step = 10 ** Math.floor(Math.log10(pesos));
  return Math.ceil(pesos / step) * step;
}

/** `draw` draws the sales line in, after the person picks a range. */
export function Chart({ points, draw, unit }: { points: Point[]; draw: boolean; unit: string }) {
  const [picked, setPicked] = useState<number | null>(null);
  const reduced = useReducedMotion();
  const top = ceiling(Math.max(...points.map((p) => p.sales)));
  const last = points.length - 1;
  const gap = (W - LEFT - 8) / last;
  const x = (i: number) => LEFT + i * gap;
  const y = (centavos: number) => BASE - (Math.max(0, centavos / 100) / top) * (BASE - 8);
  const path = (of: 'sales' | 'profit') =>
    points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p[of]).toFixed(1)}`).join('');
  const length = points.reduce((sum, p, i) => (i ? sum + Math.hypot(gap, y(p.sales) - y(points[i - 1].sales)) : 0), 0);

  const hidden = useSharedValue(draw && !reduced ? 1 : 0);
  useEffect(() => {
    hidden.set(withTiming(0, { duration: 600 }));
  }, [hidden]);
  const drawn = useAnimatedProps(() => ({ strokeDashoffset: hidden.get() * length }));

  const every = Math.ceil(points.length / 5);
  const chosen = picked === null ? null : points[picked];
  const marks = [0, 0.5, 1];

  return (
    <View>
      <View style={styles.frame}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
          {marks.map((share) => (
            <Line key={share} x1={LEFT} x2={W - 8} y1={y(top * share * 100)} y2={y(top * share * 100)} stroke={colors.line} />
          ))}
          {marks.map((share) => (
            <Label key={`t${share}`} x={0} y={y(top * share * 100) + 4} fontSize={12} fontFamily={fonts.regular} fill={colors.muted}>
              {top * share >= 1000 ? `${(top * share) / 1000}k` : String(top * share)}
            </Label>
          ))}
          {points.map((p, i) =>
            // Counted back from today, so the last day is always named.
            (last - i) % every ? null : (
              <Label
                key={p.key}
                x={x(i)}
                y={H - 4}
                fontSize={12}
                fontFamily={fonts.regular}
                fill={colors.muted}
                textAnchor={i === last ? 'end' : 'middle'}
              >
                {p.label}
              </Label>
            ),
          )}
          <AnimatedPath
            d={path('sales')}
            animatedProps={drawn}
            strokeDasharray={[length || 1, length || 1]}
            fill="none"
            stroke={colors.green}
            strokeWidth={2.5}
            strokeLinejoin="round"
          />
          <Path d={path('profit')} fill="none" stroke={PROFIT_COLOR} strokeWidth={2} strokeDasharray="5 3" strokeLinejoin="round" />
          {picked !== null && <Line x1={x(picked)} x2={x(picked)} y1={4} y2={BASE} stroke={colors.muted} />}
        </Svg>
        <View style={[styles.taps, { left: `${((LEFT - gap / 2) / W) * 100}%`, right: `${((8 - gap / 2) / W) * 100}%` }]}>
          {points.map((p, i) => (
            <Pressable
              key={p.key}
              accessibilityRole="button"
              accessibilityLabel={`${p.label}, sales ${formatPeso(p.sales)}`}
              style={styles.tap}
              onPress={() => setPicked(i)}
            />
          ))}
        </View>
      </View>
      <Text style={styles.read}>
        {chosen
          ? `${chosen.label}: sales ${formatPeso(chosen.sales)}, profit ${formatPeso(chosen.profit)}`
          : `Tap the graph to see one ${unit}.`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: W / H },
  taps: { position: 'absolute', top: 0, bottom: 0, flexDirection: 'row' },
  tap: { flex: 1 },
  read: { fontSize: 14, color: colors.muted, textAlign: 'center', paddingTop: 8 },
});
