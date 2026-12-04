import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import { useStore } from '../src/db/StoreProvider';
import { ProductEditor } from '../src/ui/ProductEditor';

export default function Product() {
  const { store } = useStore();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  return (
    <>
      <Stack.Screen options={{ title: id ? 'Edit product' : 'New product' }} />
      <ProductEditor store={store} productId={id} onDone={() => router.back()} />
    </>
  );
}
