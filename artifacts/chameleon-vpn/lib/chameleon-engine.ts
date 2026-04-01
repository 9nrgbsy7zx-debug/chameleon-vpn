const FRAME_TYPE = {
  AUTH: 0x01,
  AUTH_OK: 0x02,
  AUTH_FAIL: 0x03,
  DATA: 0x10,
  PING: 0x20,
  PONG: 0x21,
  NOISE: 0x30,
  CLOSE: 0xff,
} as const;

export type EngineStatus = "idle" | "connecting" | "authenticating" | "connected" | "disconnecting" | "error";

export interface EngineStats {
  bytesUp: number;
  bytesDown: number;
  framesUp: number;
  framesDown: number;
  noiseFramesSent: number;
  noiseFramesReceived: number;
  latencyMs: number;
  connectedAt: number | null;
  sessionId: string | null;
}

export interface EngineConfig {
  serverUrl: string;
  tunnelKey: string;
  obfuscation: boolean;
  padding: boolean;
  jitter: boolean;
  noiseEnabled: boolean;
  pingInterval: number;
  noiseInterval: number;
}

type StatusCallback = (status: EngineStatus, error?: string) => void;
type StatsCallback = (stats: EngineStats) => void;
type LogCallback = (level: "info" | "warn" | "error" | "debug", message: string) => void;

async function sha256(data: Uint8Array): Promise<Uint8Array> {
  const hash = await crypto.subtle.digest("SHA-256", data);
  return new Uint8Array(hash);
}

function getRandomBytes(size: number): Uint8Array {
  const buf = new Uint8Array(size);
  crypto.getRandomValues(buf);
  return buf;
}

function randomPadding(enabled: boolean): Uint8Array {
  if (!enabled) return new Uint8Array(0);
  const sizes = [0, 0, 0, 8, 16, 32, 64, 128, 256, 512, 1024];
  const size = sizes[Math.floor(Math.random() * sizes.length)];
  return getRandomBytes(size);
}

function jitterDelay(enabled: boolean): Promise<void> {
  if (!enabled) return Promise.resolve();
  const patterns = [0, 0, 0, 0, 1, 2, 5, 10, 20, 50, 100];
  const delay = patterns[Math.floor(Math.random() * patterns.length)];
  if (delay === 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, delay));
}

async function encodeFrame(
  data: Uint8Array,
  type: number,
  config: { padding: boolean; obfuscation: boolean }
): Promise<Uint8Array> {
  const padding = randomPadding(config.padding);
  const nonce = getRandomBytes(12);

  const header = new Uint8Array(8);
  const hv = new DataView(header.buffer);
  hv.setUint8(0, type);
  hv.setUint8(1, padding.length > 255 ? 255 : padding.length);
  hv.setUint16(2, data.length, false);
  hv.setUint32(4, Date.now() & 0xffffffff, false);

  const frame = new Uint8Array(12 + 8 + data.length + padding.length);
  frame.set(nonce, 0);
  frame.set(header, 12);
  frame.set(data, 20);
  if (padding.length > 0) frame.set(padding, 20 + data.length);

  if (config.obfuscation) {
    const xorKey = await sha256(nonce);
    for (let i = 12; i < frame.length; i++) {
      frame[i] ^= xorKey[i % 32];
    }
  }

  return frame;
}

async function decodeFrame(
  raw: Uint8Array,
  obfuscation: boolean
): Promise<{ type: number; data: Uint8Array } | null> {
  if (raw.length < 20) return null;

  const nonce = raw.slice(0, 12);
  const decoded = new Uint8Array(raw);

  if (obfuscation) {
    const xorKey = await sha256(nonce);
    for (let i = 12; i < decoded.length; i++) {
      decoded[i] ^= xorKey[i % 32];
    }
  }

  const type = decoded[12];
  const dataLen = (decoded[14] << 8) | decoded[15];

  if (decoded.length < 20 + dataLen) return null;

  const data = decoded.slice(20, 20 + dataLen);
  return { type, data };
}

function frameTypeName(type: number): string {
  for (const [name, val] of Object.entries(FRAME_TYPE)) {
    if (val === type) return name;
  }
  return `0x${type.toString(16)}`;
}

export class ChameleonEngine {
  private ws: WebSocket | null = null;
  private status: EngineStatus = "idle";
  private config: EngineConfig;
  private stats: EngineStats;
  private onStatus: StatusCallback | null = null;
  private onStats: StatsCallback | null = null;
  private onLog: LogCallback | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private noiseTimer: ReturnType<typeof setInterval> | null = null;
  private statsTimer: ReturnType<typeof setInterval> | null = null;
  private pendingPing: number | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 3;

  constructor(config: EngineConfig) {
    this.config = config;
    this.stats = this.emptyStats();
  }

  private emptyStats(): EngineStats {
    return {
      bytesUp: 0,
      bytesDown: 0,
      framesUp: 0,
      framesDown: 0,
      noiseFramesSent: 0,
      noiseFramesReceived: 0,
      latencyMs: 0,
      connectedAt: null,
      sessionId: null,
    };
  }

  setStatusListener(cb: StatusCallback) { this.onStatus = cb; }
  setStatsListener(cb: StatsCallback) { this.onStats = cb; }
  setLogListener(cb: LogCallback) { this.onLog = cb; }

  updateConfig(partial: Partial<EngineConfig>) {
    Object.assign(this.config, partial);
    this.log("info", `Config updated: ${Object.keys(partial).join(", ")}`);
  }

  getStatus(): EngineStatus { return this.status; }
  getStats(): EngineStats { return { ...this.stats }; }

  async connect() {
    if (this.status !== "idle" && this.status !== "error") {
      this.log("warn", "Already connected or connecting");
      return;
    }

    this.stats = this.emptyStats();
    this.setStatus("connecting");
    this.reconnectAttempts = 0;
    this.log("info", `Connecting to ${this.config.serverUrl}`);

    try {
      await this.doConnect();
    } catch (err: any) {
      this.log("error", `Connection failed: ${err.message}`);
      this.setStatus("error", err.message);
    }
  }

  private async doConnect() {
    return new Promise<void>((resolve, reject) => {
      try {
        const ws = new WebSocket(this.config.serverUrl);
        ws.binaryType = "arraybuffer";
        this.ws = ws;

        const connectTimeout = setTimeout(() => {
          ws.close();
          reject(new Error("Connection timeout (10s)"));
        }, 10000);

        ws.onopen = () => {
          clearTimeout(connectTimeout);
          this.log("info", "WebSocket connected, starting AUTH handshake");
          this.setStatus("authenticating");
          this.sendAuth();
        };

        let settled = false;
        const settle = (fn: () => void) => { if (!settled) { settled = true; fn(); } };

        ws.onmessage = async (event) => {
          const raw = new Uint8Array(event.data as ArrayBuffer);
          this.stats.bytesDown += raw.length;
          this.stats.framesDown++;

          const frame = await decodeFrame(raw, true);
          if (!frame) {
            this.log("warn", "Failed to decode incoming frame");
            return;
          }

          this.handleFrame(frame.type, frame.data, () => settle(() => resolve()));
        };

        ws.onclose = (event) => {
          clearTimeout(connectTimeout);
          this.log("info", `WebSocket closed: code=${event.code} reason=${event.reason || "none"}`);
          this.cleanup();
          const prevStatus = this.status;
          if (prevStatus === "error") {
            settle(() => reject(new Error("Connection closed after error")));
            return;
          }
          if (prevStatus === "connected" && this.reconnectAttempts < this.maxReconnectAttempts) {
            this.reconnectAttempts++;
            this.log("info", `Reconnecting (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})...`);
            this.setStatus("connecting");
            setTimeout(() => {
              this.doConnect().then(resolve).catch((err) => settle(() => reject(err)));
            }, 1000 * this.reconnectAttempts);
          } else if (prevStatus !== "idle" && prevStatus !== "error") {
            this.setStatus("idle");
            settle(() => reject(new Error("Connection closed")));
          }
        };

        ws.onerror = () => {
          clearTimeout(connectTimeout);
          this.log("error", "WebSocket error");
          settle(() => reject(new Error("WebSocket connection error")));
        };
      } catch (err: any) {
        reject(err);
      }
    });
  }

  private async sendAuth() {
    const keyBytes = new TextEncoder().encode(this.config.tunnelKey);
    const frame = await encodeFrame(keyBytes, FRAME_TYPE.AUTH, {
      padding: this.config.padding,
      obfuscation: true,
    });
    this.sendRaw(frame);
    this.log("debug", "AUTH frame sent");
  }

  private handleFrame(type: number, data: Uint8Array, resolveConnect?: (value: void) => void) {
    switch (type) {
      case FRAME_TYPE.AUTH_OK: {
        const sessionId = new TextDecoder().decode(data);
        this.stats.sessionId = sessionId;
        this.stats.connectedAt = Date.now();
        this.setStatus("connected");
        this.log("info", `Authenticated! Session: ${sessionId.substring(0, 8)}...`);
        this.startKeepAlive();
        this.startNoiseGenerator();
        this.startStatsEmitter();
        resolveConnect?.();
        break;
      }

      case FRAME_TYPE.AUTH_FAIL: {
        this.log("error", "Authentication failed — invalid tunnel key");
        this.setStatus("error", "Authentication failed");
        this.ws?.close();
        break;
      }

      case FRAME_TYPE.DATA: {
        const text = new TextDecoder().decode(data);
        this.log("debug", `DATA received (${data.length}B): ${text.substring(0, 100)}`);
        break;
      }

      case FRAME_TYPE.PONG: {
        if (this.pendingPing) {
          this.stats.latencyMs = Date.now() - this.pendingPing;
          this.pendingPing = null;
          this.log("debug", `PONG latency: ${this.stats.latencyMs}ms`);
        }
        break;
      }

      case FRAME_TYPE.NOISE: {
        this.stats.noiseFramesReceived++;
        break;
      }

      case FRAME_TYPE.CLOSE: {
        this.log("info", "Server sent CLOSE frame");
        this.ws?.close();
        break;
      }

      default:
        this.log("debug", `Unknown frame type: ${frameTypeName(type)}`);
    }
  }

  async sendData(payload: string | Uint8Array) {
    if (this.status !== "connected" || !this.ws) {
      this.log("warn", "Cannot send data: not connected");
      return;
    }

    const data = typeof payload === "string" ? new TextEncoder().encode(payload) : payload;
    await jitterDelay(this.config.jitter);
    const frame = await encodeFrame(data, FRAME_TYPE.DATA, {
      padding: this.config.padding,
      obfuscation: true,
    });
    this.sendRaw(frame);
    this.log("debug", `DATA sent (${data.length}B → ${frame.length}B with overhead)`);
  }

  async disconnect() {
    if (this.status === "idle") return;
    this.setStatus("disconnecting");
    this.log("info", "Disconnecting...");

    try {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        const closeFrame = await encodeFrame(new Uint8Array(0), FRAME_TYPE.CLOSE, {
          padding: false,
          obfuscation: true,
        });
        this.sendRaw(closeFrame);
        await new Promise((r) => setTimeout(r, 200));
      }
    } catch {}

    this.cleanup();
    this.ws?.close();
    this.ws = null;
    this.setStatus("idle");
    this.log("info", "Disconnected");
  }

  destroy() {
    this.cleanup();
    this.ws?.close();
    this.ws = null;
    this.onStatus = null;
    this.onStats = null;
    this.onLog = null;
  }

  private sendRaw(data: Uint8Array) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(data);
      this.stats.bytesUp += data.length;
      this.stats.framesUp++;
    }
  }

  private startKeepAlive() {
    this.pingTimer = setInterval(async () => {
      if (this.status !== "connected" || !this.ws) return;
      this.pendingPing = Date.now();
      const ts = new TextEncoder().encode(String(this.pendingPing));
      const frame = await encodeFrame(ts, FRAME_TYPE.PING, {
        padding: false,
        obfuscation: true,
      });
      this.sendRaw(frame);
    }, this.config.pingInterval);
  }

  private startNoiseGenerator() {
    if (!this.config.noiseEnabled) return;
    this.noiseTimer = setInterval(async () => {
      if (this.status !== "connected" || !this.ws) return;
      if (Math.random() > 0.4) return;
      await jitterDelay(this.config.jitter);
      const noise = getRandomBytes(Math.floor(Math.random() * 300) + 30);
      const frame = await encodeFrame(noise, FRAME_TYPE.NOISE, {
        padding: this.config.padding,
        obfuscation: true,
      });
      this.sendRaw(frame);
      this.stats.noiseFramesSent++;
    }, this.config.noiseInterval);
  }

  private startStatsEmitter() {
    this.statsTimer = setInterval(() => {
      this.onStats?.({ ...this.stats });
    }, 1000);
  }

  private cleanup() {
    if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
    if (this.noiseTimer) { clearInterval(this.noiseTimer); this.noiseTimer = null; }
    if (this.statsTimer) { clearInterval(this.statsTimer); this.statsTimer = null; }
    this.pendingPing = null;
  }

  private setStatus(s: EngineStatus, error?: string) {
    this.status = s;
    this.onStatus?.(s, error);
  }

  private log(level: "info" | "warn" | "error" | "debug", message: string) {
    this.onLog?.(level, `[Engine] ${message}`);
  }
}

export { FRAME_TYPE };
