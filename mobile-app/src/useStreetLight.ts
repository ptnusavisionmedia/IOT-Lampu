import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { ConnState, StreetLightMqtt } from './mqttClient';

export type Telemetry = {
  seq: number;
  uptime_ms: number;
  adc: number;
  mode: 'AUTO' | 'MANUAL_ON' | 'MANUAL_OFF';
  lamp_command: boolean;
  lamp_output: boolean;
  fault_simulated: boolean;
  alarm: boolean;
  threshold_on: number;
  threshold_off: number;
  sim?: 'SIANG' | 'MALAM' | 'SENSOR';
};

export type LogItem = { id: number; time: string; type: string; detail: string };
export type Feedback = { kind: 'info' | 'ok' | 'error'; text: string } | null;

const STALE_MS = 6000; // data lebih tua dari ini dianggap ESP32 tidak aktif
const ACK_MS = 6000; // batas menunggu konfirmasi dari ESP32

function isTelemetry(x: unknown): x is Telemetry {
  const t = x as Telemetry;
  return (
    !!t &&
    typeof t.adc === 'number' &&
    typeof t.mode === 'string' &&
    typeof t.lamp_output === 'boolean' &&
    typeof t.threshold_on === 'number' &&
    typeof t.threshold_off === 'number'
  );
}

const hhmmss = () => new Date().toTimeString().slice(0, 8);

export function useStreetLight(prefix: string) {
  const [conn, setConn] = useState<ConnState>('connecting');
  const [connErr, setConnErr] = useState('');
  const [tele, setTele] = useState<Telemetry | null>(null);
  const [lastRx, setLastRx] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [log, setLog] = useState<LogItem[]>([]);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);

  const mqttRef = useRef<StreetLightMqtt | null>(null);
  const teleRef = useRef<Telemetry | null>(null);
  const logId = useRef(0);
  const waiter = useRef<{ check: (t: Telemetry) => boolean; timer: ReturnType<typeof setTimeout> } | null>(null);
  const fbTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const say = useCallback((fb: Feedback, ms = 3500) => {
    setFeedback(fb);
    if (fbTimer.current) clearTimeout(fbTimer.current);
    if (fb && fb.kind !== 'info') fbTimer.current = setTimeout(() => setFeedback(null), ms);
  }, []);

  const addLog = useCallback((type: string, detail: string) => {
    setLog((l) => [{ id: ++logId.current, time: hhmmss(), type, detail }, ...l].slice(0, 30));
  }, []);

  // sambungan MQTT (dibuat ulang bila prefix topik diganti)
  useEffect(() => {
    setTele(null);
    teleRef.current = null;
    setLastRx(0);
    setConnErr('');
    const m = new StreetLightMqtt(prefix, {
      onState: (s, detail) => {
        setConn(s);
        if (s === 'connected') setConnErr('');
        else if (detail) setConnErr(detail); // alasan terakhir tetap tampil selama masih mencoba
      },
      onMessage: (sub, payload, retained) => {
        if (sub === '/telemetry' && isTelemetry(payload)) {
          teleRef.current = payload;
          setTele(payload);
          setLastRx(Date.now());
          const w = waiter.current;
          if (w && w.check(payload)) {
            clearTimeout(w.timer);
            waiter.current = null;
            setBusy(false);
            say({ kind: 'ok', text: 'Perintah dikonfirmasi ESP32' });
          }
        } else if (sub === '/event' && !retained) {
          const p = payload as { type?: string; detail?: string };
          if (p && typeof p.type === 'string') addLog(p.type, String(p.detail ?? ''));
        }
      },
    });
    mqttRef.current = m;
    m.start();
    return () => {
      m.stop();
      mqttRef.current = null;
      if (waiter.current) clearTimeout(waiter.current.timer);
      waiter.current = null;
      setBusy(false);
    };
  }, [prefix, addLog, say]);

  // detak 1 detik untuk menghitung "usia data"
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const deviceOnline = conn === 'connected' && lastRx > 0 && now - lastRx < STALE_MS;
  const ageSec = lastRx ? Math.max(0, Math.round((now - lastRx) / 1000)) : null;

  // salinan lastRx untuk dipakai di dalam callback tanpa membuatnya berubah-ubah
  const lastRxRef = useRef(0);
  useEffect(() => {
    lastRxRef.current = lastRx;
  }, [lastRx]);

  // Soket bisa mati diam-diam saat HP terkunci atau jaringan berganti. Saat aplikasi kembali ke layar
  // depan dan sambungan putus atau datanya basi, sambung ulang segera tanpa menunggu pemeriksaan keepalive.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') return;
      const m = mqttRef.current;
      if (m && (!m.isConnected() || Date.now() - lastRxRef.current > STALE_MS)) m.reconnectNow();
    });
    return () => sub.remove();
  }, []);

  /** Kirim satu atau beberapa pesan lalu tunggu telemetry yang membuktikan perintah diterapkan. */
  const command = useCallback(
    (sends: Array<[string, unknown]>, check: (t: Telemetry) => boolean, label: string, failText?: string) => {
      const m = mqttRef.current;
      if (!m || !m.isConnected()) {
        say({ kind: 'error', text: 'Belum tersambung ke broker' });
        return;
      }
      if (!teleRef.current || Date.now() - lastRxRef.current > STALE_MS) {
        say({ kind: 'error', text: 'ESP32/Wokwi belum aktif. Jalankan simulasi di Wokwi.' });
        return;
      }
      if (waiter.current) clearTimeout(waiter.current.timer);
      for (const [sub, body] of sends) {
        if (!m.publish(sub, body)) {
          say({ kind: 'error', text: 'Gagal mengirim perintah' });
          return;
        }
      }
      setBusy(true);
      say({ kind: 'info', text: label });
      const timer = setTimeout(() => {
        waiter.current = null;
        setBusy(false);
        say({ kind: 'error', text: failText ?? 'ESP32 tidak membalas. Pastikan tab Wokwi terbuka di depan.' }, 5000);
      }, ACK_MS);
      waiter.current = { check, timer };
    },
    [say],
  );

  const setLight = useCallback(
    (l: 'SIANG' | 'MALAM' | 'SENSOR') => {
      // Sketch lama tidak mengirim field "sim" dan tidak mengenal topik cmd/light.
      const cur = teleRef.current;
      if (cur && Date.now() - lastRxRef.current <= STALE_MS && cur.sim === undefined) {
        say(
          { kind: 'error', text: 'Sketch di Wokwi masih versi lama (tanpa cmd/light). Tempel sketch.ino terbaru di Wokwi lalu Start ulang.' },
          9000,
        );
        return;
      }
      command(
        [
          ['/cmd/mode', { mode: 'AUTO' }],
          ['/cmd/light', { light: l }],
        ],
        (t) => t.mode === 'AUTO' && t.sim === l,
        l === 'SENSOR' ? 'Kembali ke sensor Wokwi…' : `Mengatur ${l.toLowerCase()}…`,
      );
    },
    [command, say],
  );

  const setManualOff = useCallback(
    (off: boolean) =>
      command(
        [['/cmd/mode', { mode: off ? 'MANUAL_OFF' : 'AUTO' }]],
        (t) => (off ? t.mode === 'MANUAL_OFF' && !t.lamp_output : t.mode === 'AUTO'),
        off ? 'Mematikan lampu…' : 'Kembali ke otomatis…',
      ),
    [command],
  );

  const repair = useCallback(
    () =>
      command(
        [['/cmd/fix', { fix: true }]],
        (t) => !t.fault_simulated,
        'Memperbaiki lampu…',
        'ESP32 tidak membalas. Pastikan sketch.ino terbaru sudah ditempel di Wokwi dan tabnya terbuka di depan.',
      ),
    [command],
  );

  return useMemo(
    () => ({ conn, connErr, tele, deviceOnline, ageSec, log, feedback, busy, setLight, setManualOff, repair, clearLog: () => setLog([]) }),
    [conn, connErr, tele, deviceOnline, ageSec, log, feedback, busy, setLight, setManualOff, repair],
  );
}
