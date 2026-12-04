import { useLocalSearchParams, useRouter } from 'expo-router';

import { useStore } from '../src/db/StoreProvider';
import { QuickAdd } from '../src/ui/QuickAdd';

export default function QuickAddScreen() {
  const { store } = useStore();
  const { barcode } = useLocalSearchParams<{ barcode: string }>();
  const router = useRouter();
  return <QuickAdd store={store} barcode={barcode ?? ''} onDone={() => router.back()} />;
}
