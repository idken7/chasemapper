import Svg, { Path } from 'react-native-svg';
import { ICON_PATHS } from './iconPaths';

export type IconName = keyof typeof ICON_PATHS;

type Props = {
  name: IconName;
  color: string;
  size?: number;
  strokeWidth?: number;
};

// Same glyphs as the web app's static/img/icons.svg. Both are drawn in
// tools/build_icons.py on a 24px grid.
export function Icon({ name, color, size = 16, strokeWidth = 1.8 }: Props) {
  const glyph: { s?: string; f?: string } = ICON_PATHS[name];

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {glyph.s && <Path d={glyph.s} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />}
      {glyph.f && <Path d={glyph.f} fill={color} fillRule="evenodd" />}
    </Svg>
  );
}
