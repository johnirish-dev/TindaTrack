import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts } from '../../src/ui/theme';

type Icon = ComponentProps<typeof Ionicons>['name'];

/** Filled when open, outlined otherwise, so colour is not the only sign. */
const TABS: { name: string; title: string; open: Icon; closed: Icon }[] = [
  { name: 'index', title: 'Benta', open: 'cart', closed: 'cart-outline' },
  { name: 'paninda', title: 'Paninda', open: 'cube', closed: 'cube-outline' },
  { name: 'utang', title: 'Utang', open: 'book', closed: 'book-outline' },
  { name: 'today', title: 'Reports', open: 'stats-chart', closed: 'stats-chart-outline' },
  { name: 'more', title: 'More', open: 'menu', closed: 'menu-outline' },
];

export default function TabLayout() {
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.greenDeep,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 12, fontFamily: fonts.bold },
        tabBarStyle: { height: 72 + bottom, paddingTop: 8, backgroundColor: colors.paper, borderTopColor: colors.line },
        // Tabs are used all day: switching is instant.
        animation: 'none',
      }}
    >
      {TABS.map(({ name, title, open, closed }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            tabBarIcon: ({ focused }) => (
              <View style={[styles.pill, focused && styles.open]}>
                <Ionicons name={focused ? open : closed} size={24} color={focused ? colors.greenDeep : colors.muted} />
              </View>
            ),
          }}
        />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  pill: { width: 64, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 16 },
  open: { backgroundColor: colors.tint },
});
