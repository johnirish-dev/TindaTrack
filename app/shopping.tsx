import { SafeAreaView } from 'react-native-safe-area-context';

import { useStore } from '../src/db/StoreProvider';
import { ShoppingScreen } from '../src/ui/ShoppingScreen';

export default function Shopping() {
  const { store } = useStore();
  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: '#fff', padding: 12 }}>
      <ShoppingScreen store={store} />
    </SafeAreaView>
  );
}
