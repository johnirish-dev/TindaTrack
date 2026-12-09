import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';

import { useStore } from '../../src/db/StoreProvider';
import { Screen } from '../../src/ui/Screen';
import { SellScreen } from '../../src/ui/SellScreen';

export default function Benta() {
  const { store, revision, stamp } = useStore();
  const router = useRouter();
  const [focused, setFocused] = useState(0);
  // Products may have changed on another tab.
  useFocusEffect(useCallback(() => setFocused((times) => times + 1), []));

  return (
    <Screen>
      <SellScreen key={revision} store={store} focusKey={focused + stamp} onServices={() => router.push('/services')} />
    </Screen>
  );
}
