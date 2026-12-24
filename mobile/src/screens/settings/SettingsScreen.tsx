import { useEffect, useState, type ReactNode } from 'react';
import { Touchable } from '../../components/ui/Touchable';
import { ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { BodyText, MonoText } from '../../components/ui/Text';
import { Dropdown } from '../../components/ui/Dropdown';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { useSettingsStore } from '../../store/settingsStore';
import { useConnectionStore } from '../../store/connectionStore';
import { useConfigStore } from '../../store/configStore';
import { useLocationShareStore } from '../../store/locationShareStore';
import { emitClientSettingsUpdate } from '../../api/socket';
import { colors, fonts, spacing } from '../../theme/tokens';
import type { UnitSystem } from '../../utils/units';

const UNIT_OPTIONS: { value: UnitSystem; label: string }[] = [
  { value: 'metric', label: 'Metric' },
  { value: 'imperial', label: 'Imperial' },
];

const STATUS_LABEL: Record<string, string> = {
  disconnected: 'Disconnected',
  connecting: 'Connecting…',
  connected: 'Connected',
  reconnecting: 'Reconnecting…',
  error: 'Connection error',
};

// M6 renders Settings as a flat, borderless list grouped under all-caps section
// headers with divider lines between rows — not boxed cards. `last` suppresses the
// divider on a section's final row, matching the mockup exactly.
function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <MonoText style={styles.sectionTitle}>{title}</MonoText>
      {children}
    </View>
  );
}

function Row({
  label,
  children,
  last,
}: {
  label: string;
  children: ReactNode;
  last?: boolean;
}) {
  return (
    <View style={[styles.row, !last && styles.rowDivider]}>
      <BodyText style={styles.rowLabel}>{label}</BodyText>
      {children}
    </View>
  );
}

function ValueText({ children, accent }: { children: ReactNode; accent?: boolean }) {
  return <MonoText style={[styles.value, accent && styles.valueAccent]}>{children}</MonoText>;
}

function IntervalValue({ value, onCommit }: { value: number | undefined; onCommit: (seconds: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value != null ? String(value) : '');

  useEffect(() => {
    if (!editing) setDraft(value != null ? String(value) : '');
  }, [value, editing]);

  if (editing) {
    return (
      <TextInput
        style={styles.valueInput}
        value={draft}
        onChangeText={setDraft}
        keyboardType="numeric"
        autoFocus
        onBlur={() => {
          setEditing(false);
          const n = Number(draft);
          if (Number.isFinite(n) && n > 0) onCommit(n);
        }}
      />
    );
  }

  return (
    <Touchable hitSlop={12} onPress={() => setEditing(true)}>
      <ValueText>{value != null ? `${value}s` : '—'}</ValueText>
    </Touchable>
  );
}

export function SettingsScreen() {
  const serverUrl = useSettingsStore((s) => s.serverUrl);
  const apiKey = useSettingsStore((s) => s.apiKey);
  const chaserName = useSettingsStore((s) => s.chaserName);
  const units = useSettingsStore((s) => s.units);
  const shareLocation = useSettingsStore((s) => s.shareLocation);
  const setServerUrl = useSettingsStore((s) => s.setServerUrl);
  const setApiKey = useSettingsStore((s) => s.setApiKey);
  const setChaserName = useSettingsStore((s) => s.setChaserName);
  const setUnits = useSettingsStore((s) => s.setUnits);
  const setShareLocation = useSettingsStore((s) => s.setShareLocation);
  const locationShareError = useLocationShareStore((s) => s.error);
  const status = useConnectionStore((s) => s.status);
  const connectedChasers = useConnectionStore((s) => s.connectedChasers);
  const lastError = useConnectionStore((s) => s.lastError);
  // The server refuses a missing/wrong key with a connect_error of "unauthorized"
  // and Socket.IO doesn't retry after that, so say why instead of a generic error.
  const isUnauthorized = status === 'error' && !!lastError && lastError.includes('unauthorized');
  const config = useConfigStore((s) => s.config);

  const [editingServerUrl, setEditingServerUrl] = useState(false);
  const [serverUrlDraft, setServerUrlDraft] = useState(serverUrl);
  const [editingApiKey, setEditingApiKey] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState(apiKey ?? '');
  const [editingChaserName, setEditingChaserName] = useState(false);
  const [chaserNameDraft, setChaserNameDraft] = useState(chaserName);

  return (
    <ScreenContainer>
      <ScreenHeader title="Settings" />
      <ScrollView contentContainerStyle={styles.content}>
        <SettingsSection title="APPEARANCE">
          <Row label="Theme">
            <ValueText accent>Dark</ValueText>
          </Row>
          <Row label="Units" last>
            <Dropdown value={units} options={UNIT_OPTIONS} onChange={setUnits} />
          </Row>
        </SettingsSection>

        <SettingsSection title="TRACKING">
          <Row label="Prediction interval">
            <IntervalValue
              value={config?.pred_update_rate as number | undefined}
              onCommit={(s) => emitClientSettingsUpdate({ pred_update_rate: s })}
            />
          </Row>
          <Row label="APRS poll interval" last>
            <IntervalValue
              value={config?.aprs_poll_interval as number | undefined}
              onCommit={(s) => emitClientSettingsUpdate({ aprs_poll_interval: s })}
            />
          </Row>
        </SettingsSection>

        <SettingsSection title="MY CHASE CAR">
          <Row label="Callsign / name">
            {editingChaserName ? (
              <TextInput
                style={styles.valueInput}
                value={chaserNameDraft}
                onChangeText={setChaserNameDraft}
                autoCapitalize="characters"
                autoCorrect={false}
                autoFocus
                onBlur={() => {
                  setEditingChaserName(false);
                  setChaserName(chaserNameDraft.trim());
                }}
              />
            ) : (
              <Touchable hitSlop={12} onPress={() => setEditingChaserName(true)}>
                <ValueText>{chaserName || 'Not set'}</ValueText>
              </Touchable>
            )}
          </Row>
          <Row label="Share my live location" last={!locationShareError}>
            <Switch
              value={shareLocation}
              onValueChange={setShareLocation}
              trackColor={{ true: colors.accent }}
              accessibilityLabel="Share my live location"
            />
          </Row>
          {locationShareError ? (
            <View style={styles.errorNoteRow}>
              <MonoText style={styles.errorNote}>{locationShareError}</MonoText>
            </View>
          ) : null}
        </SettingsSection>

        <SettingsSection title="SERVER ACCESS">
          <Row label="Server URL">
            {editingServerUrl ? (
              <TextInput
                style={styles.valueInput}
                value={serverUrlDraft}
                onChangeText={setServerUrlDraft}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                autoFocus
                onBlur={() => {
                  setEditingServerUrl(false);
                  setServerUrl(serverUrlDraft.trim().replace(/\/+$/, ''));
                }}
              />
            ) : (
              <Touchable hitSlop={12} onPress={() => setEditingServerUrl(true)}>
                <ValueText>{serverUrl || 'Not set'}</ValueText>
              </Touchable>
            )}
          </Row>
          <Row label="API key">
            {editingApiKey ? (
              <TextInput
                style={styles.valueInput}
                value={apiKeyDraft}
                onChangeText={setApiKeyDraft}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                autoFocus
                onBlur={() => {
                  setEditingApiKey(false);
                  setApiKey(apiKeyDraft.trim() || null);
                }}
              />
            ) : (
              <Touchable hitSlop={12} onPress={() => setEditingApiKey(true)}>
                <ValueText>{apiKey ? '••••••••' : 'Not set'}</ValueText>
              </Touchable>
            )}
          </Row>
          <Row label="Status" last>
            <ValueText>
              {isUnauthorized ? 'Invalid or missing API key' : STATUS_LABEL[status] ?? status}
              {status === 'connected' ? ` · ${connectedChasers}` : ''}
            </ValueText>
          </Row>
        </SettingsSection>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xxl,
  },
  section: {
    marginTop: 10,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    color: colors.textMuted,
    marginTop: 10,
    marginBottom: 4,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
    gap: spacing.md,
    paddingVertical: 8,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  rowLabel: {
    fontSize: 15,
    color: colors.text,
  },
  value: {
    fontSize: 13,
    color: colors.text,
    flexShrink: 1,
    textAlign: 'right',
  },
  valueAccent: {
    color: colors.accent,
    fontWeight: '700',
  },
  errorNoteRow: {
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  errorNote: {
    fontSize: 11,
    color: colors.error,
  },
  valueInput: {
    minWidth: 120,
    textAlign: 'right',
    fontFamily: fonts.monoMedium,
    fontSize: 12,
    color: colors.text,
    padding: 0,
  },
});
