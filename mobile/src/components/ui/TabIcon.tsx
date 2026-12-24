import type { TabKey } from '../../navigation/types';
import { Icon, type IconName } from './Icon';

type Props = {
  tab: TabKey;
  color: string;
  size?: number;
};

const TAB_ICONS: Record<TabKey, IconName> = {
  TrackTab: 'track',
  RouteTab: 'route',
  AprsTab: 'aprs',
  LogTab: 'log',
  SettingsTab: 'settings',
};

export function TabIcon({ tab, color, size = 18 }: Props) {
  return <Icon name={TAB_ICONS[tab]} color={color} size={size} />;
}
