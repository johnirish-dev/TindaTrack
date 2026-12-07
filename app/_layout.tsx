import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { StoreProvider } from '../src/db/StoreProvider';

export default function RootLayout() {
  return (
    <StoreProvider>
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="product" />
        <Stack.Screen name="quick-add" options={{ title: 'Quick add' }} />
        <Stack.Screen name="restock" options={{ title: 'Restock' }} />
        <Stack.Screen name="count" options={{ title: 'Count stock' }} />
        <Stack.Screen name="shopping" options={{ title: 'Shopping list' }} />
        <Stack.Screen name="demo" options={{ title: 'Demo data' }} />
        <Stack.Screen name="scan-test" options={{ title: 'Scan test' }} />
      </Stack>
      <StatusBar style="dark" />
    </StoreProvider>
  );
}
