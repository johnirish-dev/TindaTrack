import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { forgetCopies } from '../../src/db/backupPhone';
import { useStore } from '../../src/db/StoreProvider';
import { Screen } from '../../src/ui/Screen';
import { UtangScreen } from '../../src/ui/UtangScreen';

export default function Utang() {
  const { store, isDemo, revision, stamp } = useStore();
  const [visits, setVisits] = useState(0);
  // Read again each time this tab is opened.
  useFocusEffect(useCallback(() => setVisits((n) => n + 1), []));

  return (
    <Screen>
      <UtangScreen key={revision} store={store} refresh={visits + stamp} forgetCopies={() => forgetCopies(isDemo)} />
    </Screen>
  );
}
