import { SafeAreaView } from 'react-native-safe-area-context';

import { useStore } from '../src/db/StoreProvider';
import { ShoppingScreen } from '../src/ui/ShoppingScreen';
import { colors } from '../src/ui/theme';

export default function Shopping() {
  const { store } = useStore();
  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.background, padding: 12 }}>
      <ShoppingScreen store={store} />
    </SafeAreaView>
  );
}
