import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

export type ConnectionStatus = "disconnected" | "connecting" | "connected" | "disconnecting";

export interface ServerInfo {
  id: string;
  name: string;
  country: string;
  city: string;
  flag: string;
  ping: number;
  load: number;
}

interface VpnContextType {
  status: ConnectionStatus;
  selectedServer: ServerInfo | null;
  setSelectedServer: (server: ServerInfo) => void;
  connect: () => void;
  disconnect: () => void;
  bytesUp: number;
  bytesDown: number;
  connectedSince: number | null;
  obfuscationEnabled: boolean;
  setObfuscationEnabled: (v: boolean) => void;
  paddingEnabled: boolean;
  setPaddingEnabled: (v: boolean) => void;
  jitterEnabled: boolean;
  setJitterEnabled: (v: boolean) => void;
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

export function VpnProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const [selectedServer, setSelectedServerState] = useState<ServerInfo | null>(SERVERS[0]);
  const [bytesUp, setBytesUp] = useState(0);
  const [bytesDown, setBytesDown] = useState(0);
  const [connectedSince, setConnectedSince] = useState<number | null>(null);
  const [obfuscationEnabled, setObfuscationEnabled] = useState(true);
  const [paddingEnabled, setPaddingEnabled] = useState(true);
  const [jitterEnabled, setJitterEnabled] = useState(true);
  const trafficInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const connectTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const disconnectTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (trafficInterval.current) clearInterval(trafficInterval.current);
      if (connectTimeout.current) clearTimeout(connectTimeout.current);
      if (disconnectTimeout.current) clearTimeout(disconnectTimeout.current);
    };
  }, []);

  useEffect(() => {
    AsyncStorage.getItem("selectedServerId").then((id) => {
      if (id) {
        const s = SERVERS.find((srv) => srv.id === id);
        if (s) setSelectedServerState(s);
      }
    });
    AsyncStorage.getItem("obfuscation").then((v) => {
      if (v !== null) setObfuscationEnabled(v === "true");
    });
    AsyncStorage.getItem("padding").then((v) => {
      if (v !== null) setPaddingEnabled(v === "true");
    });
    AsyncStorage.getItem("jitter").then((v) => {
      if (v !== null) setJitterEnabled(v === "true");
    });
  }, []);

  const setSelectedServer = useCallback((server: ServerInfo) => {
    setSelectedServerState(server);
    AsyncStorage.setItem("selectedServerId", server.id);
  }, []);

  const handleObfuscation = useCallback((v: boolean) => {
    setObfuscationEnabled(v);
    AsyncStorage.setItem("obfuscation", String(v));
  }, []);

  const handlePadding = useCallback((v: boolean) => {
    setPaddingEnabled(v);
    AsyncStorage.setItem("padding", String(v));
  }, []);

  const handleJitter = useCallback((v: boolean) => {
    setJitterEnabled(v);
    AsyncStorage.setItem("jitter", String(v));
  }, []);

  const connect = useCallback(() => {
    if (status !== "disconnected") return;
    setStatus("connecting");
    setBytesUp(0);
    setBytesDown(0);

    connectTimeout.current = setTimeout(() => {
      connectTimeout.current = null;
      setStatus("connected");
      setConnectedSince(Date.now());
      trafficInterval.current = setInterval(() => {
        setBytesUp((prev) => prev + Math.floor(Math.random() * 50000) + 10000);
        setBytesDown((prev) => prev + Math.floor(Math.random() * 200000) + 50000);
      }, 1000);
    }, 1500 + Math.random() * 1000);
  }, [status]);

  const disconnect = useCallback(() => {
    if (status !== "connected") return;
    setStatus("disconnecting");
    if (trafficInterval.current) {
      clearInterval(trafficInterval.current);
      trafficInterval.current = null;
    }
    disconnectTimeout.current = setTimeout(() => {
      disconnectTimeout.current = null;
      setStatus("disconnected");
      setConnectedSince(null);
    }, 800);
  }, [status]);

  return (
    <VpnContext.Provider
      value={{
        status,
        selectedServer,
        setSelectedServer,
        connect,
        disconnect,
        bytesUp,
        bytesDown,
        connectedSince,
        obfuscationEnabled,
        setObfuscationEnabled: handleObfuscation,
        paddingEnabled,
        setPaddingEnabled: handlePadding,
        jitterEnabled,
        setJitterEnabled: handleJitter,
      }}
    >
      {children}
    </VpnContext.Provider>
  );
}

export function useVpn() {
  return useContext(VpnContext);
}
