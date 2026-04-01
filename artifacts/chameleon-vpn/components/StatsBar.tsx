import { Feather } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { useColors } from "@/hooks/useColors";
import { useVpn } from "@/contexts/VpnContext";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function StatsBar() {
  const colors = useColors();
  const { status, bytesUp, bytesDown, connectedSince } = useVpn();
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (status !== "connected" || !connectedSince) {
      setElapsed(0);
      return;
    }
    const timer = setInterval(() => {
      setElapsed(Date.now() - connectedSince);
    }, 1000);
    return () => clearInterval(timer);
  }, [status, connectedSince]);

  if (status !== "connected") return null;

  return (
    <View style={[styles.container, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.stat}>
        <Feather name="clock" size={14} color={colors.mutedForeground} />
        <Text style={[styles.value, { color: colors.foreground }]}>{formatDuration(elapsed)}</Text>
        <Text style={[styles.label, { color: colors.mutedForeground }]}>Duration</Text>
      </View>
      <View style={[styles.divider, { backgroundColor: colors.border }]} />
      <View style={styles.stat}>
        <Feather name="arrow-up" size={14} color={colors.primary} />
        <Text style={[styles.value, { color: colors.foreground }]}>{formatBytes(bytesUp)}</Text>
        <Text style={[styles.label, { color: colors.mutedForeground }]}>Upload</Text>
      </View>
      <View style={[styles.divider, { backgroundColor: colors.border }]} />
      <View style={styles.stat}>
        <Feather name="arrow-down" size={14} color="#4A9EFF" />
        <Text style={[styles.value, { color: colors.foreground }]}>{formatBytes(bytesDown)}</Text>
        <Text style={[styles.label, { color: colors.mutedForeground }]}>Download</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    marginHorizontal: 20,
    paddingVertical: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  stat: {
    alignItems: "center",
    gap: 4,
    flex: 1,
  },
  value: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  label: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
  },
  divider: {
    width: 1,
    height: 36,
  },
});
