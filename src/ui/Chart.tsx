/** Sales and profit as two lines. Touch and slide along it to read one place. */
import { useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Line, Path, Text as Label } from 'react-native-svg';

import type { Point } from '../logic/reports';
import { colors, fonts } from './theme';

const W = 304;
const H = 188;
const LEFT = 36;
const RIGHT = 12;
const BASE = 164;
export const PROFIT_COLOR = '#b85a14';

/** A round number of pesos at or above the highest sale. */
function ceiling(centavos: number): number {
  const pesos = Math.max(100, centavos / 100);
  const step = 10 ** Math.floor(Math.log10(pesos));
  return Math.ceil(pesos / step) * step;
}

type Props = {
  points: Point[];
  /** The place that is marked, and read below the graph. */
  selected: number;
  onSelect: (index: number) => void;
};

export function Chart({ points, selected, onSelect }: Props) {
  const [width, setWidth] = useState(0);
  const top = ceiling(Math.max(...points.map((p) => p.sales)));
  const last = Math.max(1, points.length - 1);
  const gap = (W - LEFT - RIGHT) / last;
  const x = (i: number) => (points.length === 1 ? LEFT : LEFT + i * gap);
  const y = (centavos: number) => BASE - (Math.max(0, centavos / 100) / top) * (BASE - 8);
  const path = (of: 'sales' | 'profit') =>
    points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p[of]).toFixed(1)}`).join('');
  const marks = [0, 0.5, 1];
  // Only the first, middle and last place are named, so names never overlap.
  const named = [...new Set([0, Math.round((points.length - 1) / 2), points.length - 1])];
  const at = Math.min(points.length - 1, Math.max(0, selected));

  function touch(event: GestureResponderEvent) {
    if (!width || points.length < 2) return;
    const unit = ((event.nativeEvent.locationX / width) * W - LEFT) / gap;
    const next = Math.min(points.length - 1, Math.max(0, Math.round(unit)));
    if (next !== at) onSelect(next);
  }

  return (
    <View style={styles.frame} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
        {marks.map((share) => (
          <Line key={share} x1={LEFT} x2={W - RIGHT} y1={y(top * share * 100)} y2={y(top * share * 100)} stroke={colors.line} />
        ))}
        {marks.map((share) => (
          <Label key={`t${share}`} x={0} y={y(top * share * 100) + 4} fontSize={12} fontFamily={fonts.regular} fill={colors.muted}>
            {top * share >= 1000 ? `${(top * share) / 1000}k` : String(top * share)}
          </Label>
        ))}
        {named.map((i) => (
          <Label
            key={points[i].key}
            x={x(i)}
            y={H - 4}
            fontSize={12}
            fontFamily={fonts.regular}
            fill={colors.muted}
            textAnchor={i === 0 && named.length > 1 ? 'start' : i === points.length - 1 && named.length > 1 ? 'end' : 'middle'}
          >
            {points[i].label}
          </Label>
        ))}
        <Path d={path('sales')} fill="none" stroke={colors.green} strokeWidth={2.5} strokeLinejoin="round" />
        <Path d={path('profit')} fill="none" stroke={PROFIT_COLOR} strokeWidth={2} strokeDasharray="5 3" strokeLinejoin="round" />
        <Line x1={x(at)} x2={x(at)} y1={4} y2={BASE} stroke={colors.muted} />
        <Circle cx={x(at)} cy={y(points[at].sales)} r={5} fill={colors.green} stroke={colors.paper} strokeWidth={2} />
      </Svg>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Graph"
        style={StyleSheet.absoluteFill}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        // A slide along the graph must not turn into a scroll of the page.
        onResponderTerminationRequest={() => false}
        onResponderGrant={touch}
        onResponderMove={touch}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: W / H },
});
