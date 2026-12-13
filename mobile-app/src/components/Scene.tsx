import React, { memo, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import * as art from './sceneArt';

type Props = { night: boolean; lit: boolean; idle: boolean; border: string; panel: string };

const W = 480;
const H = 330;
const native = Platform.OS !== 'web';

const Layer = memo(({ xml }: { xml: string }) => <SvgXml xml={xml} width="100%" height="100%" />);

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}

// Nilai 0..1 yang bergerak halus mengikuti status
function useFade(on: boolean, duration: number) {
  const v = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    const a = Animated.timing(v, { toValue: on ? 1 : 0, duration, easing: Easing.bezier(0.4, 0, 0.2, 1), useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [on, duration, v]);
  return v;
}

// Nilai 0..1 yang berulang terus (awan, bintang, napas cahaya)
function useLoop(duration: number, pingPong: boolean, off: boolean) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (off) {
      v.setValue(0);
      return;
    }
    const to = (toValue: number) =>
      Animated.timing(v, { toValue, duration, easing: pingPong ? Easing.inOut(Easing.sin) : Easing.linear, useNativeDriver: native });
    const a = Animated.loop(pingPong ? Animated.sequence([to(1), to(0)]) : to(1));
    a.start();
    return () => a.stop();
  }, [duration, pingPong, off, v]);
  return v;
}

export default function Scene({ night, lit, idle, border, panel }: Props) {
  const [width, setWidth] = useState(0);
  const reduce = useReduceMotion();
  const n = useFade(night, 1800);
  const l = useFade(lit, 900);
  const drift = useLoop(110000, false, reduce);
  const twinkleA = useLoop(3600, true, reduce);
  const twinkleB = useLoop(5200, true, reduce);
  const breathe = useLoop(4500, true, reduce);
  const k = width / W; // satuan gambar -> piksel layar

  const full = StyleSheet.absoluteFill;
  const day = n.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });

  return (
    <View style={[styles.box, { borderColor: border, backgroundColor: panel }]}>
      <View
        style={styles.ratio}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="image"
        accessibilityLabel="Ilustrasi lampu jalan"
      >
        <View style={full}>
          <Layer xml={art.skyDay} />
        </View>
        <Animated.View style={[full, { opacity: n }]}>
          <Layer xml={art.skyNight} />
          <Animated.View style={[full, { opacity: twinkleA.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }) }]}>
            <Layer xml={art.starsA} />
          </Animated.View>
          <Animated.View style={[full, { opacity: twinkleB.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }) }]}>
            <Layer xml={art.starsB} />
          </Animated.View>
        </Animated.View>
        <Animated.View style={[full, { opacity: day, transform: [{ translateY: Animated.multiply(n, 120 * k) }] }]}>
          <Layer xml={art.sun} />
        </Animated.View>
        <Animated.View style={[full, { opacity: n, transform: [{ translateY: Animated.multiply(day, 90 * k) }] }]}>
          <Layer xml={art.moon} />
        </Animated.View>
        <Animated.View style={[full, { opacity: n.interpolate({ inputRange: [0, 1], outputRange: [1, 0.1] }) }]}>
          <Animated.View style={[styles.wide, { transform: [{ translateX: Animated.multiply(drift, -width) }] }]}>
            <Layer xml={art.clouds} />
          </Animated.View>
        </Animated.View>
        <View style={full}>
          <Layer xml={art.frontDay} />
        </View>
        <Animated.View style={[full, { opacity: n }]}>
          <Layer xml={art.frontNight} />
        </Animated.View>
        <Animated.View style={[full, { opacity: l }]}>
          <Animated.View style={[full, { opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 0.86] }) }]}>
            <Layer xml={art.beam} />
          </Animated.View>
          <Layer xml={art.glow} />
        </Animated.View>
        {idle && <View style={[full, { backgroundColor: panel, opacity: 0.55 }]} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: StyleSheet.hairlineWidth * 2 },
  ratio: { width: '100%', aspectRatio: W / H, overflow: 'hidden' },
  wide: { position: 'absolute', left: 0, top: 0, bottom: 0, width: '200%' },
});
