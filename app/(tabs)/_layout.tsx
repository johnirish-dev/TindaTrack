import { Tabs } from 'expo-router/js-tabs';

import { TabBar, TABS } from '../../src/ui/TabBar';

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // Only the highlight below moves; the screens change at once.
        animation: 'none',
      }}
      tabBar={({ state, navigateToTab }) => (
        <TabBar
          current={state.routes[state.index].name}
          onOpen={(name) => {
            const route = state.routes.find((r) => r.name === name);
            if (route) navigateToTab(route.key);
          }}
        />
      )}
    >
      {TABS.map(({ name, title }) => (
        <Tabs.Screen key={name} name={name} options={{ title }} />
      ))}
    </Tabs>
  );
}
