import { StyleSheet } from 'react-native';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import type { BottomTabParamList } from '../../navigation/types';
import { useBottomSheetStore } from '../../store/bottomSheetStore';
import { useSettingsStore } from '../../store/settingsStore';

/** Points at whichever step stands between the user and a route. */
export function NoRoute({ callsign }: { callsign: string | null }) {
  const navigation = useNavigation<NavigationProp<BottomTabParamList>>();
  const hasServer = useSettingsStore((s) => s.serverUrl !== '');
  const openStartRouting = useBottomSheetStore((s) => s.openStartRouting);

  return (
    <ScreenContainer style={styles.container}>
      {!hasServer ? (
        <EmptyState icon="route" title="Connect to a server first" message="Routes are calculated by your ChaseMapper server.">
          <Button
            variant="primary"
            label="Open settings"
            onPress={() => navigation.navigate('SettingsTab', { screen: 'Settings' })}
          />
        </EmptyState>
      ) : !callsign ? (
        <EmptyState icon="route" title="No balloon to drive to" message="Track a callsign, then come back here for directions to it.">
          <Button
            variant="primary"
            label="Track a callsign"
            onPress={() => navigation.navigate('AprsTab', { screen: 'AprsList' })}
          />
        </EmptyState>
      ) : (
        <EmptyState icon="route" title="No active route" message={`Get turn-by-turn directions to ${callsign}.`}>
          <Button variant="primary" label="Start routing" onPress={() => openStartRouting(callsign)} />
        </EmptyState>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', justifyContent: 'center' },
});
