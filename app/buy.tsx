import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useStore } from '../src/db/StoreProvider';
import { BuyScreen } from '../src/ui/BuyScreen';
import { colors } from '../src/ui/theme';

export default function Buy() {
  const { store } = useStore();
  const router = useRouter();
  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.background, padding: 12 }}>
      <BuyScreen store={store} onDone={() => router.back()} />
    </SafeAreaView>
  );
}
