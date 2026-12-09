import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useStore } from '../../src/db/StoreProvider';
import { Screen } from '../../src/ui/Screen';
import { ReportsScreen } from '../../src/ui/ReportsScreen';

export default function Today() {
  const { store, revision, stamp } = useStore();
  const [visits, setVisits] = useState(0);
  // Read again each time this tab is opened.
  useFocusEffect(useCallback(() => setVisits((n) => n + 1), []));

  return (
    <Screen>
      <ReportsScreen key={revision} store={store} refresh={visits + stamp} />
    </Screen>
  );
}
