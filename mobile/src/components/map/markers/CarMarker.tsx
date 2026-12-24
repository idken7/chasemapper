import Svg, { Circle, G, Path } from 'react-native-svg';
import { colors } from '../../../theme/tokens';

type Props = {
  color?: string;
  headingDeg?: number | null;
};

const SIZE = 32;

// A puck with the same white keyline and ink casing as the balloon markers.
// It shows a direction arrow once a heading is known, and a car until then.
export function CarMarker({ color = colors.trackBlue, headingDeg }: Props) {
  const showHeading = typeof headingDeg === 'number' && Number.isFinite(headingDeg);

  return (
    <Svg width={SIZE} height={SIZE} viewBox="0 0 32 32">
      <Circle cx={16} cy={16} r={15} fill={colors.white} />
      <Circle cx={16} cy={16} r={13.6} fill={colors.bg} />
      <Circle cx={16} cy={16} r={11.8} fill={color} />
      {showHeading ? (
        <G transform={`rotate(${headingDeg} 16 16)`}>
          <Path d="M16 6.8L22.3 22.4L16 19.2L9.7 22.4Z" fill={colors.bg} stroke={colors.bg} strokeWidth={1.2} strokeLinejoin="round" />
        </G>
      ) : (
        <Path
          d="M10.8 14.6L12.2 11.2A1.8 1.8 0 0 1 13.9 10H18.1A1.8 1.8 0 0 1 19.8 11.2L21.2 14.6A1.6 1.6 0 0 1 22.4 16.2V20.2H20.8V21.6H18.8V20.2H13.2V21.6H11.2V20.2H9.6V16.2A1.6 1.6 0 0 1 10.8 14.6ZM12.7 14.5H19.3L18.3 11.9H13.7ZM12.2 16.4A1 1 0 1 0 12.2 18.4A1 1 0 1 0 12.2 16.4ZM19.8 16.4A1 1 0 1 0 19.8 18.4A1 1 0 1 0 19.8 16.4Z"
          fill={colors.bg}
          fillRule="evenodd"
        />
      )}
    </Svg>
  );
}
