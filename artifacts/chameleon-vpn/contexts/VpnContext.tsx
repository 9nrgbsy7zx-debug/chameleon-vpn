import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { ChameleonEngine, EngineConfig, EngineStats, EngineStatus } from "@/lib/chameleon-engine";

export type ConnectionStatus = "disconnected" | "connecting" | "authenticating" | "connected" | "disconnecting" | "error";

export interface ServerInfo {
  id: string;
  name: string;
  country: string;
  city: string;
  flag: string;
  ping: number;
  load: number;
}

export interface LogEntry {
  id: string;
  time: number;
  level: "info" | "warn" | "error" | "debug";
  message: string;
}

interface VpnContextType {
  status: ConnectionStatus;
  errorMessage: string | null;
  selectedServer: ServerInfo | null;
  setSelectedServer: (server: ServerInfo) => void;
  connect: () => void;
  disconnect: () => void;
  stats: EngineStats;
  obfuscationEnabled: boolean;
  setObfuscationEnabled: (v: boolean) => void;
  paddingEnabled: boolean;
  setPaddingEnabled: (v: boolean) => void;
  jitterEnabled: boolean;
  setJitterEnabled: (v: boolean) => void;
  noiseEnabled: boolean;
  setNoiseEnabled: (v: boolean) => void;
  tunnelKey: string;
  setTunnelKey: (v: string) => void;
  customServerUrl: string;
  setCustomServerUrl: (v: string) => void;
  logs: LogEntry[];
  clearLogs: () => void;
  sendTestData: (text: string) => void;
}

const VpnContext = createContext<VpnContextType>({} as VpnContextType);

const SERVERS: ServerInfo[] = [
  { id: "nl-1", name: "Netherlands #1", country: "Netherlands", city: "Amsterdam", flag: "🇳🇱", ping: 24, load: 45 },
  { id: "de-1", name: "Germany #1", country: "Germany", city: "Frankfurt", flag: "🇩🇪", ping: 31, load: 62 },
  { id: "fi-1", name: "Finland #1", country: "Finland", city: "Helsinki", flag: "🇫🇮", ping: 48, load: 28 },
  { id: "us-1", name: "USA East", country: "United States", city: "New York", flag: "🇺🇸", ping: 89, load: 71 },
  { id: "us-2", name: "USA West", country: "United States", city: "Los Angeles", flag: "🇺🇸", ping: 142, load: 55 },
  { id: "jp-1", name: "Japan #1", country: "Japan", city: "Tokyo", flag: "🇯🇵", ping: 178, load: 33 },
  { id: "sg-1", name: "Singapore #1", country: "Singapore", city: "Singapore", flag: "🇸🇬", ping: 195, load: 41 },
  { id: "gb-1", name: "UK #1", country: "United Kingdom", city: "London", flag: "🇬🇧", ping: 35, load: 58 },
];

export { SERVERS };

const DEFAULT_STATS: EngineStats = {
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

export function VpnProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedServer, setSelectedServerState] = useState<ServerInfo | null>(SERVERS[0]);
  const [stats, setStats] = useState<EngineStats>(DEFAULT_STATS);
  const [obfuscationEnabled, setObfuscationState] = useState(true);
  const [paddingEnabled, setPaddingState] = useState(true);
  const [jitterEnabled, setJitterState] = useState(true);
  const [noiseEnabled, setNoiseState] = useState(true);
  const [tunnelKey, setTunnelKeyState] = useState("");
  const [customServerUrl, setCustomServerUrlState] = useState("");
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const engineRef = useRef<ChameleonEngine | null>(null);
  const logIdCounter = useRef(0);

  useEffect(() => {
    const loadSettings = async () => {
      const [serverId, obf, pad, jit, noise, key, url] = await Promise.all([
        AsyncStorage.getItem("selectedServerId"),
        AsyncStorage.getItem("obfuscation"),
        AsyncStorage.getItem("padding"),
        AsyncStorage.getItem("jitter"),
        AsyncStorage.getItem("noise"),
        AsyncStorage.getItem("tunnelKey"),
        AsyncStorage.getItem("customServerUrl"),
      ]);
      if (serverId) {
        const s = SERVERS.find((srv) => srv.id === serverId);
        if (s) setSelectedServerState(s);
      }
      if (obf !== null) setObfuscationState(obf === "true");
      if (pad !== null) setPaddingState(pad === "true");
      if (jit !== null) setJitterState(jit === "true");
      if (noise !== null) setNoiseState(noise === "true");
      if (key) setTunnelKeyState(key);
      if (url) setCustomServerUrlState(url);
    };
    loadSettings();

    return () => {
      engineRef.current?.destroy();
    };
  }, []);

  const addLog = useCallback((level: "info" | "warn" | "error" | "debug", message: string) => {
    logIdCounter.current++;
    const entry: LogEntry = {
      id: String(logIdCounter.current),
      time: Date.now(),
      level,
      message,
    };
    setLogs((prev) => [entry, ...prev].slice(0, 200));
  }, []);

  const clearLogs = useCallback(() => setLogs([]), []);

  const setSelectedServer = useCallback((server: ServerInfo) => {
    setSelectedServerState(server);
    AsyncStorage.setItem("selectedServerId", server.id);
  }, []);

  const saveSetting = (k: string, v: string) => AsyncStorage.setItem(k, v);

  const setObfuscationEnabled = useCallback((v: boolean) => {
    setObfuscationState(v); saveSetting("obfuscation", String(v));
    engineRef.current?.updateConfig({ obfuscation: v });
  }, []);
  const setPaddingEnabled = useCallback((v: boolean) => {
    setPaddingState(v); saveSetting("padding", String(v));
    engineRef.current?.updateConfig({ padding: v });
  }, []);
  const setJitterEnabled = useCallback((v: boolean) => {
    setJitterState(v); saveSetting("jitter", String(v));
    engineRef.current?.updateConfig({ jitter: v });
  }, []);
  const setNoiseEnabled = useCallback((v: boolean) => {
    setNoiseState(v); saveSetting("noise", String(v));
    engineRef.current?.updateConfig({ noiseEnabled: v });
  }, []);
  const setTunnelKey = useCallback((v: string) => {
    setTunnelKeyState(v); saveSetting("tunnelKey", v);
  }, []);
  const setCustomServerUrl = useCallback((v: string) => {
    setCustomServerUrlState(v); saveSetting("customServerUrl", v);
  }, []);

  const mapStatus = (s: EngineStatus): ConnectionStatus => {
    switch (s) {
      case "idle": return "disconnected";
      case "connecting": return "connecting";
      case "authenticating": return "authenticating";
      case "connected": return "connected";
      case "disconnecting": return "disconnecting";
      case "error": return "error";
    }
  };

  const connect = useCallback(() => {
    if (status !== "disconnected" && status !== "error") return;

    if (!tunnelKey) {
      setErrorMessage("Set tunnel key in Settings first");
      addLog("error", "No tunnel key configured");
      return;
    }

    const serverUrl = customServerUrl || `wss://${selectedServer?.city.toLowerCase().replace(/\s/g, "")}.chameleon.vpn/ws`;

    const config: EngineConfig = {
      serverUrl,
      tunnelKey,
      obfuscation: obfuscationEnabled,
      padding: paddingEnabled,
      jitter: jitterEnabled,
      noiseEnabled,
      pingInterval: 15000,
      noiseInterval: 2000,
    };

    if (engineRef.current) {
      engineRef.current.destroy();
    }

    const engine = new ChameleonEngine(config);
    engineRef.current = engine;

    engine.setStatusListener((s, err) => {
      setStatus(mapStatus(s));
      if (err) setErrorMessage(err);
      else setErrorMessage(null);
    });

    engine.setStatsListener((s) => {
      setStats(s);
    });

    engine.setLogListener((level, message) => {
      addLog(level, message);
    });

    addLog("info", `Connecting to ${serverUrl}...`);
    engine.connect();
  }, [status, tunnelKey, customServerUrl, selectedServer, obfuscationEnabled, paddingEnabled, jitterEnabled, noiseEnabled, addLog]);

  const disconnect = useCallback(() => {
    if (!engineRef.current) return;
    engineRef.current.disconnect();
  }, []);

  const sendTestData = useCallback((text: string) => {
    if (!engineRef.current) return;
    engineRef.current.sendData(text);
    addLog("info", `Sent test data: ${text}`);
  }, [addLog]);

  return (
    <VpnContext.Provider
      value={{
        status,
        errorMessage,
        selectedServer,
        setSelectedServer,
        connect,
        disconnect,
        stats,
        obfuscationEnabled,
        setObfuscationEnabled,
        paddingEnabled,
        setPaddingEnabled,
        jitterEnabled,
        setJitterEnabled,
        noiseEnabled,
        setNoiseEnabled,
        tunnelKey,
        setTunnelKey,
        customServerUrl,
        setCustomServerUrl,
        logs,
        clearLogs,
        sendTestData,
      }}
    >
      {children}
    </VpnContext.Provider>
  );
}

export function useVpn() {
  return useContext(VpnContext);
}
