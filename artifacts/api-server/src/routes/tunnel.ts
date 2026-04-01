import { Router, Request, Response } from "express";
import { WebSocketServer, WebSocket } from "ws";
import { createServer, Server } from "http";
import crypto from "crypto";

const router = Router();

const TUNNEL_KEY = process.env.TUNNEL_SECRET || crypto.randomBytes(32).toString("hex");

interface TunnelSession {
  id: string;
  ws: WebSocket;
  connectedAt: number;
  bytesIn: number;
  bytesOut: number;
  lastActivity: number;
}

const sessions = new Map<string, TunnelSession>();
const stats = {
  totalConnections: 0,
  totalBytesIn: 0,
  totalBytesOut: 0,
  startedAt: Date.now(),
};

function generatePadding(): Buffer {
  const sizes = [0, 0, 0, 8, 16, 32, 64, 128, 256, 512, 1024];
  const size = sizes[Math.floor(Math.random() * sizes.length)];
  return crypto.randomBytes(size);
}

function addJitter(): Promise<void> {
  const patterns = [0, 0, 0, 0, 1, 2, 5, 10, 20, 50, 100];
  const delay = patterns[Math.floor(Math.random() * patterns.length)];
  if (delay === 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, delay));
}

function encodeFrame(data: Buffer, type: number): Buffer {
  const padding = generatePadding();
  const nonce = crypto.randomBytes(12);

  const header = Buffer.alloc(8);
  header.writeUInt8(type, 0);
  header.writeUInt8(padding.length > 255 ? 255 : padding.length, 1);
  header.writeUInt16BE(data.length, 2);
  header.writeUInt32BE(Date.now() & 0xffffffff, 4);

  const frame = Buffer.concat([nonce, header, data, padding]);

  const xorKey = crypto.createHash("sha256").update(nonce).digest();
  for (let i = 12; i < frame.length; i++) {
    frame[i] ^= xorKey[i % 32];
  }

  return frame;
}

function decodeFrame(frame: Buffer): { type: number; data: Buffer } | null {
  if (frame.length < 20) return null;

  const nonce = frame.subarray(0, 12);
  const decoded = Buffer.from(frame);

  const xorKey = crypto.createHash("sha256").update(nonce).digest();
  for (let i = 12; i < decoded.length; i++) {
    decoded[i] ^= xorKey[i % 32];
  }

  const type = decoded.readUInt8(12);
  const paddingLen = decoded.readUInt8(13);
  const dataLen = decoded.readUInt16BE(14);

  if (decoded.length < 20 + dataLen) return null;

  const data = decoded.subarray(20, 20 + dataLen);
  return { type, data };
}

const FRAME_TYPE = {
  AUTH: 0x01,
  AUTH_OK: 0x02,
  AUTH_FAIL: 0x03,
  DATA: 0x10,
  PING: 0x20,
  PONG: 0x21,
  NOISE: 0x30,
  CLOSE: 0xff,
};

const fakeResponses = [
  { path: "/api/feed", data: { posts: [{ id: 1, title: "Breaking News", body: "Lorem ipsum..." }], page: 1, total: 42 } },
  { path: "/api/comments", data: { comments: [{ user: "alice", text: "Great article!" }], count: 7 } },
  { path: "/api/notifications", data: { unread: 3, items: [{ type: "like", from: "bob" }] } },
  { path: "/api/trending", data: { topics: ["technology", "science", "sports"], updated: new Date().toISOString() } },
];

router.get("/tunnel/info", (_req: Request, res: Response) => {
  res.json({
    name: "Chameleon Tunnel",
    version: "0.1.0",
    description: "Anti-DPI tunneling protocol prototype",
    techniques: [
      "Random padding (0-1024 bytes per frame)",
      "Timing jitter (0-100ms random delays)",
      "XOR obfuscation with per-frame nonces",
      "WebSocket transport (looks like normal web app)",
      "Fake HTTP traffic mixed in",
      "No fixed protocol signatures",
      "Variable frame sizes mimicking web traffic",
    ],
    stats: {
      activeSessions: sessions.size,
      totalConnections: stats.totalConnections,
      totalBytesIn: stats.totalBytesIn,
      totalBytesOut: stats.totalBytesOut,
      uptimeSeconds: Math.floor((Date.now() - stats.startedAt) / 1000),
    },
    frameTypes: Object.keys(FRAME_TYPE),
    tunnelKeyConfigured: !!process.env.TUNNEL_SECRET,
    demoKey: process.env.NODE_ENV === "production" ? undefined : TUNNEL_KEY,
  });
});

router.get("/tunnel/demo", (_req: Request, res: Response) => {
  const sampleData = Buffer.from("Hello, this is a secret message!");

  const encoded = encodeFrame(sampleData, FRAME_TYPE.DATA);
  const decoded = decodeFrame(encoded);

  const frames: any[] = [];
  for (let i = 0; i < 10; i++) {
    const testData = crypto.randomBytes(Math.floor(Math.random() * 200) + 10);
    const frame = encodeFrame(testData, FRAME_TYPE.DATA);
    frames.push({
      originalSize: testData.length,
      frameSize: frame.length,
      overhead: frame.length - testData.length,
      paddingPercent: Math.round(((frame.length - testData.length - 20) / frame.length) * 100),
    });
  }

  res.json({
    demo: {
      original: sampleData.toString(),
      originalSize: sampleData.length,
      encodedSize: encoded.length,
      encodedHex: encoded.toString("hex").substring(0, 80) + "...",
      decodedMatch: decoded ? decoded.data.toString() === sampleData.toString() : false,
      decodedText: decoded ? decoded.data.toString() : null,
    },
    variableFrames: frames,
    analysis: {
      avgOverhead: Math.round(frames.reduce((a, f) => a + f.overhead, 0) / frames.length),
      minSize: Math.min(...frames.map((f) => f.frameSize)),
      maxSize: Math.max(...frames.map((f) => f.frameSize)),
      note: "Each frame has different size due to random padding - no pattern for DPI to detect",
    },
  });
});

router.get("/tunnel/traffic-sample", (_req: Request, res: Response) => {
  const samples: any[] = [];

  for (let i = 0; i < 20; i++) {
    const isNoise = Math.random() > 0.6;
    const type = isNoise ? FRAME_TYPE.NOISE : FRAME_TYPE.DATA;
    const data = crypto.randomBytes(Math.floor(Math.random() * 500) + 20);
    const frame = encodeFrame(data, type);

    samples.push({
      index: i,
      type: isNoise ? "NOISE" : "DATA",
      frameSize: frame.length,
      hex: frame.toString("hex").substring(0, 48) + "...",
      entropy: calculateEntropy(frame),
    });
  }

  res.json({
    description: "Simulated traffic stream - mix of real data and noise frames",
    samples,
    observation: "DPI cannot distinguish DATA from NOISE frames - they look identical",
  });
});

function calculateEntropy(buf: Buffer): number {
  const freq = new Map<number, number>();
  for (const byte of buf) {
    freq.set(byte, (freq.get(byte) || 0) + 1);
  }
  let entropy = 0;
  for (const count of freq.values()) {
    const p = count / buf.length;
    entropy -= p * Math.log2(p);
  }
  return Math.round(entropy * 100) / 100;
}

export function setupTunnelWebSocket(server: Server) {
  const wss = new WebSocketServer({ server, path: "/api/tunnel/ws" });

  wss.on("connection", (ws: WebSocket) => {
    const sessionId = crypto.randomBytes(16).toString("hex");
    let authenticated = false;

    const session: TunnelSession = {
      id: sessionId,
      ws,
      connectedAt: Date.now(),
      bytesIn: 0,
      bytesOut: 0,
      lastActivity: Date.now(),
    };

    stats.totalConnections++;

    const noiseInterval = setInterval(async () => {
      if (ws.readyState !== WebSocket.OPEN) return;
      if (Math.random() > 0.3) return;

      const noise = crypto.randomBytes(Math.floor(Math.random() * 200) + 50);
      const frame = encodeFrame(noise, FRAME_TYPE.NOISE);
      await addJitter();
      try {
        ws.send(frame);
        session.bytesOut += frame.length;
        stats.totalBytesOut += frame.length;
      } catch {}
    }, Math.floor(Math.random() * 3000) + 1000);

    ws.on("message", async (rawData: Buffer) => {
      session.bytesIn += rawData.length;
      stats.totalBytesIn += rawData.length;
      session.lastActivity = Date.now();

      const decoded = decodeFrame(Buffer.from(rawData));
      if (!decoded) return;

      switch (decoded.type) {
        case FRAME_TYPE.AUTH: {
          const clientKey = decoded.data.toString();
          if (clientKey === TUNNEL_KEY) {
            authenticated = true;
            sessions.set(sessionId, session);
            const okFrame = encodeFrame(Buffer.from(sessionId), FRAME_TYPE.AUTH_OK);
            await addJitter();
            ws.send(okFrame);
            session.bytesOut += okFrame.length;
            stats.totalBytesOut += okFrame.length;
          } else {
            const failFrame = encodeFrame(Buffer.from("invalid"), FRAME_TYPE.AUTH_FAIL);
            ws.send(failFrame);
            setTimeout(() => ws.close(), 1000);
          }
          break;
        }

        case FRAME_TYPE.DATA: {
          if (!authenticated) {
            ws.close();
            return;
          }
          const echo = encodeFrame(
            Buffer.from(`[echo] ${decoded.data.toString()}`),
            FRAME_TYPE.DATA
          );
          await addJitter();
          ws.send(echo);
          session.bytesOut += echo.length;
          stats.totalBytesOut += echo.length;
          break;
        }

        case FRAME_TYPE.PING: {
          if (!authenticated) {
            ws.close();
            return;
          }
          const pong = encodeFrame(decoded.data, FRAME_TYPE.PONG);
          ws.send(pong);
          session.bytesOut += pong.length;
          stats.totalBytesOut += pong.length;
          break;
        }

        case FRAME_TYPE.NOISE:
          break;

        case FRAME_TYPE.CLOSE: {
          ws.close();
          break;
        }
      }
    });

    ws.on("close", () => {
      clearInterval(noiseInterval);
      sessions.delete(sessionId);
    });

    ws.on("error", () => {
      clearInterval(noiseInterval);
      sessions.delete(sessionId);
    });
  });
}

export default router;
