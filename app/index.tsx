// Temporary screen for testing the scanner on the store phone.
import { useAudioPlayer } from 'expo-audio';
import { CameraView, useCameraPermissions, type BarcodeType } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { createScanFilter } from '../src/logic/scanFilter';

const BARCODE_TYPES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128'];

type Scan = { id: number; code: string; source: string };

export default function ScanTest() {
  const [permission, requestPermission] = useCameraPermissions();
  const [scans, setScans] = useState<Scan[]>([]);
  const [torch, setTorch] = useState(false);
  const [typed, setTyped] = useState('');
  const beep = useAudioPlayer(require('../assets/beep.wav'));
  const accept = useRef(createScanFilter()).current;
  const nextId = useRef(0);

  function addScan(code: string, source: string) {
    beep.seekTo(0);
    beep.play();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    nextId.current += 1;
    const scan = { id: nextId.current, code, source };
    setScans((list) => [scan, ...list]);
  }

  function submitTyped() {
    const code = typed.trim();
    if (code) addScan(code, 'scanner / type');
    setTyped('');
  }

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title}>Scan test</Text>

      {permission?.granted ? (
        <CameraView
          style={styles.camera}
          facing="back"
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
          onBarcodeScanned={({ data, type }) => {
            if (accept(data, Date.now())) addScan(data, String(type));
          }}
        />
      ) : (
        <Pressable style={styles.button} onPress={requestPermission}>
          <Text style={styles.buttonText}>Payagan ang camera</Text>
        </Pressable>
      )}

      <View style={styles.row}>
        <Pressable style={styles.button} onPress={() => setTorch((on) => !on)}>
          <Text style={styles.buttonText}>{torch ? 'Patayin ang ilaw' : 'Ilaw'}</Text>
        </Pressable>
        <Pressable style={styles.button} onPress={() => setScans([])}>
          <Text style={styles.buttonText}>Burahin</Text>
        </Pressable>
      </View>

      <TextInput
        style={styles.input}
        value={typed}
        onChangeText={setTyped}
        onSubmitEditing={submitTyped}
        submitBehavior="submit"
        placeholder="Pindutin dito para sa external scanner"
        autoCorrect={false}
      />

      <Text style={styles.count}>Na-scan: {scans.length}</Text>
      <FlatList
        data={scans}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <Text style={styles.item}>
            {item.code} ({item.source})
          </Text>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12, backgroundColor: '#fff' },
  title: { fontSize: 28, fontWeight: 'bold', color: '#000' },
  camera: { height: 260 },
  row: { flexDirection: 'row', gap: 12 },
  button: { flex: 1, minHeight: 56, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0b5d1e', borderRadius: 8, paddingVertical: 12 },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  input: { borderWidth: 2, borderColor: '#000', borderRadius: 8, padding: 12, fontSize: 18, color: '#000' },
  count: { fontSize: 22, fontWeight: 'bold', color: '#000' },
  item: { fontSize: 20, paddingVertical: 6, color: '#000' },
});
