import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';

import { useStore } from '../../src/db/StoreProvider';
import { Screen } from '../../src/ui/Screen';
import { TodayScreen } from '../../src/ui/TodayScreen';

export default function Today() {
  const { store, revision } = useStore();
  const router = useRouter();
  const [visits, setVisits] = useState(0);
  // Read again each time this tab is opened.
  useFocusEffect(useCallback(() => setVisits((n) => n + 1), []));

  return (
    <Screen title="Today">
      <TodayScreen key={revision} store={store} refresh={visits} onShopping={() => router.push('/shopping')} />
    </Screen>
  );
}
