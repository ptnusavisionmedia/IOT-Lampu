import React, { memo, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import * as art from './sceneArt';

type Props = { night: boolean; lit: boolean; fault: boolean; idle: boolean; border: string; panel: string };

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

// Nilai 0..1 yang bergerak halus menuju status (kecepatan tetap, bisa dibalik di tengah jalan)
function useRamp(on: boolean, duration: number, delay?: () => number) {
  const v = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    const a = Animated.timing(v, { toValue: on ? 1 : 0, duration, easing: Easing.inOut(Easing.sin), delay: delay?.() ?? 0, useNativeDriver: native });
    a.start();
    return () => a.stop();
    // delay sengaja hanya dibaca saat status berubah
  }, [on, duration, v]);
  return v;
}

// tabel kunci dari sceneArt -> interpolasi
const INPUT = art.K.night.map((_, i, a) => i / (a.length - 1));
const curve = (v: Animated.Value, out: number[], k = 1) => v.interpolate({ inputRange: INPUT, outputRange: out.map((o) => o * k) });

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

export default function Scene({ night, lit, fault, idle, border, panel }: Props) {
  const [width, setWidth] = useState(0);
  const reduce = useReduceMotion();
  // saat senja, lampu baru menyala setelah langit cukup gelap
  const prevNight = useRef(night);
  const nightAt = useRef(0);
  useEffect(() => {
    if (prevNight.current === night) return;
    prevNight.current = night;
    nightAt.current = night ? Date.now() : 0;
  }, [night]);
  const p = useRamp(night, reduce ? 0 : art.SKY_MS);
  const q = useRamp(lit, reduce ? 0 : lit ? art.LAMP_MS : 900, () =>
    lit && night && !reduce ? Math.max(0, nightAt.current + art.SKY_MS * 0.5 - Date.now()) : 0
  );
  // gangguan: lampu berkedip sebentar lalu mati, sama seperti di Wokwi
  const glitch = useRef(new Animated.Value(0)).current;
  const wasLit = useRef(lit);
  useEffect(() => {
    if (fault && wasLit.current && !reduce) {
      q.setValue(0);
      const blink = (toValue: number) => Animated.timing(glitch, { toValue, duration: 0, delay: 90, useNativeDriver: native });
      glitch.setValue(0.06);
      const a = Animated.sequence([0.95, 0.06, 0.95, 0.06, 0.95, 0.06, 0.95, 0.06, 0.95, 0].map(blink));
      a.start();
      wasLit.current = lit;
      return () => {
        a.stop();
        glitch.setValue(0);
      };
    }
    wasLit.current = lit;
  }, [fault, reduce]);
  useEffect(() => {
    if (!fault) wasLit.current = lit;
  }, [lit, fault]);
  const drift = useLoop(36000, false, reduce);
  const driftFar = useLoop(70000, false, reduce);
  const twinkleA = useLoop(3600, true, reduce);
  const twinkleB = useLoop(5200, true, reduce);
  const breathe = useLoop(4500, true, reduce);
  const float = useLoop(9000, true, reduce);
  const k = width / W; // satuan gambar -> piksel layar

  const full = StyleSheet.absoluteFill;
  const warm = q.interpolate({ inputRange: art.WARM[0], outputRange: art.WARM[1] });
  const move = (x: number[], y: number[]) => [{ translateX: curve(p, x, k) }, { translateY: curve(p, y, k) }];
  const slide = [{ translateX: Animated.multiply(drift, -width) }];
  const slideFar = [{ translateX: Animated.multiply(driftFar, -width) }];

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
        <Animated.View style={[full, { opacity: curve(p, art.K.night) }]}>
          <Layer xml={art.skyNight} />
        </Animated.View>
        <Animated.View style={[full, { opacity: curve(p, art.K.dusk) }]}>
          <Layer xml={art.skyDusk} />
        </Animated.View>
        <Animated.View style={[full, { opacity: curve(p, art.K.stars) }]}>
          <Animated.View style={[full, { opacity: twinkleA.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }) }]}>
            <Layer xml={art.starsA} />
          </Animated.View>
          <Animated.View style={[full, { opacity: twinkleB.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }) }]}>
            <Layer xml={art.starsB} />
          </Animated.View>
        </Animated.View>
        <Animated.View style={[full, { opacity: curve(p, art.K.sunO), transform: move(art.K.sunX, art.K.sunY) }]}>
          <Layer xml={art.sun} />
          <Animated.View style={[full, { opacity: curve(p, art.K.sunsetO) }]}>
            <Layer xml={art.sunSet} />
          </Animated.View>
        </Animated.View>
        <Animated.View style={[full, { opacity: curve(p, art.K.moonO), transform: move(art.K.moonX, art.K.moonY) }]}>
          <Layer xml={art.moon} />
        </Animated.View>
        <Animated.View style={[full, { opacity: curve(p, art.K.clouds) }]}>
          <Animated.View style={[styles.wide, { transform: slideFar }]}>
            <Layer xml={art.cloudsFar} />
          </Animated.View>
          <Animated.View style={[styles.wide, { transform: slide }]}>
            <Layer xml={art.clouds} />
          </Animated.View>
        </Animated.View>
        <Animated.View style={[full, { opacity: curve(p, art.K.dusk) }]}>
          <Animated.View style={[styles.wide, { transform: slideFar }]}>
            <Layer xml={art.cloudsFarDusk} />
          </Animated.View>
          <Animated.View style={[styles.wide, { transform: slide }]}>
            <Layer xml={art.cloudsDusk} />
          </Animated.View>
        </Animated.View>
        <View style={full}>
          <Layer xml={art.frontDay} />
        </View>
        <Animated.View style={[full, { opacity: curve(p, art.K.front) }]}>
          <Layer xml={art.frontNight} />
        </Animated.View>
        <Animated.View style={[full, { opacity: curve(p, art.K.duskFront) }]}>
          <Layer xml={art.frontDusk} />
        </Animated.View>
        <Animated.View style={[full, { opacity: curve(p, art.K.winA) }]}>
          <Layer xml={art.winA} />
        </Animated.View>
        <Animated.View style={[full, { opacity: curve(p, art.K.winB) }]}>
          <Layer xml={art.winB} />
        </Animated.View>
        <Animated.View style={[full, { opacity: Animated.add(warm, glitch) }]}>
          <Animated.View style={[full, { opacity: curve(p, art.K.beamDay) }]}>
            <Animated.View style={[full, { opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 0.92] }) }]}>
              <Layer xml={art.beam} />
            </Animated.View>
            <Animated.View style={[full, { transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [-5 * k, 7 * k] }) }] }]}>
              <Layer xml={art.dust} />
            </Animated.View>
          </Animated.View>
          <Animated.View style={[full, { opacity: curve(p, art.K.night).interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }]}>
            <Layer xml={art.glow} />
          </Animated.View>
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
