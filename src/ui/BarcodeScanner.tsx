/** A full-screen camera that reads one barcode, then hands it back. */
import { useAudioPlayer } from 'expo-audio';
import { CameraView, useCameraPermissions, type BarcodeType } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { createScanFilter } from '../logic/scanFilter';

const BARCODE_TYPES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128'];

/** Mount it only while scanning, so the camera is off the rest of the time. */
export function BarcodeScanner({ onScanned, onClose }: { onScanned: (code: string) => void; onClose: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [filter] = useState(createScanFilter);
  const beep = useAudioPlayer(require('../../assets/beep.wav'));

  function read(data: string, type: string) {
    if (!filter.fromCamera(data, type, Date.now())) return;
    beep.seekTo(0);
    beep.play();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onScanned(data);
  }

  const button = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" style={styles.button} onPress={onPress}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen}>
        <Text style={styles.title}>Point the camera at the barcode</Text>
        {permission?.granted ? (
          <CameraView
            style={styles.camera}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
            onBarcodeScanned={({ data, type }) => read(data, type)}
          />
        ) : (
          <View style={styles.camera}>{button('Allow camera', requestPermission)}</View>
        )}
        {button(torch ? 'Light off' : 'Light on', () => setTorch((on) => !on))}
        {button('Close', onClose)}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12, backgroundColor: '#fff' },
  title: { fontSize: 20, fontWeight: 'bold', color: '#000' },
  camera: { flex: 1, justifyContent: 'center' },
  button: { minHeight: 56, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0b5d1e', borderRadius: 8 },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
});
