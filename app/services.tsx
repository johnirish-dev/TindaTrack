import { SafeAreaView } from 'react-native-safe-area-context';

import { useStore } from '../src/db/StoreProvider';
import { ServicesScreen } from '../src/ui/ServicesScreen';
import { colors } from '../src/ui/theme';

export default function Services() {
  const { store, revision } = useStore();
  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.background, padding: 12 }}>
      <ServicesScreen key={revision} store={store} />
    </SafeAreaView>
  );
}
