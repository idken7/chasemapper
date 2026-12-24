import { ScrollView, StyleSheet, Switch, View } from 'react-native';
import { ListRow } from '../../components/ui/ListRow';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { Segmented } from '../../components/ui/Segmented';
import { BodyText } from '../../components/ui/Text';
import { emitClientSettingsUpdate } from '../../api/socket';
import { useConfigStore } from '../../store/configStore';
import { useConnectionStore } from '../../store/connectionStore';
import { useLocationShareStore } from '../../store/locationShareStore';
import { useSettingsStore } from '../../store/settingsStore';
import { colors, fontSizes, layout, radii, spacing } from '../../theme/tokens';
import { summarizeConnection, type ConnectionSummary } from '../../utils/connectionSummary';
import type { UnitSystem } from '../../utils/units';
import { normalizeServerUrl, serverUrlError } from './serverUrl';
import { SettingsField } from './SettingsField';
import { SettingsGroup } from './SettingsGroup';

const UNIT_OPTIONS: { value: UnitSystem; label: string }[] = [
  { value: 'metric', label: 'Metric' },
  { value: 'imperial', label: 'Imperial' },
];

const TONE_COLOR: Record<ConnectionSummary['tone'], string> = {
  ok: colors.success,
  pending: colors.textFaint,
  problem: colors.error,
};

// Same minimum as the web settings form.
const MIN_INTERVAL_S = 5;
const intervalError = (text: string) =>
  /^\d+$/.test(text) && Number(text) >= MIN_INTERVAL_S ? null : `${MIN_INTERVAL_S} or more`;

export function SettingsScreen() {
  const settings = useSettingsStore();
  const { status, lastError, connectedChasers } = useConnectionStore();
  const config = useConfigStore((s) => s.config);
  const locationShareError = useLocationShareStore((s) => s.error);

  const connection = summarizeConnection(settings.serverUrl, status, lastError);
  const connected = status === 'connected';
  const canEditServer = connected && config !== null;

  return (
    <ScreenContainer>
      <ScreenHeader title="Settings" />
      <ScrollView
        contentContainerStyle={styles.content}
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
      >
        <SettingsGroup title="Server" footer={connection.help} footerIsError={connection.tone === 'problem'}>
          <ListRow label="Status">
            <View style={styles.status} accessible accessibilityLabel={`Server status: ${connection.label}`}>
              <View style={[styles.dot, { backgroundColor: TONE_COLOR[connection.tone] }]} />
              <BodyText style={styles.statusLabel}>{connection.label}</BodyText>
            </View>
          </ListRow>
          {connected && (
            <ListRow label="Devices connected" detail="Including this phone" value={String(connectedChasers)} />
          )}
          <SettingsField
            label="Address"
            value={settings.serverUrl}
            onCommit={(url) => settings.setServerUrl(normalizeServerUrl(url))}
            validate={serverUrlError}
            placeholder="http://192.168.1.20:5001"
            keyboardType="url"
            autoCapitalize="none"
            textContentType="URL"
          />
          <SettingsField
            label="API key"
            value={settings.apiKey ?? ''}
            onCommit={(key) => settings.setApiKey(key || null)}
            placeholder="None"
            autoCapitalize="none"
            secureTextEntry
            last
          />
        </SettingsGroup>

        <SettingsGroup title="My chase car" footer={locationShareError} footerIsError>
          <SettingsField
            label="Callsign or name"
            value={settings.chaserName}
            onCommit={settings.setChaserName}
            placeholder="Not set"
            autoCapitalize="characters"
          />
          <ListRow label="Share my live location" detail="Shows your car to other chasers" last>
            <Switch
              value={settings.shareLocation}
              onValueChange={settings.setShareLocation}
              trackColor={{ true: colors.accent }}
              accessibilityLabel="Share my live location"
            />
          </ListRow>
        </SettingsGroup>

        <SettingsGroup
          title="Update intervals"
          footer={canEditServer ? 'Applies to everyone on this server.' : 'Connect to the server to change these.'}
        >
          <SettingsField
            label="Prediction"
            value={config ? String(config.pred_update_rate) : ''}
            onCommit={(seconds) => emitClientSettingsUpdate({ pred_update_rate: Number(seconds) })}
            validate={intervalError}
            unit="s"
            placeholder="—"
            keyboardType="number-pad"
            editable={canEditServer}
          />
          <SettingsField
            label="APRS polling"
            value={config ? String(config.aprs_poll_interval) : ''}
            onCommit={(seconds) => emitClientSettingsUpdate({ aprs_poll_interval: Number(seconds) })}
            validate={intervalError}
            unit="s"
            placeholder="—"
            keyboardType="number-pad"
            editable={canEditServer}
            last
          />
        </SettingsGroup>

        <SettingsGroup title="Display">
          <ListRow label="Units" last>
            <Segmented value={settings.units} options={UNIT_OPTIONS} onChange={settings.setUnits} accessibilityLabel="Units" />
          </ListRow>
        </SettingsGroup>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing.xxl },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: radii.pill },
  statusLabel: { fontSize: fontSizes.md },
});
