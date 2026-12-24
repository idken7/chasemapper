import type { RouteStep } from '../../api/types';
import { Icon, type IconName } from '../ui/Icon';

type Props = {
  step: Pick<RouteStep, 'type' | 'modifier'>;
  size?: number;
  color: string;
};

function turnIconName(step: Props['step']): IconName {
  if (step.type === 'arrive') return 'flag';
  if (step.modifier?.includes('left')) return 'turnLeft';
  if (step.modifier?.includes('right')) return 'turnRight';
  return 'straight';
}

export function RouteTurnIcon({ step, size = 15, color }: Props) {
  return <Icon name={turnIconName(step)} color={color} size={size} strokeWidth={2} />;
}
