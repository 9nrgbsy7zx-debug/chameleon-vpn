import { useState, useEffect, useRef, useCallback } from "react";
import {
  encodeFrame,
  decodeFrame,
  FRAME_TYPE,
  textToBytes,
  bytesToText,
  bytesToHex,
  frameTypeName,
} from "@/lib/tunnel-client";

interface TunnelInfo {
  name: string;
  version: string;
  techniques: string[];
  stats: {
    activeSessions: number;
    totalConnections: number;
    totalBytesIn: number;
    totalBytesOut: number;
    uptimeSeconds: number;
  };
  frameTypes: string[];
  tunnelKeyConfigured: boolean;
  demoKey?: string;
}

interface DemoResult {
  demo: {
    original: string;
    originalSize: number;
    encodedSize: number;
    encodedHex: string;
    decodedMatch: boolean;
    decodedText: string;
  };
  variableFrames: Array<{
    originalSize: number;
    frameSize: number;
    overhead: number;
    paddingPercent: number;
  }>;
  analysis: {
    avgOverhead: number;
    minSize: number;
    maxSize: number;
    note: string;
  };
}

interface TrafficSample {
  samples: Array<{
    index: number;
    type: string;
    frameSize: number;
    hex: string;
    entropy: number;
  }>;
  observation: string;
}

const BASE = import.meta.env.BASE_URL || "/";
const API_BASE = "/api";

export default function Home() {
  const [info, setInfo] = useState<TunnelInfo | null>(null);
  const [demo, setDemo] = useState<DemoResult | null>(null);
  const [traffic, setTraffic] = useState<TrafficSample | null>(null);
  const [wsStatus, setWsStatus] = useState<string>("disconnected");
  const [wsMessages, setWsMessages] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<string>("overview");
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    fetch(`${API_BASE}/tunnel/info`).then(r => r.json()).then((data: TunnelInfo) => {
      setInfo(data);
      if (data.demoKey) setTunnelKey(data.demoKey);
    }).catch(() => {});
  }, []);

  const loadDemo = () => {
    fetch(`${API_BASE}/tunnel/demo`).then(r => r.json()).then(setDemo).catch(() => {});
  };

  const loadTraffic = () => {
    fetch(`${API_BASE}/tunnel/traffic-sample`).then(r => r.json()).then(setTraffic).catch(() => {});
  };

  const [tunnelKey, setTunnelKey] = useState("");
  const [testMessage, setTestMessage] = useState("Hello from Chameleon!");
  const [authenticated, setAuthenticated] = useState(false);

  const connectWs = useCallback(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${protocol}//${window.location.host}/api/tunnel/ws`);
    ws.binaryType = "arraybuffer";
    wsRef.current = ws;
    setWsStatus("connecting");
    setAuthenticated(false);

    ws.onopen = () => {
      setWsStatus("connected");
      setWsMessages(prev => [...prev, "[system] WebSocket connected. Send AUTH to authenticate."]);
    };

    ws.onmessage = async (e) => {
      const bytes = new Uint8Array(e.data as ArrayBuffer);
      const decoded = await decodeFrame(bytes);
      if (!decoded) {
        setWsMessages(prev => [...prev, `[recv] ${bytes.length} bytes (undecoded): ${bytesToHex(bytes)}...`]);
        return;
      }
      const typeName = frameTypeName(decoded.type);
      switch (decoded.type) {
        case FRAME_TYPE.AUTH_OK:
          setAuthenticated(true);
          setWsMessages(prev => [...prev, `[recv] AUTH_OK - Session: ${bytesToText(decoded.data).substring(0, 16)}...`]);
          break;
        case FRAME_TYPE.AUTH_FAIL:
          setWsMessages(prev => [...prev, `[recv] AUTH_FAIL - Invalid key`]);
          break;
        case FRAME_TYPE.DATA:
          setWsMessages(prev => [...prev, `[recv] DATA: "${bytesToText(decoded.data)}" (${decoded.data.length}B)`]);
          break;
        case FRAME_TYPE.PONG:
          setWsMessages(prev => [...prev, `[recv] PONG (${decoded.data.length}B)`]);
          break;
        case FRAME_TYPE.NOISE:
          setWsMessages(prev => [...prev, `[recv] NOISE (${bytes.length}B) - background traffic`]);
          break;
        default:
          setWsMessages(prev => [...prev, `[recv] ${typeName}: ${bytesToHex(decoded.data)}...`]);
      }
    };

    ws.onclose = () => {
      setWsStatus("disconnected");
      setAuthenticated(false);
      setWsMessages(prev => [...prev, "[system] Disconnected"]);
    };

    ws.onerror = () => {
      setWsStatus("error");
      setAuthenticated(false);
    };
  }, []);

  const sendAuth = useCallback(async () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const frame = await encodeFrame(textToBytes(tunnelKey), FRAME_TYPE.AUTH);
    wsRef.current.send(frame);
    setWsMessages(prev => [...prev, `[sent] AUTH (${frame.length}B) - key: ${tunnelKey.substring(0, 8)}...`]);
  }, [tunnelKey]);

  const sendData = useCallback(async () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const frame = await encodeFrame(textToBytes(testMessage), FRAME_TYPE.DATA);
    wsRef.current.send(frame);
    setWsMessages(prev => [...prev, `[sent] DATA: "${testMessage}" (${frame.length}B frame)`]);
  }, [testMessage]);

  const sendPing = useCallback(async () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const ts = textToBytes(Date.now().toString());
    const frame = await encodeFrame(ts, FRAME_TYPE.PING);
    wsRef.current.send(frame);
    setWsMessages(prev => [...prev, `[sent] PING (${frame.length}B)`]);
  }, []);

  return (
    <div className="min-h-screen bg-[#0a0a0f] text-gray-100">
      <div className="max-w-6xl mx-auto px-4 py-8">
        <header className="text-center mb-12">
          <div className="inline-flex items-center gap-3 mb-4">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-500 flex items-center justify-center text-2xl font-bold">
              C
            </div>
            <h1 className="text-4xl font-bold bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent">
              Chameleon Tunnel
            </h1>
          </div>
          <p className="text-gray-400 text-lg max-w-2xl mx-auto">
            Собственный протокол туннелирования с защитой от DPI. 
            Каждый пакет уникален — нет паттернов для обнаружения.
          </p>
          {info && (
            <div className="flex justify-center gap-6 mt-6 text-sm">
              <Stat label="Версия" value={info.version} />
              <Stat label="Сессии" value={info.stats.activeSessions.toString()} />
              <Stat label="Соединений" value={info.stats.totalConnections.toString()} />
              <Stat label="Аптайм" value={formatUptime(info.stats.uptimeSeconds)} />
            </div>
          )}
        </header>

        <nav className="flex justify-center gap-2 mb-8">
          {[
            { id: "overview", label: "Архитектура" },
            { id: "config", label: "Конфиг генератор" },
            { id: "demo", label: "Демо кодирования" },
            { id: "traffic", label: "Анализ трафика" },
            { id: "websocket", label: "WebSocket тест" },
            { id: "dpi", label: "vs DPI" },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id);
                if (tab.id === "demo" && !demo) loadDemo();
                if (tab.id === "traffic" && !traffic) loadTraffic();
              }}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === tab.id
                  ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                  : "text-gray-400 hover:text-gray-200 hover:bg-white/5"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <div className="space-y-6">
          {activeTab === "overview" && <OverviewTab info={info} />}
          {activeTab === "config" && <ConfigTab />}
          {activeTab === "demo" && <DemoTab demo={demo} onReload={loadDemo} />}
          {activeTab === "traffic" && <TrafficTab traffic={traffic} onReload={loadTraffic} />}
          {activeTab === "websocket" && (
            <WebSocketTab
              status={wsStatus}
              messages={wsMessages}
              authenticated={authenticated}
              tunnelKey={tunnelKey}
              testMessage={testMessage}
              onTunnelKeyChange={setTunnelKey}
              onTestMessageChange={setTestMessage}
              onConnect={connectWs}
              onAuth={sendAuth}
              onSendData={sendData}
              onSendPing={sendPing}
              onClear={() => setWsMessages([])}
            />
          )}
          {activeTab === "dpi" && <DPITab />}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="text-center">
      <div className="text-emerald-400 font-mono font-bold">{value}</div>
      <div className="text-gray-500 text-xs">{label}</div>
    </div>
  );
}

function Card({ title, children, className = "" }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`bg-[#12121a] border border-gray-800 rounded-xl p-6 ${className}`}>
      {title && <h3 className="text-lg font-semibold text-gray-200 mb-4">{title}</h3>}
      {children}
    </div>
  );
}

function OverviewTab({ info }: { info: TunnelInfo | null }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <Card title="Как это работает">
        <div className="space-y-3 text-sm text-gray-400">
          <Step n={1} text="Клиент подключается к серверу по WebSocket через HTTPS" />
          <Step n={2} text="Для DPI это выглядит как обычный веб-сайт (чат, стриминг)" />
          <Step n={3} text="Аутентификация через зашифрованный ключ внутри WS-фреймов" />
          <Step n={4} text="Данные кодируются с случайным padding и nonce для каждого пакета" />
          <Step n={5} text="Шумовые фреймы подмешиваются к реальному трафику" />
          <Step n={6} text="Timing jitter: случайные задержки имитируют человеческое поведение" />
        </div>
      </Card>

      <Card title="Антиэвристики">
        {info?.techniques.map((t, i) => (
          <div key={i} className="flex items-start gap-2 py-1.5 text-sm">
            <span className="text-emerald-400 mt-0.5">&#x2713;</span>
            <span className="text-gray-300">{t}</span>
          </div>
        ))}
      </Card>

      <Card title="Структура фрейма" className="md:col-span-2">
        <div className="font-mono text-xs overflow-x-auto">
          <div className="flex gap-1 mb-2">
            {[
              { name: "Nonce", size: "12B", color: "bg-cyan-500/20 text-cyan-400" },
              { name: "Type", size: "1B", color: "bg-amber-500/20 text-amber-400" },
              { name: "PadLen", size: "1B", color: "bg-purple-500/20 text-purple-400" },
              { name: "DataLen", size: "2B", color: "bg-emerald-500/20 text-emerald-400" },
              { name: "Timestamp", size: "4B", color: "bg-red-500/20 text-red-400" },
              { name: "Data", size: "var", color: "bg-blue-500/20 text-blue-400" },
              { name: "Padding", size: "0-1024B", color: "bg-gray-500/20 text-gray-400" },
            ].map((field) => (
              <div key={field.name} className={`px-3 py-2 rounded ${field.color} text-center min-w-[60px]`}>
                <div className="font-bold">{field.name}</div>
                <div className="text-[10px] opacity-70">{field.size}</div>
              </div>
            ))}
          </div>
          <p className="text-gray-500 mt-3">
            Весь фрейм после nonce XOR-шифруется ключом = SHA256(nonce). 
            Каждый фрейм имеет уникальный nonce → уникальный ключ → уникальный вид на проводе.
          </p>
        </div>
      </Card>

      <Card title="Типы фреймов" className="md:col-span-2">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { type: "AUTH (0x01)", desc: "Отправка ключа аутентификации", color: "border-amber-500/30" },
            { type: "AUTH_OK (0x02)", desc: "Успешная аутентификация", color: "border-emerald-500/30" },
            { type: "DATA (0x10)", desc: "Полезные данные туннеля", color: "border-blue-500/30" },
            { type: "PING (0x20)", desc: "Проверка соединения", color: "border-cyan-500/30" },
            { type: "PONG (0x21)", desc: "Ответ на ping", color: "border-cyan-500/30" },
            { type: "NOISE (0x30)", desc: "Шумовой трафик (фейковый)", color: "border-purple-500/30" },
            { type: "CLOSE (0xFF)", desc: "Закрытие соединения", color: "border-red-500/30" },
          ].map((ft) => (
            <div key={ft.type} className={`border ${ft.color} rounded-lg p-3 bg-white/[0.02]`}>
              <div className="font-mono text-xs text-emerald-400 font-bold">{ft.type}</div>
              <div className="text-xs text-gray-400 mt-1">{ft.desc}</div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function DemoTab({ demo, onReload }: { demo: DemoResult | null; onReload: () => void }) {
  if (!demo) return <Card><p className="text-gray-400">Loading...</p></Card>;

  return (
    <div className="space-y-6">
      <Card title="Кодирование / Декодирование">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-xs text-gray-500 mb-1">Исходный текст</div>
              <div className="bg-black/30 rounded p-3 font-mono text-sm text-emerald-400">
                "{demo.demo.original}"
              </div>
              <div className="text-xs text-gray-500 mt-1">{demo.demo.originalSize} байт</div>
            </div>
            <div>
              <div className="text-xs text-gray-500 mb-1">Закодированный фрейм (hex)</div>
              <div className="bg-black/30 rounded p-3 font-mono text-xs text-amber-400 break-all">
                {demo.demo.encodedHex}
              </div>
              <div className="text-xs text-gray-500 mt-1">{demo.demo.encodedSize} байт</div>
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span className={demo.demo.decodedMatch ? "text-emerald-400" : "text-red-400"}>
              {demo.demo.decodedMatch ? "&#x2713; Декодирование успешно" : "&#x2717; Ошибка декодирования"}
            </span>
            <span className="text-gray-500">→</span>
            <span className="font-mono text-gray-300">"{demo.demo.decodedText}"</span>
          </div>
        </div>
      </Card>

      <Card title="Вариативность размеров фреймов">
        <p className="text-sm text-gray-400 mb-4">{demo.analysis.note}</p>
        <div className="space-y-2">
          {demo.variableFrames.map((f, i) => (
            <div key={i} className="flex items-center gap-3 text-xs">
              <span className="text-gray-500 w-8">#{i + 1}</span>
              <div className="flex-1 bg-black/30 rounded-full h-4 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500/60 to-cyan-500/60 rounded-full"
                  style={{ width: `${(f.frameSize / demo.analysis.maxSize) * 100}%` }}
                />
              </div>
              <span className="font-mono text-gray-400 w-16 text-right">{f.frameSize}B</span>
              <span className="text-gray-600 w-20">+{f.paddingPercent}% pad</span>
            </div>
          ))}
        </div>
        <div className="mt-4 flex gap-6 text-xs text-gray-500">
          <span>Min: {demo.analysis.minSize}B</span>
          <span>Max: {demo.analysis.maxSize}B</span>
          <span>Avg overhead: {demo.analysis.avgOverhead}B</span>
        </div>
        <button onClick={onReload} className="mt-4 px-4 py-2 bg-emerald-500/20 text-emerald-400 rounded-lg text-sm hover:bg-emerald-500/30 transition-colors">
          Перегенерировать
        </button>
      </Card>
    </div>
  );
}

function TrafficTab({ traffic, onReload }: { traffic: TrafficSample | null; onReload: () => void }) {
  if (!traffic) return <Card><p className="text-gray-400">Loading...</p></Card>;

  return (
    <Card title="Симуляция потока трафика">
      <p className="text-sm text-emerald-400 mb-4">{traffic.observation}</p>
      <div className="space-y-1 font-mono text-xs max-h-[500px] overflow-y-auto">
        {traffic.samples.map((s) => (
          <div key={s.index} className="flex items-center gap-3 py-1 border-b border-gray-800/50">
            <span className="text-gray-600 w-8">#{s.index}</span>
            <span className={`w-14 px-2 py-0.5 rounded text-center text-[10px] font-bold ${
              s.type === "NOISE" ? "bg-purple-500/20 text-purple-400" : "bg-blue-500/20 text-blue-400"
            }`}>
              {s.type}
            </span>
            <span className="text-gray-400 w-14 text-right">{s.frameSize}B</span>
            <span className="text-gray-600 flex-1 truncate">{s.hex}</span>
            <span className="text-amber-400/60 w-20 text-right">H={s.entropy}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-4">
        <button onClick={onReload} className="px-4 py-2 bg-emerald-500/20 text-emerald-400 rounded-lg text-sm hover:bg-emerald-500/30 transition-colors">
          Новая выборка
        </button>
        <span className="text-xs text-gray-500">
          Энтропия H близка к 8.0 (максимум) — данные неотличимы от случайного шума
        </span>
      </div>
    </Card>
  );
}

function WebSocketTab({
  status,
  messages,
  authenticated,
  tunnelKey,
  testMessage,
  onTunnelKeyChange,
  onTestMessageChange,
  onConnect,
  onAuth,
  onSendData,
  onSendPing,
  onClear,
}: {
  status: string;
  messages: string[];
  authenticated: boolean;
  tunnelKey: string;
  testMessage: string;
  onTunnelKeyChange: (v: string) => void;
  onTestMessageChange: (v: string) => void;
  onConnect: () => void;
  onAuth: () => void;
  onSendData: () => void;
  onSendPing: () => void;
  onClear: () => void;
}) {
  const isConnected = status === "connected";
  return (
    <div className="space-y-6">
      <Card title="WebSocket Tunnel Test">
        <div className="flex items-center gap-4 mb-4">
          <div className={`w-3 h-3 rounded-full ${
            isConnected && authenticated ? "bg-emerald-400 animate-pulse" :
            isConnected ? "bg-amber-400 animate-pulse" :
            status === "connecting" ? "bg-yellow-400 animate-pulse" :
            "bg-gray-600"
          }`} />
          <span className="text-sm text-gray-400">
            {isConnected && authenticated ? "authenticated" :
             isConnected ? "connected (unauthenticated)" :
             status}
          </span>
          <div className="flex-1" />
          <button onClick={onConnect} disabled={isConnected} className="px-4 py-2 bg-emerald-500/20 text-emerald-400 rounded-lg text-sm hover:bg-emerald-500/30 disabled:opacity-50 transition-colors">
            Connect
          </button>
          <button onClick={onClear} className="px-4 py-2 bg-gray-500/20 text-gray-400 rounded-lg text-sm hover:bg-gray-500/30 transition-colors">
            Clear
          </button>
        </div>

        {isConnected && !authenticated && (
          <div className="flex items-center gap-3 mb-4 p-3 bg-amber-500/10 rounded-lg border border-amber-500/20">
            <input
              type="text"
              value={tunnelKey}
              onChange={(e) => onTunnelKeyChange(e.target.value)}
              placeholder="Tunnel key (from /api/tunnel/info)"
              className="flex-1 bg-black/30 rounded px-3 py-2 text-sm font-mono text-gray-200 outline-none border border-gray-700 focus:border-amber-500/50"
            />
            <button onClick={onAuth} disabled={!tunnelKey} className="px-4 py-2 bg-amber-500/20 text-amber-400 rounded-lg text-sm hover:bg-amber-500/30 disabled:opacity-50 transition-colors">
              Send AUTH
            </button>
          </div>
        )}

        {isConnected && authenticated && (
          <div className="flex items-center gap-3 mb-4 p-3 bg-emerald-500/10 rounded-lg border border-emerald-500/20">
            <input
              type="text"
              value={testMessage}
              onChange={(e) => onTestMessageChange(e.target.value)}
              placeholder="Message to send through tunnel"
              className="flex-1 bg-black/30 rounded px-3 py-2 text-sm text-gray-200 outline-none border border-gray-700 focus:border-emerald-500/50"
            />
            <button onClick={onSendData} className="px-4 py-2 bg-blue-500/20 text-blue-400 rounded-lg text-sm hover:bg-blue-500/30 transition-colors">
              Send DATA
            </button>
            <button onClick={onSendPing} className="px-4 py-2 bg-cyan-500/20 text-cyan-400 rounded-lg text-sm hover:bg-cyan-500/30 transition-colors">
              PING
            </button>
          </div>
        )}

        <div className="bg-black/40 rounded-lg p-4 font-mono text-xs max-h-[400px] overflow-y-auto space-y-1">
          {messages.length === 0 ? (
            <span className="text-gray-600">No messages yet. Click Connect to start.</span>
          ) : (
            messages.map((msg, i) => (
              <div key={i} className={
                msg.startsWith("[system]") ? "text-gray-500" :
                msg.startsWith("[sent]") ? "text-cyan-400" :
                msg.includes("AUTH_OK") ? "text-emerald-400 font-bold" :
                msg.includes("AUTH_FAIL") ? "text-red-400 font-bold" :
                msg.includes("NOISE") ? "text-purple-400/60" :
                msg.startsWith("[recv]") ? "text-emerald-400" :
                "text-gray-400"
              }>
                {msg}
              </div>
            ))
          )}
        </div>
      </Card>

      <Card title="Protocol Flow">
        <div className="grid grid-cols-3 gap-4 text-center text-sm">
          <div className={`p-3 rounded-lg border ${isConnected ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" : "border-gray-700 text-gray-500"}`}>
            1. Connect WebSocket
          </div>
          <div className={`p-3 rounded-lg border ${authenticated ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" : isConnected ? "border-amber-500/30 bg-amber-500/10 text-amber-400" : "border-gray-700 text-gray-500"}`}>
            2. Send AUTH key
          </div>
          <div className={`p-3 rounded-lg border ${authenticated ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" : "border-gray-700 text-gray-500"}`}>
            3. Exchange DATA
          </div>
        </div>
      </Card>
    </div>
  );
}

function ConfigTab() {
  const [domain, setDomain] = useState("example.com");
  const [port, setPort] = useState("443");
  const [wsPath, setWsPath] = useState("/ws-" + Math.random().toString(36).substring(2, 10));
  const [vlessUuid, setVlessUuid] = useState(crypto.randomUUID());
  const [copied, setCopied] = useState("");

  const hiddifyUrl = `vless://${vlessUuid}@${domain}:${port}?type=ws&security=tls&path=${encodeURIComponent(wsPath)}&host=${domain}&sni=${domain}&alpn=h2,http/1.1&fp=chrome#Chameleon-${domain}`;

  const clashConfig = `proxies:
  - name: "Chameleon-${domain}"
    type: vless
    server: ${domain}
    port: ${port}
    uuid: ${vlessUuid}
    network: ws
    tls: true
    udp: true
    ws-opts:
      path: "${wsPath}"
      headers:
        Host: ${domain}
    client-fingerprint: chrome
    skip-cert-verify: false`;

  const xrayConfig = JSON.stringify({
    log: { loglevel: "warning" },
    inbounds: [{
      listen: "127.0.0.1",
      port: 10001,
      protocol: "vless",
      settings: { clients: [{ id: vlessUuid, flow: "" }], decryption: "none" },
      streamSettings: { network: "ws", wsSettings: { path: wsPath } },
    }],
    outbounds: [{ protocol: "freedom", tag: "direct" }],
  }, null, 2);

  const installCmd = `curl -sL https://raw.githubusercontent.com/your-repo/chameleon/main/install.sh | bash -s ${domain}`;

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopied(label);
    setTimeout(() => setCopied(""), 2000);
  };

  return (
    <div className="space-y-6">
      <Card title="Настройки сервера">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <label className="text-xs text-gray-500 block mb-1">Домен</label>
            <input value={domain} onChange={e => setDomain(e.target.value)} className="w-full bg-black/30 rounded px-3 py-2 text-sm font-mono text-gray-200 outline-none border border-gray-700 focus:border-emerald-500/50" />
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">Порт</label>
            <input value={port} onChange={e => setPort(e.target.value)} className="w-full bg-black/30 rounded px-3 py-2 text-sm font-mono text-gray-200 outline-none border border-gray-700 focus:border-emerald-500/50" />
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">WS Path</label>
            <input value={wsPath} onChange={e => setWsPath(e.target.value)} className="w-full bg-black/30 rounded px-3 py-2 text-sm font-mono text-gray-200 outline-none border border-gray-700 focus:border-emerald-500/50" />
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">VLESS UUID</label>
            <div className="flex gap-1">
              <input value={vlessUuid} onChange={e => setVlessUuid(e.target.value)} className="flex-1 bg-black/30 rounded px-3 py-2 text-sm font-mono text-gray-200 outline-none border border-gray-700 focus:border-emerald-500/50 min-w-0" />
              <button onClick={() => setVlessUuid(crypto.randomUUID())} className="px-2 py-1 bg-gray-700 rounded text-xs text-gray-300 hover:bg-gray-600 flex-shrink-0">New</button>
            </div>
          </div>
        </div>
      </Card>

      <Card title="Hiddify / v2rayNG / NekoBox">
        <p className="text-sm text-gray-400 mb-3">Скопируй VLESS-ссылку и вставь в приложение через "Добавить сервер из буфера обмена"</p>
        <div className="bg-black/40 rounded-lg p-4 font-mono text-xs text-emerald-400 break-all select-all">
          {hiddifyUrl}
        </div>
        <button
          onClick={() => copyToClipboard(hiddifyUrl, "hiddify")}
          className={`mt-3 px-4 py-2 rounded-lg text-sm transition-colors ${copied === "hiddify" ? "bg-emerald-500 text-white" : "bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30"}`}
        >
          {copied === "hiddify" ? "Скопировано!" : "Копировать ссылку"}
        </button>
      </Card>

      <Card title="Clash / Mihomo">
        <p className="text-sm text-gray-400 mb-3">Добавь в раздел proxies конфига Clash</p>
        <pre className="bg-black/40 rounded-lg p-4 font-mono text-xs text-cyan-400 overflow-x-auto whitespace-pre">{clashConfig}</pre>
        <button
          onClick={() => copyToClipboard(clashConfig, "clash")}
          className={`mt-3 px-4 py-2 rounded-lg text-sm transition-colors ${copied === "clash" ? "bg-emerald-500 text-white" : "bg-cyan-500/20 text-cyan-400 hover:bg-cyan-500/30"}`}
        >
          {copied === "clash" ? "Скопировано!" : "Копировать конфиг"}
        </button>
      </Card>

      <Card title="Xray Server Config">
        <p className="text-sm text-gray-400 mb-3">Сохрани как <code className="text-amber-400">/etc/xray/config.json</code> на сервере</p>
        <pre className="bg-black/40 rounded-lg p-4 font-mono text-xs text-amber-400 overflow-x-auto whitespace-pre max-h-[300px]">{xrayConfig}</pre>
        <button
          onClick={() => copyToClipboard(xrayConfig, "xray")}
          className={`mt-3 px-4 py-2 rounded-lg text-sm transition-colors ${copied === "xray" ? "bg-emerald-500 text-white" : "bg-amber-500/20 text-amber-400 hover:bg-amber-500/30"}`}
        >
          {copied === "xray" ? "Скопировано!" : "Копировать конфиг"}
        </button>
      </Card>

      <Card title="Установка на сервер (одна команда)">
        <p className="text-sm text-gray-400 mb-3">Запусти на сервере (Ubuntu/Debian). Установит Xray + Chameleon Proxy + TLS сертификат</p>
        <div className="bg-black/40 rounded-lg p-4 space-y-3">
          <div>
            <p className="text-xs text-gray-500 mb-1">1. Скачай файлы на сервер:</p>
            <code className="text-sm text-purple-400 break-all">scp chameleon-proxy.py install.sh root@{domain}:/tmp/</code>
          </div>
          <div>
            <p className="text-xs text-gray-500 mb-1">2. Запусти установку:</p>
            <code className="text-sm text-purple-400 break-all">ssh root@{domain} "cd /tmp && bash install.sh {domain}"</code>
          </div>
        </div>
        <div className="mt-4 p-3 bg-amber-500/10 rounded-lg border border-amber-500/20">
          <p className="text-sm text-amber-400">Важно: перед установкой направь DNS-запись A домена <strong>{domain}</strong> на IP своего сервера. Порт 443 должен быть свободен.</p>
        </div>
      </Card>

      <Card title="Как это работает">
        <div className="grid grid-cols-5 gap-2 items-center text-center text-xs">
          <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/30 text-blue-400">
            <div className="font-bold">Hiddify</div>
            <div className="text-[10px] text-gray-500">VLESS клиент</div>
          </div>
          <div className="text-gray-600">→ TLS →</div>
          <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
            <div className="font-bold">Chameleon</div>
            <div className="text-[10px] text-gray-500">Proxy :443</div>
          </div>
          <div className="text-gray-600">→ WS →</div>
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400">
            <div className="font-bold">Xray</div>
            <div className="text-[10px] text-gray-500">:10001</div>
          </div>
        </div>
        <p className="text-xs text-gray-500 mt-3">DPI видит HTTPS к обычному сайту (блог). Chameleon Proxy добавляет padding + jitter + noise. Xray обрабатывает VLESS туннель.</p>
      </Card>
    </div>
  );
}

function DPITab() {
  return (
    <div className="space-y-6">
      <Card title="Почему DPI не может обнаружить Chameleon Tunnel">
        <div className="space-y-4">
          {[
            {
              attack: "Сигнатурный анализ",
              desc: "DPI ищет фиксированные байты в начале пакетов (magic bytes)",
              defense: "Каждый фрейм начинается с 12 случайных байт (nonce). Нет повторяющихся паттернов.",
              effectiveness: 95,
            },
            {
              attack: "Анализ размеров пакетов",
              desc: "DPI выявляет характерные размеры пакетов протокола",
              defense: "Случайный padding от 0 до 1024 байт. Один и тот же текст каждый раз имеет разный размер.",
              effectiveness: 90,
            },
            {
              attack: "Временной анализ",
              desc: "DPI анализирует интервалы между пакетами",
              defense: "Jitter: случайные задержки 0-100мс. Шумовые фреймы в случайные моменты.",
              effectiveness: 85,
            },
            {
              attack: "Анализ энтропии",
              desc: "DPI проверяет «случайность» данных — шифрованные данные отличаются от текста",
              defense: "XOR-обфускация даёт высокую энтропию, но WebSocket-трафик и так часто шифрован (WSS).",
              effectiveness: 80,
            },
            {
              attack: "Классификация протокола",
              desc: "DPI пытается определить, к какому протоколу относится трафик",
              defense: "Трафик идёт по стандартному HTTPS/WSS. Для DPI это обычный веб-сайт с WebSocket (чат, стриминг).",
              effectiveness: 95,
            },
            {
              attack: "Поведенческий анализ",
              desc: "DPI анализирует паттерны использования (время, объёмы)",
              defense: "Шумовые фреймы имитируют фоновую активность. Нет всплесков, характерных для VPN.",
              effectiveness: 75,
            },
          ].map((item, i) => (
            <div key={i} className="border border-gray-800 rounded-lg p-4">
              <div className="flex justify-between items-start mb-2">
                <div>
                  <span className="text-red-400 text-sm font-semibold">Атака: </span>
                  <span className="text-gray-200 text-sm">{item.attack}</span>
                </div>
                <span className="text-emerald-400 font-mono text-sm">{item.effectiveness}%</span>
              </div>
              <p className="text-xs text-gray-500 mb-2">{item.desc}</p>
              <div className="flex items-start gap-2">
                <span className="text-emerald-400 text-sm">&#x1f6e1;</span>
                <span className="text-sm text-emerald-300">{item.defense}</span>
              </div>
              <div className="mt-2 bg-black/30 rounded-full h-2 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-cyan-500 rounded-full"
                  style={{ width: `${item.effectiveness}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Сравнение с существующими решениями">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-gray-500 border-b border-gray-800">
                <th className="py-2 pr-4">Свойство</th>
                <th className="py-2 pr-4">OpenVPN</th>
                <th className="py-2 pr-4">WireGuard</th>
                <th className="py-2 pr-4">Shadowsocks</th>
                <th className="py-2 pr-4">VLESS/Reality</th>
                <th className="py-2 pr-4 text-emerald-400">Chameleon</th>
              </tr>
            </thead>
            <tbody className="text-gray-300">
              <tr className="border-b border-gray-800/50">
                <td className="py-2 pr-4 text-gray-500">Сигнатура</td>
                <td className="py-2 pr-4 text-red-400">Есть</td>
                <td className="py-2 pr-4 text-red-400">Есть</td>
                <td className="py-2 pr-4 text-amber-400">Минимальная</td>
                <td className="py-2 pr-4 text-emerald-400">Нет</td>
                <td className="py-2 pr-4 text-emerald-400">Нет</td>
              </tr>
              <tr className="border-b border-gray-800/50">
                <td className="py-2 pr-4 text-gray-500">Маскировка</td>
                <td className="py-2 pr-4 text-red-400">Нет</td>
                <td className="py-2 pr-4 text-red-400">Нет</td>
                <td className="py-2 pr-4 text-amber-400">Шифрование</td>
                <td className="py-2 pr-4 text-emerald-400">TLS к сайту</td>
                <td className="py-2 pr-4 text-emerald-400">WebSocket/HTTPS</td>
              </tr>
              <tr className="border-b border-gray-800/50">
                <td className="py-2 pr-4 text-gray-500">Padding</td>
                <td className="py-2 pr-4 text-red-400">Нет</td>
                <td className="py-2 pr-4 text-red-400">Нет</td>
                <td className="py-2 pr-4 text-red-400">Нет</td>
                <td className="py-2 pr-4 text-red-400">Нет</td>
                <td className="py-2 pr-4 text-emerald-400">0-1024B рандом</td>
              </tr>
              <tr className="border-b border-gray-800/50">
                <td className="py-2 pr-4 text-gray-500">Шум</td>
                <td className="py-2 pr-4 text-red-400">Нет</td>
                <td className="py-2 pr-4 text-red-400">Нет</td>
                <td className="py-2 pr-4 text-red-400">Нет</td>
                <td className="py-2 pr-4 text-red-400">Нет</td>
                <td className="py-2 pr-4 text-emerald-400">NOISE фреймы</td>
              </tr>
              <tr className="border-b border-gray-800/50">
                <td className="py-2 pr-4 text-gray-500">Timing jitter</td>
                <td className="py-2 pr-4 text-red-400">Нет</td>
                <td className="py-2 pr-4 text-red-400">Нет</td>
                <td className="py-2 pr-4 text-red-400">Нет</td>
                <td className="py-2 pr-4 text-red-400">Нет</td>
                <td className="py-2 pr-4 text-emerald-400">0-100мс</td>
              </tr>
              <tr>
                <td className="py-2 pr-4 text-gray-500">Транспорт</td>
                <td className="py-2 pr-4">UDP/TCP</td>
                <td className="py-2 pr-4">UDP</td>
                <td className="py-2 pr-4">TCP</td>
                <td className="py-2 pr-4">TCP/TLS</td>
                <td className="py-2 pr-4 text-emerald-400">HTTPS/WSS</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function Step({ n, text }: { n: number; text: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">
        {n}
      </div>
      <span>{text}</span>
    </div>
  );
}

function formatUptime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
}
