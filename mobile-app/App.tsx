import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import Scene from './src/components/Scene';
import { useAutoUpdate } from './src/useAutoUpdate';
import { useStreetLight } from './src/useStreetLight';
import { DEFAULT_PREFIX, Palette, mono, useTheme } from './src/theme';

const STORE_KEY = 'streetlight.prefix.v1';

function validPrefix(p: string) {
  return p.length > 0 && p.length <= 100 && !/[#+\s]/.test(p) && !p.startsWith('/') && !p.endsWith('/');
}

function tap() {
  if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export default function App() {
  const c = useTheme();
  const [prefix, setPrefix] = useState<string | null>(null);
  useAutoUpdate();

  useEffect(() => {
    AsyncStorage.getItem(STORE_KEY)
      .then((v) => setPrefix(v && validPrefix(v) ? v : DEFAULT_PREFIX))
      .catch(() => setPrefix(DEFAULT_PREFIX));
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style={c.dark ? 'light' : 'dark'} />
      {prefix === null ? (
        <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={c.ink2} />
        </View>
      ) : (
        <Home
          prefix={prefix}
          onPrefix={(p) => {
            setPrefix(p);
            AsyncStorage.setItem(STORE_KEY, p).catch(() => {});
          }}
        />
      )}
    </SafeAreaProvider>
  );
}

const MODE_LABEL: Record<string, string> = { AUTO: 'Otomatis', MANUAL_ON: 'Manual ON', MANUAL_OFF: 'Manual OFF' };

function Home({ prefix, onPrefix }: { prefix: string; onPrefix: (p: string) => void }) {
  const c = useTheme();
  const st = useMemo(() => makeStyles(c), [c]);
  const insets = useSafeAreaInsets();
  const s = useStreetLight(prefix);
  const [settings, setSettings] = useState(false);
  const t = s.tele;

  // siang/malam dengan histeresis supaya gambar tidak berkedip di zona tengah
  const nightRef = useRef(false);
  if (t) {
    if (t.adc >= t.threshold_on) nightRef.current = true;
    else if (t.adc <= t.threshold_off) nightRef.current = false;
  }
  const night = nightRef.current;
  const live = s.deviceOnline && !!t;
  const lit = live && !!t?.lamp_output;
  const off = live && t?.mode === 'MANUAL_OFF';
  const broken = live && !!t?.fault_simulated;
  const disabled = !live || s.busy;

  const conn =
    s.conn !== 'connected'
      ? { color: c.bad, label: s.conn === 'connecting' ? 'menghubungkan' : 'broker terputus' }
      : live
        ? { color: c.ok, label: 'wokwi tersambung' }
        : { color: c.warn, label: 'menunggu wokwi' };

  const fbColor = s.feedback?.kind === 'ok' ? c.ok : s.feedback?.kind === 'error' ? c.bad : c.ink2;
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / 4095) * 100))}%` as const;

  const row = (label: string, value: string, color?: string) => (
    <View style={st.dlRow}>
      <Text style={st.dt}>{label}</Text>
      <Text style={[st.dd, color ? { color } : null]}>{value}</Text>
    </View>
  );

  return (
    <View style={[st.root, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={[st.scroll, { paddingBottom: insets.bottom + 32 }]} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={st.header}>
          <View style={{ flex: 1 }}>
            <Text style={st.h1}>Lampu Jalan Pintar</Text>
            <Text style={st.sub}>Panel kontrol simulasi ESP32 · Wokwi</Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 10 }}>
            <View style={st.conn}>
              <View style={[st.led, { backgroundColor: conn.color }]} />
              <Text style={st.connTxt}>{conn.label}</Text>
            </View>
            <Pressable
              onPress={() => Linking.openURL('https://t.me/lampu_jalan_siraj_bot').catch(() => {})}
              accessibilityRole="link"
              accessibilityLabel="Buka bot Telegram"
              style={st.tg}
            >
              <Svg width={16} height={16} viewBox="0 0 24 24">
                <Path d="M21.5 3.5 2.8 10.7c-.8.3-.8 1.4 0 1.6l4.7 1.5 1.8 5.6c.2.6 1 .8 1.4.3l2.6-2.5 4.8 3.5c.6.4 1.3.1 1.5-.6l3.1-15.1c.2-.8-.6-1.5-1.4-1.2zM8.5 13.5l9.4-5.8-7.3 6.9-.3 3.3z" fill="#fff" />
              </Svg>
              <Text style={st.tgTxt}>Buka bot Telegram</Text>
            </Pressable>
            <Pressable
              onPress={() => Linking.openURL('https://wokwi.com/projects/480656481276124161').catch(() => {})}
              accessibilityRole="link"
              accessibilityLabel="Buka simulasi Wokwi"
              style={[st.tg, { backgroundColor: c.sel }]}
            >
              <Svg width={16} height={16} viewBox="0 0 24 24">
                <Path d="M8 5v14l11-7z" fill={c.selInk} />
              </Svg>
              <Text style={[st.tgTxt, { color: c.selInk }]}>Buka simulasi Wokwi</Text>
            </Pressable>
          </View>
        </View>

        {/* Petunjuk bila belum ada data dari ESP32 */}
        {!live && (
          <View style={st.diag}>
            <Text style={st.diagH}>Belum ada data dari ESP32</Text>
            <Text style={st.diagState}>
              {s.conn !== 'connected'
                ? `Broker: ${s.conn === 'connecting' ? 'menyambung' : 'terputus'} (cek internet HP)${s.connErr ? '\nPenyebab: ' + s.connErr : ''}`
                : s.ageSec !== null
                  ? `Broker: tersambung · data terakhir ${s.ageSec} dtk lalu (kedaluwarsa)`
                  : 'Broker: tersambung · belum ada data dari ESP32'}
            </Text>
            <Text style={st.diagTxt}>1. Di Wokwi tekan Start (segitiga hijau).</Text>
            <Text style={st.diagTxt}>2. Serial Monitor harus menampilkan WiFi=OK dan MQTT=OK.</Text>
            <Text style={st.diagTxt}>3. Biarkan tab Wokwi terbuka di depan; di tab tersembunyi simulasi berhenti.</Text>
            <Text style={st.diagTxt}>4. Awalan topik (ikon gir) harus sama dengan TOPIC_PREFIX di sketch.</Text>
          </View>
        )}

        {/* Scene */}
        <View style={{ marginTop: 20 }}>
          <Scene night={night} lit={lit} fault={broken} border={c.line} panel={c.panel} />
          <View style={st.cap}>
            <View style={st.lampState}>
              <View style={[st.lampDot, lit && { backgroundColor: c.amber, borderColor: c.amber }, broken && { backgroundColor: c.bad, borderColor: c.bad }]} />
              <Text style={st.capTxt}>{!live ? 'Lampu —' : lit ? 'Lampu menyala' : broken ? 'Lampu mati (gangguan)' : off ? 'Lampu mati (manual)' : 'Lampu mati'}</Text>
            </View>
            <Text style={[st.capTxt, { color: c.ink2 }]}>{live ? (night ? 'Malam' : 'Siang') : '—'}</Text>
          </View>
        </View>

        {broken && (
          <View style={st.alert} accessibilityRole="alert">
            <Text style={st.alertH}>Gangguan terdeteksi!</Text>
            <Text style={st.alertTxt}>Lampu dipaksa mati. Tekan Perbaiki di bawah, atau tombol hijau di Wokwi.</Text>
            <Pressable
              disabled={s.busy}
              accessibilityRole="button"
              onPress={() => { tap(); s.repair(); }}
              style={[st.fixBtn, s.busy && { opacity: 0.5 }]}
            >
              <Text style={st.fixTxt}>Perbaiki lampu</Text>
            </Pressable>
            {!!s.feedback && <Text style={[st.status, { color: fbColor, marginTop: 8 }]}>{s.feedback.text}</Text>}
          </View>
        )}

        {/* Kondisi cahaya */}
        <Text style={st.h2}>Kondisi cahaya</Text>
        <View style={st.seg}>
          <SegBtn st={st} c={c} label="Siang" icon="sun" on={live && t?.sim === 'SIANG'} disabled={disabled} first onPress={() => { tap(); s.setLight('SIANG'); }} />
          <SegBtn st={st} c={c} label="Malam" icon="moon" on={live && t?.sim === 'MALAM'} disabled={disabled} onPress={() => { tap(); s.setLight('MALAM'); }} />
          <SegBtn st={st} c={c} label="Sensor Wokwi" icon="chip" on={live && t?.sim === 'SENSOR'} disabled={disabled} onPress={() => { tap(); s.setLight('SENSOR'); }} />
        </View>
        <Text style={st.hint}>Siang atau Malam menimpa pembacaan LDR. “Sensor Wokwi” memakai slider Lux di Wokwi.</Text>

        <View style={st.sep} />

        {/* Penimpaan manual */}
        <Text style={st.h2}>Penimpaan manual</Text>
        <View style={st.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={st.b}>Matikan lampu</Text>
            <Text style={[st.hint, { marginTop: 2 }]}>Lampu mati walau malam. Matikan sakelar untuk kembali otomatis.</Text>
          </View>
          <Pressable
            disabled={disabled}
            accessibilityRole="switch"
            accessibilityState={{ checked: off, disabled }}
            accessibilityLabel="Matikan lampu manual"
            onPress={() => { tap(); s.setManualOff(!off); }}
            style={[st.track, off && { backgroundColor: c.bad, borderColor: c.bad }, disabled && { opacity: 0.4 }]}
          >
            <View style={[st.thumb, off && { backgroundColor: '#fff', transform: [{ translateX: 20 }] }]} />
          </Pressable>
        </View>
        <View style={st.statusBox}>
          {s.busy && <ActivityIndicator size="small" color={c.ink2} style={{ marginRight: 8 }} />}
          <Text style={[st.status, { color: fbColor }]}>{s.feedback?.text ?? ''}</Text>
        </View>

        <View style={st.sep} />

        {/* Data */}
        <Text style={st.h2}>Data dari ESP32</Text>
        {row('Nilai sensor (ADC)', live && t ? String(t.adc) : '—')}
        <View style={st.bar}>
          <View style={[st.fill, { width: live && t ? pct(t.adc) : '0%' }]} />
          <View style={[st.tick, { left: pct(t?.threshold_off ?? 1800) }]} />
          <View style={[st.tick, { left: pct(t?.threshold_on ?? 2500) }]} />
        </View>
        <View style={st.scale}>
          <Text style={st.scaleTxt}>0 terang</Text>
          <Text style={st.scaleTxt}>ambang OFF / ON</Text>
          <Text style={st.scaleTxt}>4095 gelap</Text>
        </View>
        {row('Mode', live && t ? MODE_LABEL[t.mode] ?? t.mode : '—')}
        {row('Perintah lampu', live && t ? (t.lamp_command ? 'ON' : 'OFF') : '—', live && t?.lamp_command ? c.amber : undefined)}
        {row('Output LED', live && t ? (t.lamp_output ? 'ON' : 'OFF') : '—', lit ? c.amber : undefined)}
        {row('Gangguan', live && t ? (broken ? 'AKTIF' : 'tidak') : '—', broken ? c.bad : undefined)}
        {row('Alarm', live && t ? (t.alarm ? 'ALARM' : 'normal') : '—', live && t?.alarm ? c.bad : undefined)}
        {row('Ambang', t ? `ON ≥ ${t.threshold_on} · OFF ≤ ${t.threshold_off}` : '—')}
        {row('Data terakhir', s.ageSec === null ? '—' : `${s.ageSec} dtk lalu`, live ? undefined : c.warn)}

        <View style={st.sep} />

        {/* Peristiwa */}
        <View style={st.logHead}>
          <Text style={[st.h2, { marginBottom: 0 }]}>Peristiwa</Text>
          {s.log.length > 0 && (
            <Pressable onPress={s.clearLog} hitSlop={8}>
              <Text style={st.link}>Bersihkan</Text>
            </Pressable>
          )}
        </View>
        <View style={{ marginTop: 10, minHeight: 40 }}>
          {s.log.length === 0 ? (
            <Text style={st.logEmpty}>Belum ada peristiwa.</Text>
          ) : (
            s.log.slice(0, 6).map((e) => (
              <View key={e.id} style={st.logRow}>
                <Text style={st.logTime}>{e.time}</Text>
                <Text style={st.logTxt}>
                  {e.type}
                  {e.detail ? ` — ${e.detail}` : ''}
                </Text>
              </View>
            ))
          )}
        </View>

        <View style={st.footer}>
          <Text style={st.footTxt}>Broker publik HiveMQ (wss, port 8884) · hanya untuk demo</Text>
          <Text style={[st.footTxt, { fontFamily: mono }]}>{prefix}</Text>
          <Pressable onPress={() => setSettings(true)} hitSlop={8} style={{ marginTop: 6, alignSelf: 'flex-start' }}>
            <Text style={st.link}>Ubah awalan topik</Text>
          </Pressable>
        </View>
      </ScrollView>

      <SettingsModal visible={settings} prefix={prefix} onClose={() => setSettings(false)} onSave={onPrefix} c={c} st={st} />
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;

function Icon({ name, color }: { name: 'sun' | 'moon' | 'chip'; color: string }) {
  const p = { stroke: color, strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      {name === 'sun' && (
        <>
          <Circle cx={12} cy={12} r={4} {...p} />
          <Path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" {...p} />
        </>
      )}
      {name === 'moon' && <Path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" {...p} />}
      {name === 'chip' && (
        <>
          <Rect x={4} y={7} width={16} height={10} rx={2} {...p} />
          <Path d="M8 7V4M16 7V4M8 20v-3M16 20v-3" {...p} />
        </>
      )}
    </Svg>
  );
}

function SegBtn(p: { st: Styles; c: Palette; label: string; icon: 'sun' | 'moon' | 'chip'; on: boolean; disabled: boolean; first?: boolean; onPress: () => void }) {
  const fg = p.on ? p.c.selInk : p.c.ink;
  return (
    <Pressable
      disabled={p.disabled}
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: p.on, disabled: p.disabled }}
      style={[p.st.segBtn, !p.first && { borderLeftWidth: 1, borderLeftColor: p.c.ink }, p.on && { backgroundColor: p.c.sel }, p.disabled && { opacity: 0.4 }]}
    >
      <Icon name={p.icon} color={fg} />
      <Text style={[p.st.segTxt, { color: fg }]}>{p.label}</Text>
    </Pressable>
  );
}

function SettingsModal(p: { visible: boolean; prefix: string; onClose: () => void; onSave: (v: string) => void; c: Palette; st: Styles }) {
  const [v, setV] = useState(p.prefix);
  useEffect(() => {
    if (p.visible) setV(p.prefix);
  }, [p.visible, p.prefix]);
  const ok = validPrefix(v.trim());
  const { st, c } = p;
  return (
    <Modal visible={p.visible} transparent animationType="slide" onRequestClose={p.onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.modalWrap}>
        <Pressable style={StyleSheet.absoluteFill} onPress={p.onClose} />
        <View style={st.sheet}>
          <Text style={st.h2}>Awalan topik MQTT</Text>
          <TextInput
            value={v}
            onChangeText={setV}
            autoCapitalize="none"
            autoCorrect={false}
            style={[st.input, !ok && { borderColor: c.bad }]}
            placeholderTextColor={c.ink2}
          />
          <Text style={st.hint}>Harus sama dengan TOPIC_PREFIX di sketch ESP32 (tanpa spasi, # atau +, dan tanpa / di awal atau akhir).</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
            <Pressable style={[st.sBtn, { borderColor: c.ink }]} onPress={() => setV(DEFAULT_PREFIX)}>
              <Text style={[st.sBtnTxt, { color: c.ink }]}>Reset</Text>
            </Pressable>
            <Pressable
              disabled={!ok}
              style={[st.sBtn, { backgroundColor: c.sel, borderColor: c.sel, opacity: ok ? 1 : 0.4 }]}
              onPress={() => {
                p.onSave(v.trim());
                p.onClose();
              }}
            >
              <Text style={[st.sBtnTxt, { color: c.selInk }]}>Simpan</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function makeStyles(c: Palette) {
  const hair = StyleSheet.hairlineWidth * 2;
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg },
    scroll: { paddingHorizontal: 20, maxWidth: 640, width: '100%', alignSelf: 'center' },
    header: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, paddingTop: 22, paddingBottom: 16, borderBottomWidth: hair, borderBottomColor: c.line },
    h1: { color: c.ink, fontSize: 20, fontWeight: '600', letterSpacing: -0.2 },
    sub: { color: c.ink2, fontSize: 13, marginTop: 2 },
    diag: { marginTop: 16, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: c.warn, backgroundColor: c.panel, padding: 12 },
    diagH: { color: c.warn, fontSize: 11, fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 6 },
    diagState: { color: c.ink, fontFamily: mono, fontSize: 12, fontWeight: '500', marginBottom: 6 },
    diagTxt: { color: c.ink2, fontSize: 13, lineHeight: 19 },
    alert: { marginTop: 12, borderWidth: hair, borderColor: c.bad, backgroundColor: c.panel, padding: 12 },
    alertH: { color: c.bad, fontSize: 14, fontWeight: '600', marginBottom: 2 },
    alertTxt: { color: c.ink, fontSize: 13, lineHeight: 19 },
    fixBtn: { marginTop: 10, paddingVertical: 12, alignItems: 'center', borderRadius: 3, backgroundColor: c.ok },
    fixTxt: { color: '#fff', fontSize: 14, fontWeight: '600' },
    tg: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: '#229ed9', borderRadius: 3 },
    tgTxt: { color: '#fff', fontSize: 13, fontWeight: '600' },
    conn: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingBottom: 2 },
    connTxt: { color: c.ink, fontFamily: mono, fontSize: 12, fontWeight: '500' },
    led: { width: 8, height: 8, borderRadius: 4 },
    cap: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, borderWidth: hair, borderTopWidth: 0, borderColor: c.line, backgroundColor: c.panel },
    lampState: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    lampDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: c.ink2 },
    capTxt: { color: c.ink, fontFamily: mono, fontSize: 13, fontWeight: '500' },
    h2: { color: c.ink2, fontSize: 11, fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase', marginTop: 24, marginBottom: 10 },
    seg: { flexDirection: 'row', borderWidth: 1, borderColor: c.ink, borderRadius: 3, overflow: 'hidden' },
    segBtn: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: 11 },
    segTxt: { fontSize: 14, fontWeight: '500' },
    hint: { color: c.ink2, fontSize: 12.5, lineHeight: 18, marginTop: 8 },
    sep: { height: hair, backgroundColor: c.line, marginTop: 22 },
    b: { color: c.ink, fontSize: 15, fontWeight: '500' },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    track: { width: 46, height: 26, borderRadius: 13, borderWidth: 1, borderColor: c.ink, justifyContent: 'center' },
    thumb: { width: 18, height: 18, borderRadius: 9, backgroundColor: c.ink, marginLeft: 3 },
    statusBox: { minHeight: 24, flexDirection: 'row', alignItems: 'center', marginTop: 12 },
    status: { fontFamily: mono, fontSize: 12.5, flex: 1 },
    dlRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 16, paddingVertical: 8, borderBottomWidth: hair, borderBottomColor: c.line2 },
    dt: { color: c.ink2, fontSize: 13.5 },
    dd: { color: c.ink, fontFamily: mono, fontSize: 13, fontWeight: '500', flexShrink: 1, textAlign: 'right' },
    bar: { height: 10, backgroundColor: c.line2, marginTop: 14 },
    fill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: c.ink },
    tick: { position: 'absolute', top: -4, bottom: -4, width: 1.5, backgroundColor: c.amber },
    scale: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, marginBottom: 6 },
    scaleTxt: { color: c.ink2, fontFamily: mono, fontSize: 11 },
    logHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 24 },
    logEmpty: { color: c.ink2, fontSize: 13 },
    logRow: { flexDirection: 'row', gap: 10, paddingVertical: 3 },
    logTime: { color: c.ink2, fontFamily: mono, fontSize: 12, width: 62 },
    logTxt: { color: c.ink, fontFamily: mono, fontSize: 12, flex: 1, lineHeight: 18 },
    link: { color: c.ink2, fontSize: 13, textDecorationLine: 'underline' },
    footer: { marginTop: 28, gap: 2 },
    footTxt: { color: c.ink2, fontSize: 12, lineHeight: 17 },
    modalWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
    sheet: { backgroundColor: c.panel, padding: 20, paddingBottom: 32, borderTopWidth: hair, borderTopColor: c.line },
    input: { backgroundColor: c.bg, color: c.ink, borderWidth: 1, borderColor: c.line, borderRadius: 3, padding: 12, fontSize: 14, fontFamily: mono },
    sBtn: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 3, borderWidth: 1 },
    sBtnTxt: { fontSize: 14, fontWeight: '600' },
  });
}
