import { Tabs } from 'expo-router/js-tabs';

const TABS = [
  { name: 'index', title: 'Benta' },
  { name: 'paninda', title: 'Paninda' },
  { name: 'utang', title: 'Utang' },
  { name: 'today', title: 'Today' },
  { name: 'more', title: 'More' },
];

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#0b5d1e',
        tabBarInactiveTintColor: '#333',
        // Words only for now: no icon library.
        tabBarIconStyle: { display: 'none' },
        tabBarLabelStyle: { fontSize: 15, fontWeight: 'bold' },
        tabBarItemStyle: { justifyContent: 'center' },
      }}
    >
      {TABS.map(({ name, title }) => (
        <Tabs.Screen key={name} name={name} options={{ title }} />
      ))}
    </Tabs>
  );
}
