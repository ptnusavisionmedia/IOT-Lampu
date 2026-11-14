import Paho from 'paho-mqtt';

/**
 * Pembungkus tipis di atas Paho MQTT (WebSocket) supaya aman dipakai di Expo Go.
 * - Tersambung ke broker lewat wss (port 8884), bukan TCP, karena React Native tidak punya soket TCP mentah.
 * - Menyambung ulang otomatis dengan jeda bertahap.
 * - Subscribe ulang tiap kali tersambung.
 */
export type ConnState = 'connecting' | 'connected' | 'offline';

type Handlers = {
  onState: (s: ConnState) => void;
  onMessage: (subTopic: string, payload: unknown, retained: boolean) => void;
};

export const BROKER_HOST = 'broker.hivemq.com';
export const BROKER_PORT = 8884; // WebSocket Secure
export const BROKER_PATH = '/mqtt';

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

  private open() {
    if (this.stopped) return;
    this.h.onState('connecting');
    const id = 'app-sl-' + Math.random().toString(16).slice(2, 10);
    const c = new Paho.Client(BROKER_HOST, BROKER_PORT, BROKER_PATH, id);
    this.client = c;

    c.onConnectionLost = () => {
      this.connected = false;
      if (this.client !== c) return;
      this.h.onState('offline');
      this.scheduleRetry();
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
        timeout: 8,
        keepAliveInterval: 30,
        cleanSession: true,
        onSuccess: () => {
          if (this.client !== c) return;
          this.connected = true;
          this.delay = 1000;
          this.h.onState('connected');
          try {
            c.subscribe(this.prefix + '/#', { qos: 0 });
          } catch {
            /* sambungan putus di tengah subscribe: onConnectionLost menangani */
          }
        },
        onFailure: () => {
          this.connected = false;
          if (this.client !== c) return;
          this.h.onState('offline');
          this.scheduleRetry();
        },
      });
    } catch {
      this.h.onState('offline');
      this.scheduleRetry();
    }
  }

  private scheduleRetry() {
    if (this.stopped || this.retry) return;
    const wait = this.delay;
    this.delay = Math.min(this.delay * 2, 10000);
    this.retry = setTimeout(() => {
      this.retry = null;
      this.open();
    }, wait);
  }
}
