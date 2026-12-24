import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  type GestureResponderHandlers,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { duration, easeIn, easeOut, useReduceMotion } from '../ui/motion';
import { colors, radii, spacing } from '../../theme/tokens';

const DISMISS_DISTANCE = 100;
const DISMISS_VELOCITY = 0.8; // px per ms

type SheetControls = {
  /** Closes the sheet, asking first if there is unsaved input. */
  requestClose: () => void;
  /** What the "unsaved input" prompt says would be lost; null when nothing would. */
  setUnsaved: (what: string | null) => void;
  /** Spread on whichever part of the sheet drags it. */
  dragHandlers: GestureResponderHandlers;
};

const SheetContext = createContext<SheetControls | null>(null);

export function useSheet(): SheetControls {
  const controls = useContext(SheetContext);
  if (!controls) throw new Error('useSheet must be used inside SimpleSheet');
  return controls;
}

type Props = {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
};

// Built on RN core Modal + Animated rather than @gorhom/bottom-sheet, whose
// Reanimated/worklets pairing never presented the sheet in this project.
export function SimpleSheet({ visible, onClose, children }: Props) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  // Unknown until the first layout, so the entrance travels exactly the sheet's height.
  const [sheetHeight, setSheetHeight] = useState<number | null>(null);
  // 0 = closed, 1 = open. `drag` is the finger's offset on top of that.
  const progress = useRef(new Animated.Value(0)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const unsaved = useRef<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const measured = sheetHeight !== null;

  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (!mounted) {
      drag.setValue(0);
      setSheetHeight(null);
    } else if (!visible) {
      Animated.timing(progress, { toValue: 0, duration: duration.exit, easing: easeIn, useNativeDriver: true }).start(
        ({ finished }) => {
          if (finished) setMounted(false);
        }
      );
    } else if (measured) {
      // `drag` is only off zero here when a sheet is reopened while still closing.
      const open = { duration: duration.enter, easing: easeOut, useNativeDriver: true };
      Animated.parallel([
        Animated.timing(progress, { toValue: 1, ...open }),
        Animated.timing(drag, { toValue: 0, ...open }),
      ]).start();
    }
  }, [mounted, visible, measured, progress, drag]);

  const controls = useMemo<SheetControls>(() => {
    const settle = () => Animated.spring(drag, { toValue: 0, bounciness: 0, useNativeDriver: true }).start();
    const requestClose = () => {
      if (!unsaved.current) return onCloseRef.current();
      settle();
      Alert.alert(`Discard ${unsaved.current}?`, undefined, [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: () => onCloseRef.current() },
      ]);
    };

    // Where the sheet was when the finger landed, so catching it mid-settle doesn't jump.
    let grabbedAt = 0;
    const pan = PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: () => {
        grabbedAt = 0;
        drag.stopAnimation((value) => {
          grabbedAt = value;
        });
      },
      onPanResponderMove: (_, g) => drag.setValue(Math.max(0, grabbedAt + g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.vy > DISMISS_VELOCITY || (grabbedAt + g.dy > DISMISS_DISTANCE && g.vy >= 0)) requestClose();
        else settle();
      },
      onPanResponderTerminate: settle,
    });

    return {
      requestClose,
      setUnsaved: (what) => {
        unsaved.current = what;
      },
      dragHandlers: pan.panHandlers,
    };
  }, [drag]);

  if (!mounted) return null;

  const travel = sheetHeight ?? windowHeight;
  const slide = progress.interpolate({ inputRange: [0, 1], outputRange: [reduceMotion ? 0 : travel, 0] });
  const dim = drag.interpolate({ inputRange: [0, travel], outputRange: [1, 0], extrapolate: 'clamp' });

  return (
    <Modal visible transparent animationType="none" onRequestClose={controls.requestClose} statusBarTranslucent>
      <KeyboardAvoidingView
        style={[styles.root, { paddingTop: insets.top + spacing.xxl }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        // The sheet's home-indicator inset tucks behind the keyboard instead of adding a gap.
        keyboardVerticalOffset={-insets.bottom}
        // While the sheet slides away, a second tap on its action must not repeat it.
        pointerEvents={visible ? 'auto' : 'none'}
      >
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: Animated.multiply(progress, dim) }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={controls.requestClose}
            accessibilityRole="button"
            accessibilityLabel="Close sheet"
          />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          onAccessibilityEscape={controls.requestClose}
          onLayout={(e) => setSheetHeight(e.nativeEvent.layout.height)}
          style={[
            styles.sheet,
            { opacity: reduceMotion ? progress : 1, transform: [{ translateY: Animated.add(slide, drag) }] },
          ]}
        >
          <SheetContext.Provider value={controls}>{children}</SheetContext.Provider>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    flexShrink: 1,
    backgroundColor: colors.bgSheet,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
  },
});
