/** Temporary screen: photograph a receipt and see what the phone can read on it. */
import { CameraView, useCameraPermissions } from 'expo-camera';
import { getDocumentAsync } from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { recognizeText } from 'expo-mlkit-ocr';
import { shareAsync } from 'expo-sharing';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { receiptRows } from '../logic/receiptRows';
import { cards } from './cards';
import { BigButton } from './Sheet';
import { Text } from './Text';
import { colors, radius, space } from './theme';

/** Photos are only for reading: they are not kept. */
function remove(uri: string) {
  try {
    new File(uri).delete();
  } catch {
    // The phone clears its cache by itself.
  }
}

export function ReceiptTest() {
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const busy = useRef(false);
  const [rows, setRows] = useState<string[] | null>(null);
  const [message, setMessage] = useState('');

  async function read(photo: () => Promise<string | undefined>) {
    if (busy.current) return;
    busy.current = true;
    setMessage('Reading...');
    let uri: string | undefined;
    try {
      uri = await photo();
      if (uri) setRows(receiptRows(await recognizeText(uri)));
      setMessage('');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      if (uri) remove(uri);
      busy.current = false;
    }
  }

  const take = () => read(async () => (await camera.current!.takePictureAsync({ quality: 1 }))?.uri);
  const choose = () => read(async () => (await getDocumentAsync({ type: 'image/*' })).assets?.[0]?.uri);

  async function share() {
    try {
      const file = new File(Paths.cache, 'receipt-text.txt');
      file.write(rows!.join('\n'));
      await shareAsync(file.uri, { mimeType: 'text/plain' });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  if (rows) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={cards.sub}>{rows.length ? `${rows.length} rows read` : 'No text was read'}</Text>
        {rows.length > 0 && (
          <View style={styles.paper}>
            {rows.map((row, index) => (
              <Text key={index} style={styles.row} selectable>
                {row}
              </Text>
            ))}
          </View>
        )}
        {!!message && <Text style={cards.tag}>{message}</Text>}
        {rows.length > 0 && <BigButton label="Share the text" onPress={share} />}
        <BigButton plain label="Another photo" onPress={() => setRows(null)} />
      </ScrollView>
    );
  }

  return (
    <View style={[styles.content, styles.fill]}>
      {permission?.granted ? (
        <CameraView ref={camera} style={styles.camera} facing="back" />
      ) : (
        <View style={[styles.camera, styles.empty]}>
          <BigButton label="Allow the camera" onPress={requestPermission} />
        </View>
      )}
      <Text style={cards.sub}>{message || 'Fill the screen with the receipt, flat and in good light.'}</Text>
      <BigButton label="Take photo" disabled={!permission?.granted} onPress={take} />
      <BigButton plain label="Choose a photo" onPress={choose} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.l, gap: space.s },
  fill: { flex: 1 },
  camera: { flex: 1, borderRadius: radius.m, overflow: 'hidden' },
  empty: { alignItems: 'center', justifyContent: 'center' },
  paper: { backgroundColor: colors.paper, borderRadius: radius.m, padding: space.m, gap: space.xs },
  row: { fontSize: 14, color: colors.ink },
});
