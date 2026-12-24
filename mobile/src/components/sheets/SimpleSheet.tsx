import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Dimensions,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { duration, easeIn, easeOut, useReduceMotion } from '../ui/motion';
import { colors, radii } from '../../theme/tokens';

const SCREEN_HEIGHT = Dimensions.get('window').height;
const DISMISS_DISTANCE = 100;
const DISMISS_VELOCITY = 0.8;

type Props = {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
};

// A self-contained bottom sheet built on RN core Modal + Animated — no Reanimated/
// gesture-handler worklets involved. @gorhom/bottom-sheet (backed by
// react-native-reanimated + react-native-worklets) was calling `present()`
// successfully but its internal animated index never advanced (onChange never
// fired), so the sheet never became visible — a real incompatibility between this
// project's Reanimated 4.5.1/worklets 0.10.1 pair and gorhom v5.2.14, not an app
// bug. This sidesteps that dependency entirely rather than chasing it further.
export function SimpleSheet({ visible, onClose, children }: Props) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  // 0 = closed, 1 = open. `drag` is the finger's offset on top of that.
  const progress = useRef(new Animated.Value(0)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      drag.setValue(0);
      Animated.timing(progress, { toValue: 1, duration: duration.enter, easing: easeOut, useNativeDriver: true }).start();
    } else {
      Animated.timing(progress, { toValue: 0, duration: duration.exit, easing: easeIn, useNativeDriver: true }).start(
        ({ finished }) => {
          if (finished) setMounted(false);
        }
      );
    }
  }, [visible, progress, drag]);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > DISMISS_DISTANCE || g.vy > DISMISS_VELOCITY) onCloseRef.current();
        else Animated.spring(drag, { toValue: 0, bounciness: 0, useNativeDriver: true }).start();
      },
    })
  ).current;

  if (!mounted) return null;

  const slide = progress.interpolate({ inputRange: [0, 1], outputRange: [reduceMotion ? 0 : SCREEN_HEIGHT, 0] });

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: progress }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close sheet" />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheet,
            { opacity: reduceMotion ? progress : 1, transform: [{ translateY: Animated.add(slide, drag) }] },
          ]}
        >
          <View style={styles.grabArea} {...pan.panHandlers}>
            <View style={styles.handle} />
          </View>
          <ScrollView
            contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  sheet: {
    maxHeight: '88%',
    backgroundColor: colors.bgSheet,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.borderAccent,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  grabArea: {
    paddingTop: 10,
    paddingBottom: 6,
    alignItems: 'center',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: radii.sm,
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
});
