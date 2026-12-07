import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';

import { colors } from '../../src/ui/theme';

type Icon = ComponentProps<typeof Ionicons>['name'];

/** Filled when open, outlined otherwise, so colour is not the only sign. */
const TABS: { name: string; title: string; open: Icon; closed: Icon }[] = [
  { name: 'index', title: 'Benta', open: 'cart', closed: 'cart-outline' },
  { name: 'paninda', title: 'Paninda', open: 'cube', closed: 'cube-outline' },
  { name: 'utang', title: 'Utang', open: 'book', closed: 'book-outline' },
  { name: 'today', title: 'Today', open: 'stats-chart', closed: 'stats-chart-outline' },
  { name: 'more', title: 'More', open: 'menu', closed: 'menu-outline' },
];

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.green,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 13, fontWeight: 'bold' },
      }}
    >
      {TABS.map(({ name, title, open, closed }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            tabBarIcon: ({ focused }) => (
              <Ionicons name={focused ? open : closed} size={26} color={focused ? colors.green : colors.muted} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
