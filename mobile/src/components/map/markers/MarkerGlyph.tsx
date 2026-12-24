import { Image } from 'react-native';

type Props = {
  source: number;
  size: { width: number; height: number };
  onLoad: () => void;
};

/** One of the desktop map's billboard images. */
export function MarkerGlyph({ source, size, onLoad }: Props) {
  // Android fades images in by default, and `onLoad` fires before the fade.
  return <Image source={source} style={size} resizeMode="contain" fadeDuration={0} onLoad={onLoad} />;
}
