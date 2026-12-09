/** The bottom tabs. One highlight slides to the open tab; no press ripple. */
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from './Text';
import { colors } from './theme';

type Icon = ComponentProps<typeof Ionicons>['name'];

/** Filled when open, outlined otherwise, so colour is not the only sign. */
export const TABS: { name: string; title: string; open: Icon; closed: Icon }[] = [
  { name: 'index', title: 'Benta', open: 'cart', closed: 'cart-outline' },
  { name: 'paninda', title: 'Paninda', open: 'cube', closed: 'cube-outline' },
  { name: 'utang', title: 'Utang', open: 'book', closed: 'book-outline' },
  { name: 'today', title: 'Reports', open: 'stats-chart', closed: 'stats-chart-outline' },
  { name: 'more', title: 'More', open: 'menu', closed: 'menu-outline' },
];

const PILL = 64;

type Props = { current: string; onOpen: (name: string) => void };

export function TabBar({ current, onOpen }: Props) {
  const { bottom } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const still = useReducedMotion();
  const each = width / TABS.length;
  const index = Math.max(0, TABS.findIndex((tab) => tab.name === current));

  return (
    <View style={[styles.bar, { height: 72 + bottom, paddingBottom: bottom }]}>
      <Animated.View
        style={[
          styles.pill,
          {
            transform: [{ translateX: index * each + (each - PILL) / 2 }],
            transitionProperty: 'transform',
            transitionDuration: still ? 0 : 220,
            transitionTimingFunction: 'ease-out',
          },
        ]}
      />
      {TABS.map((tab) => {
        const open = tab.name === current;
        const color = open ? colors.greenDeep : colors.muted;
        return (
          <Pressable
            key={tab.name}
            accessibilityRole="tab"
            accessibilityState={{ selected: open }}
            style={styles.tab}
            onPress={() => onOpen(tab.name)}
          >
            <View style={styles.icon}>
              <Ionicons name={open ? tab.open : tab.closed} size={24} color={color} />
            </View>
            <Text style={[styles.label, { color }]}>{tab.title}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: colors.paper, borderTopWidth: 1, borderColor: colors.line },
  pill: { position: 'absolute', left: 0, top: 8, width: PILL, height: 32, borderRadius: 16, backgroundColor: colors.tint },
  tab: { flex: 1, alignItems: 'center', paddingTop: 8, gap: 4 },
  icon: { height: 32, justifyContent: 'center' },
  label: { fontSize: 12, fontWeight: 'bold' },
});
