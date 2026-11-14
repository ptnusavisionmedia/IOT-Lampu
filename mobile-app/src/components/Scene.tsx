import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Polygon, Rect, Stop } from 'react-native-svg';

type Props = { night: boolean; lit: boolean; idle: boolean; border: string; panel: string };

const W = 480;
const H = 330;
const VB = `0 0 ${W} ${H}`;

// Tiang + lengan + kepala lampu (warna bohlam diberikan dari luar)
function Pole({ bulb }: { bulb: string }) {
  return (
    <G>
      <G fill="#2a2d33">
        <Rect x={232} y={94} width={9} height={198} />
        <Rect x={222} y={284} width={29} height={10} />
        <Rect x={232} y={92} width={80} height={7} />
        <Rect x={284} y={92} width={48} height={12} rx={2} />
      </G>
      <Rect x={291} y={104} width={34} height={6} rx={2} fill={bulb} />
    </G>
  );
}

const Day = () => (
  <Svg width="100%" height="100%" viewBox={VB} preserveAspectRatio="xMidYMid slice">
    <Rect width={W} height={H} fill="#d4e4ec" />
    <Circle cx={390} cy={72} r={26} fill="#f2b84b" />
    <Path d="M60 96h74M96 80h58M300 58h60" stroke="#fff" strokeWidth={9} strokeLinecap="round" />
    <Rect y={258} width={W} height={72} fill="#8d9a8a" />
    <Rect y={292} width={W} height={38} fill="#6f7770" />
    <Path d="M20 311h50M110 311h50M200 311h50M290 311h50M380 311h50" stroke="#e8e5da" strokeWidth={3} opacity={0.55} />
    <Pole bulb="#7b7a75" />
  </Svg>
);

const Night = () => (
  <Svg width="100%" height="100%" viewBox={VB} preserveAspectRatio="xMidYMid slice">
    <Rect width={W} height={H} fill="#0f1726" />
    <G fill="#e8ecf4">
      <Circle cx={60} cy={50} r={1.6} />
      <Circle cx={130} cy={110} r={1.4} />
      <Circle cx={210} cy={40} r={1.6} />
      <Circle cx={300} cy={86} r={1.4} />
      <Circle cx={440} cy={130} r={1.5} />
      <Circle cx={90} cy={170} r={1.3} />
      <Circle cx={350} cy={30} r={1.5} />
    </G>
    <Path d="M398 48a28 28 0 1 0 14 52a22 22 0 1 1-14-52z" fill="#e9e6da" />
    <Rect y={258} width={W} height={72} fill="#0b1019" />
    <Rect y={292} width={W} height={38} fill="#10161f" />
    <Path d="M20 311h50M110 311h50M200 311h50M290 311h50M380 311h50" stroke="#e8e5da" strokeWidth={3} opacity={0.4} />
    <Pole bulb="#7b7a75" />
  </Svg>
);

const Beam = () => (
  <Svg width="100%" height="100%" viewBox={VB} preserveAspectRatio="xMidYMid slice">
    <Defs>
      <LinearGradient id="beamg" x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor="#ffd45c" stopOpacity={0.55} />
        <Stop offset="1" stopColor="#ffd45c" stopOpacity={0} />
      </LinearGradient>
    </Defs>
    <Polygon points="292,112 324,112 396,290 220,290" fill="url(#beamg)" />
    <Ellipse cx={308} cy={291} rx={96} ry={8} fill="#ffd45c" opacity={0.28} />
    <Rect x={291} y={104} width={34} height={6} rx={2} fill="#ffd45c" />
  </Svg>
);

export default function Scene({ night, lit, idle, border, panel }: Props) {
  const n = useRef(new Animated.Value(night ? 1 : 0)).current;
  const l = useRef(new Animated.Value(lit ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(n, { toValue: night ? 1 : 0, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start();
  }, [night, n]);
  useEffect(() => {
    Animated.timing(l, { toValue: lit ? 1 : 0, duration: 350, useNativeDriver: true }).start();
  }, [lit, l]);

  return (
    <View style={[styles.box, { borderColor: border, backgroundColor: panel }]}>
      <View style={styles.ratio}>
        <View style={StyleSheet.absoluteFill}>
          <Day />
        </View>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: n }]}>
          <Night />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: l }]}>
          <Beam />
        </Animated.View>
        {idle && <View style={[StyleSheet.absoluteFill, { backgroundColor: panel, opacity: 0.55 }]} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: StyleSheet.hairlineWidth * 2 },
  ratio: { width: '100%', aspectRatio: W / H, overflow: 'hidden' },
});
