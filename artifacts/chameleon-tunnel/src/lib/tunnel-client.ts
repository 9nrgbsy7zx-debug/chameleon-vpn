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

export type FrameType = (typeof FRAME_TYPE)[keyof typeof FRAME_TYPE];

async function sha256(data: Uint8Array): Promise<Uint8Array> {
  const hash = await crypto.subtle.digest("SHA-256", data);
  return new Uint8Array(hash);
}

function randomPadding(): Uint8Array {
  const sizes = [0, 0, 0, 8, 16, 32, 64, 128, 256, 512, 1024];
  const size = sizes[Math.floor(Math.random() * sizes.length)];
  const buf = new Uint8Array(size);
  crypto.getRandomValues(buf);
  return buf;
}

export async function encodeFrame(
  data: Uint8Array,
  type: number
): Promise<Uint8Array> {
  const padding = randomPadding();
  const nonce = new Uint8Array(12);
  crypto.getRandomValues(nonce);

  const header = new Uint8Array(8);
  const headerView = new DataView(header.buffer);
  headerView.setUint8(0, type);
  headerView.setUint8(1, padding.length > 255 ? 255 : padding.length);
  headerView.setUint16(2, data.length, false);
  headerView.setUint32(4, Date.now() & 0xffffffff, false);

  const frame = new Uint8Array(12 + 8 + data.length + padding.length);
  frame.set(nonce, 0);
  frame.set(header, 12);
  frame.set(data, 20);
  frame.set(padding, 20 + data.length);

  const xorKey = await sha256(nonce);
  for (let i = 12; i < frame.length; i++) {
    frame[i] ^= xorKey[i % 32];
  }

  return frame;
}

export async function decodeFrame(
  frame: Uint8Array
): Promise<{ type: number; data: Uint8Array } | null> {
  if (frame.length < 20) return null;

  const nonce = frame.slice(0, 12);
  const decoded = new Uint8Array(frame);

  const xorKey = await sha256(nonce);
  for (let i = 12; i < decoded.length; i++) {
    decoded[i] ^= xorKey[i % 32];
  }

  const type = decoded[12];
  const dataLen = (decoded[14] << 8) | decoded[15];

  if (decoded.length < 20 + dataLen) return null;

  const data = decoded.slice(20, 20 + dataLen);
  return { type, data };
}

export function frameTypeName(type: number): string {
  for (const [name, val] of Object.entries(FRAME_TYPE)) {
    if (val === type) return name;
  }
  return `UNKNOWN(0x${type.toString(16)})`;
}

export function textToBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

export function bytesToText(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

export function bytesToHex(bytes: Uint8Array, maxBytes = 24): string {
  const slice = bytes.slice(0, maxBytes);
  return Array.from(slice)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join(" ");
}

export { FRAME_TYPE };
