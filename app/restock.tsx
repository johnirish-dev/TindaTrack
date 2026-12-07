import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useStore } from '../src/db/StoreProvider';
import { RestockScreen } from '../src/ui/RestockScreen';
import { colors } from '../src/ui/theme';

export default function Restock() {
  const { store } = useStore();
  const router = useRouter();
  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.background, padding: 12 }}>
      <RestockScreen store={store} onDone={() => router.back()} />
    </SafeAreaView>
  );
}
