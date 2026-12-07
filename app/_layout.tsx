import {
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { StoreProvider } from '../src/db/StoreProvider';
import { colors, fonts } from '../src/ui/theme';

export default function RootLayout() {
  const [loaded, failed] = useFonts({
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  // If the font cannot load, the phone's own font is better than no app.
  if (!loaded && !failed) return null;

  return (
    <StoreProvider>
      <Stack
        screenOptions={{
          headerTitleStyle: { fontFamily: fonts.bold, color: colors.ink },
          headerTintColor: colors.green,
          headerStyle: { backgroundColor: colors.background },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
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
