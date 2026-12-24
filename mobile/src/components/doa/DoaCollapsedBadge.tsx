import { Icon } from '../ui/Icon';
import { BodyText, MonoText } from '../ui/Text';
import { MapPill } from '../map/MapPill';
import { useBearingStore, getActiveBearings } from '../../store/bearingStore';
import { useBottomSheetStore } from '../../store/bottomSheetStore';
import { colors, fontSizes } from '../../theme/tokens';
import { useNow } from '../../utils/useNow';

// M10 — DOA panel collapsed pill, floating on the Track map. Always rendered (even
// with zero active sources) since it's the only entry point to the DOA sheet (M11),
// which already has its own "no bearings yet" empty state — hiding the pill would
// make that panel unreachable whenever no source has reported recently.
export function DoaCollapsedBadge() {
  const bySource = useBearingStore((s) => s.bySource);
  const openDoaBearing = useBottomSheetStore((s) => s.openDoaBearing);
  // Ticks so the count drops when a source goes quiet, not only when one reports.
  const count = getActiveBearings(bySource, useNow(5000) / 1000).length;

  return (
    <MapPill onPress={openDoaBearing} accessibilityLabel={`Direction of arrival, ${count} active`}>
      <Icon name="bearing" color={colors.text} />
      <BodyText style={{ fontSize: fontSizes.sm }}>DOA</BodyText>
      <MonoText style={{ fontSize: fontSizes.sm, color: colors.textMuted }}>{count}</MonoText>
    </MapPill>
  );
}
