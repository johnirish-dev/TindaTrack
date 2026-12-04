import { StyleSheet, Text } from 'react-native';

import { Screen } from './Screen';

export function ComingSoon({ title, step }: { title: string; step: number }) {
  return (
    <Screen title={title}>
      <Text style={styles.text}>Gagawin pa ito sa step {step}.</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({ text: { fontSize: 20, color: '#000' } });
