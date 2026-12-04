import Paho from 'paho-mqtt';

/**
 * Pembungkus tipis di atas Paho MQTT (WebSocket) supaya aman dipakai di Expo Go.
 * - Tersambung ke broker lewat wss (port 8884), bukan TCP, karena React Native tidak punya soket TCP mentah.
 * - Menyambung ulang otomatis dengan jeda bertahap; subscribe ulang tiap kali tersambung.
 * - Hanya berlangganan topik yang dipakai (telemetry dan event), sama seperti halaman web.
 * - Bila subscribe gagal, sambungan dianggap gagal dan diulang (bukan dibiarkan "tersambung tapi tuli").
 * - reconnectNow() memaksa sambung ulang segera (dipakai saat aplikasi kembali ke layar depan, karena
 *   soket bisa mati diam-diam saat HP terkunci atau jaringan berganti).
 */
export type ConnState = 'connecting' | 'connected' | 'offline';

type Handlers = {
  onState: (s: ConnState, detail?: string) => void;
  onMessage: (subTopic: string, payload: unknown, retained: boolean) => void;
};

export const BROKER_HOST = 'broker.hivemq.com';
export const BROKER_PORT = 8884; // WebSocket Secure
export const BROKER_PATH = '/mqtt';

type PahoError = { errorCode?: number; errorMessage?: string };
const why = (e: unknown): string => {
  const m = (e as PahoError | undefined)?.errorMessage;
  return m ? String(m).replace(/^AMQJS\d+E\s*/, '') : 'tidak ada rincian';
};

export class StreetLightMqtt {
  private client: Paho.Client | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private delay = 1000;
  private stopped = false;
  private connected = false;

  constructor(private prefix: string, private h: Handlers) {}

  start() {
    this.stopped = false;
    this.open();
  }

  stop() {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.drop();
  }

  /** Putuskan sambungan saat ini tanpa memicu sambung ulang otomatis. */
  private drop() {
    const c = this.client;
    this.client = null;
    this.connected = false;
    if (c) {
      c.onConnectionLost = () => {};
      c.onMessageArrived = () => {};
      try {
        if (c.isConnected()) c.disconnect();
      } catch {
        /* abaikan */
      }
    }
  }

  /** Sambung ulang segera (mis. aplikasi kembali ke layar depan). */
  reconnectNow() {
    if (this.stopped) return;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.drop();
    this.delay = 1000;
    this.open();
  }

  isConnected() {
    return this.connected;
  }

  /** Kirim JSON ke TOPIC_PREFIX + subTopic. Mengembalikan false bila belum tersambung. */
  publish(subTopic: string, obj: unknown): boolean {
    if (!this.client || !this.connected) return false;
    try {
      const m = new Paho.Message(JSON.stringify(obj));
      m.destinationName = this.prefix + subTopic;
      m.qos = 0;
      m.retained = false;
      this.client.send(m);
      return true;
    } catch {
      return false;
    }
  }

  private fail(c: Paho.Client, detail: string) {
    if (this.client !== c) return;
    this.connected = false;
    this.drop();
    this.h.onState('offline', detail);
    this.scheduleRetry();
  }

  private open() {
    if (this.stopped) return;
    this.h.onState('connecting');
    const id = 'app-sl-' + Math.random().toString(16).slice(2, 10);
    let c: Paho.Client;
    try {
      c = new Paho.Client(BROKER_HOST, BROKER_PORT, BROKER_PATH, id);
    } catch (e) {
      this.h.onState('offline', 'klien MQTT gagal dibuat: ' + String((e as Error)?.message ?? e));
      this.scheduleRetry();
      return;
    }
    this.client = c;

    c.onConnectionLost = (r) => {
      this.fail(c, 'sambungan terputus: ' + why(r));
    };
    c.onMessageArrived = (msg) => {
      const topic = msg.destinationName;
      if (!topic.startsWith(this.prefix)) return;
      let payload: unknown;
      try {
        payload = JSON.parse(msg.payloadString);
      } catch {
        return;
      }
      this.h.onMessage(topic.slice(this.prefix.length), payload, msg.retained);
    };

    try {
      c.connect({
        useSSL: true,
        timeout: 10,
        keepAliveInterval: 20,
        cleanSession: true,
        onSuccess: () => {
          if (this.client !== c) return;
          const subFail = (e: unknown) => this.fail(c, 'subscribe gagal: ' + why(e));
          try {
            // Dianggap tersambung hanya setelah kedua subscribe dikonfirmasi broker.
            c.subscribe(this.prefix + '/telemetry', {
              qos: 0,
              onSuccess: () => {
                if (this.client !== c) return;
                c.subscribe(this.prefix + '/event', {
                  qos: 0,
                  onSuccess: () => {
                    if (this.client !== c) return;
                    this.connected = true;
                    this.delay = 1000;
                    this.h.onState('connected');
                  },
                  onFailure: subFail,
                });
              },
              onFailure: subFail,
            });
          } catch (e) {
            subFail(e);
          }
        },
        onFailure: (e) => this.fail(c, 'gagal tersambung ke broker: ' + why(e)),
      });
    } catch (e) {
      this.fail(c, 'gagal memulai sambungan: ' + String((e as Error)?.message ?? e));
    }
  }

  private scheduleRetry() {
    if (this.stopped || this.retry) return;
    const wait = this.delay;
    this.delay = Math.min(this.delay * 2, 8000);
    this.retry = setTimeout(() => {
      this.retry = null;
      this.open();
    }, wait);
  }
}
