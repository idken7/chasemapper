import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { useNavigation, type CompositeNavigationProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { Touchable } from '../../components/ui/Touchable';
import { emitAprsRefreshRequest } from '../../api/socket';
import { useAprsStore } from '../../store/aprsStore';
import { useConfigStore } from '../../store/configStore';
import { useConnectionStore } from '../../store/connectionStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useTelemetryStore } from '../../store/telemetryStore';
import { colors, layout, radii } from '../../theme/tokens';
import { summarizeConnection } from '../../utils/connectionSummary';
import { useNow } from '../../utils/useNow';
import type { AprsStackParamList, BottomTabParamList } from '../../navigation/types';
import { AddCallsignForm } from './AddCallsignForm';
import { AprsRow } from './AprsRow';
import { useReferencePosition } from './useReferencePosition';

type Navigation = CompositeNavigationProp<
  NativeStackNavigationProp<AprsStackParamList, 'AprsList'>,
  BottomTabNavigationProp<BottomTabParamList>
>;

const AGE_TICK_MS = 5000;

// A fresh `[]` in a Zustand selector would change every snapshot and loop forever.
const NO_CALLSIGNS: string[] = [];

export function AprsListScreen() {
  const navigation = useNavigation<Navigation>();
  const [adding, setAdding] = useState(false);
  const now = useNow(AGE_TICK_MS);
  const referencePosition = useReferencePosition();

  const config = useConfigStore((s) => s.config);
  const callsigns = config?.aprs_callsigns ?? NO_CALLSIGNS;
  const balloons = useTelemetryStore((s) => s.balloons);
  const refreshing = useAprsStore((s) => s.refreshingCallsigns);
  const startRefreshing = useAprsStore((s) => s.startRefreshing);
  const units = useSettingsStore((s) => s.units);
  const serverUrl = useSettingsStore((s) => s.serverUrl);
  const status = useConnectionStore((s) => s.status);
  const lastError = useConnectionStore((s) => s.lastError);
  const connected = status === 'connected';

  const refreshAll = () => {
    if (!connected) return;
    for (const callsign of callsigns) {
      startRefreshing(callsign);
      emitAprsRefreshRequest(callsign);
    }
  };

  const renderList = () => {
    if (callsigns.length > 0) {
      return (
        <Card style={styles.list}>
          {callsigns.map((callsign, index) => (
            <AprsRow
              key={callsign}
              callsign={callsign}
              telem={balloons[callsign]?.telem}
              referencePosition={referencePosition}
              units={units}
              now={now}
              refreshing={connected && !!refreshing[callsign]}
              last={index === callsigns.length - 1}
              onOpen={() => navigation.navigate('CallsignDetail', { callsign })}
            />
          ))}
        </Card>
      );
    }
    if (config) {
      return (
        <EmptyState
          icon="aprs"
          title="No callsigns tracked"
          message="Add a balloon’s APRS callsign to see its altitude, distance and predicted landing."
        >
          {!adding && <Button label="Add callsign" icon="plus" variant="primary" onPress={() => setAdding(true)} />}
        </EmptyState>
      );
    }
    const connection = summarizeConnection(serverUrl, status, lastError);
    return (
      <EmptyState
        icon="aprs"
        title={connection.label}
        message={connection.help ?? 'Tracked callsigns appear here once the server answers.'}
      >
        {connection.help && (
          <Button label="Open settings" onPress={() => navigation.navigate('SettingsTab', { screen: 'Settings' })} />
        )}
      </EmptyState>
    );
  };

  return (
    <ScreenContainer>
      <ScreenHeader title="APRS">
        {config && (
          <Touchable
            style={styles.addToggle}
            onPress={() => setAdding((open) => !open)}
            accessibilityLabel={adding ? 'Cancel adding' : 'Add callsign'}
          >
            <Icon name={adding ? 'close' : 'plus'} color={colors.text} size={20} />
          </Touchable>
        )}
      </ScreenHeader>
      {adding && <AddCallsignForm tracked={callsigns} connected={connected} onAdded={() => setAdding(false)} />}
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={connected && callsigns.some((callsign) => refreshing[callsign])}
            onRefresh={refreshAll}
            tintColor={colors.textMuted}
          />
        }
      >
        {renderList()}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  addToggle: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
    borderRadius: radii.md,
    backgroundColor: colors.bgControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { padding: layout.screenPadding },
  list: { padding: 0 },
});
