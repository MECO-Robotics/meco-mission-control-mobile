import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo, Animated, Dimensions, I18nManager, StyleSheet, useAnimatedValue, View,
  type GestureResponderEvent,
} from "react-native";

const spring = { stiffness: 380, damping: 29, mass: 0.85, useNativeDriver: true };

// Keep the real tabs as the tap and accessibility targets. Only horizontal drags
// transfer the responder to the track, and only release changes the destination.
export function GlassTabTrack({ children, count, selected, tint, onSelect }: {
  children: ReactNode;
  count: number;
  selected: number;
  tint: string;
  onSelect: (index: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(true);
  const position = useAnimatedValue(selected);
  const scale = useAnimatedValue(1);
  const stretch = useAnimatedValue(1);
  const previous = useRef(selected);
  const track = useRef<View>(null);
  const start = useRef({ x: 0, y: 0, left: 0 });
  const cell = width / count;
  const translateX = useMemo(
    () => Animated.multiply(position, I18nManager.isRTL ? -cell : cell),
    [cell, position],
  );

  useEffect(() => {
    let pending = true;
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", reduced => {
      pending = false;
      setReduceMotion(reduced);
    });
    AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (pending) setReduceMotion(reduced);
    }).catch(() => { /* Keep motion disabled if the preference is unavailable. */ });
    return () => {
      pending = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      position.setValue(selected);
      scale.setValue(1);
      stretch.setValue(1);
    } else {
      Animated.spring(position, { ...spring, toValue: selected }).start();
      if (previous.current !== selected) {
        Animated.sequence([
          Animated.timing(stretch, { toValue: 1.12, duration: 85, useNativeDriver: true }),
          Animated.spring(stretch, { ...spring, toValue: 1 }),
        ]).start();
      }
    }
    previous.current = selected;
  }, [position, reduceMotion, scale, selected, stretch]);

  function indexAt(pageX: number) {
    const x = pageX - start.current.left;
    const index = (I18nManager.isRTL ? width - x : x) / cell - 0.5;
    return Math.max(0, Math.min(count - 1, index));
  }

  function follow({ nativeEvent }: GestureResponderEvent) {
    position.setValue(indexAt(nativeEvent.pageX));
  }

  function finish(index: number) {
    if (reduceMotion) {
      position.setValue(index);
    } else {
      Animated.spring(scale, { ...spring, toValue: 1 }).start();
      if (index === selected) Animated.spring(position, { ...spring, toValue: selected }).start();
    }
    if (index !== selected) onSelect(index);
  }

  return (
    <View ref={track} testID="glass-tab-track" style={styles.track}
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
      onStartShouldSetResponderCapture={event => {
        const { pageX, pageY } = event.nativeEvent;
        const left = track.current?.getBoundingClientRect?.().left ?? (Dimensions.get("window").width - width) / 2;
        start.current = { x: pageX, y: pageY, left };
        return false;
      }}
      onMoveShouldSetResponderCapture={({ nativeEvent }) => {
        const dx = Math.abs(nativeEvent.pageX - start.current.x);
        return cell > 0 && dx > 5 && dx > Math.abs(nativeEvent.pageY - start.current.y);
      }}
      onResponderGrant={event => {
        if (!reduceMotion) Animated.spring(scale, { ...spring, toValue: 1.1 }).start();
        follow(event);
      }}
      onResponderMove={follow}
      onResponderRelease={({ nativeEvent }) => {
        const canceled = Math.abs(nativeEvent.pageY - start.current.y) > 60;
        finish(canceled ? selected : Math.round(indexAt(nativeEvent.pageX)));
      }}
      onResponderTerminate={() => finish(selected)}>
      <Animated.View pointerEvents="none" style={[styles.lens, {
        width: cell, backgroundColor: tint,
        transform: [{ translateX }, { scale }, { scaleX: stretch }],
      }]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flex: 1, flexDirection: "row" },
  lens: { position: "absolute", start: 0, top: 0, bottom: 0, borderRadius: 30, borderCurve: "continuous" },
});
