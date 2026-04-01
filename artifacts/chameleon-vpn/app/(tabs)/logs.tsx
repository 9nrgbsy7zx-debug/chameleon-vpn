import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import { FlatList, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { useColors } from "@/hooks/useColors";
import { LogEntry, useVpn } from "@/contexts/VpnContext";

const LEVEL_COLORS: Record<string, string> = {
  info: "#4A9EFF",
  warn: "#FFA500",
  error: "#F85149",
  debug: "#7B8794",
};

function formatTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function LogItem({ item }: { item: LogEntry }) {
  const colors = useColors();
  const levelColor = LEVEL_COLORS[item.level] || colors.mutedForeground;

  return (
    <View style={[styles.logRow, { borderBottomColor: colors.border }]}>
      <Text style={[styles.logTime, { color: colors.mutedForeground }]}>{formatTime(item.time)}</Text>
      <View style={[styles.levelBadge, { backgroundColor: levelColor + "20" }]}>
        <Text style={[styles.levelText, { color: levelColor }]}>{item.level.toUpperCase()}</Text>
      </View>
      <Text style={[styles.logMessage, { color: colors.foreground }]} numberOfLines={3}>
        {item.message}
      </Text>
    </View>
  );
}

export default function LogsScreen() {
  const colors = useColors();
  const { logs, clearLogs, sendTestData, status } = useVpn();
  const [testInput, setTestInput] = useState("");

  const handleSendTest = () => {
    if (!testInput.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    sendTestData(testInput.trim());
    setTestInput("");
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {status === "connected" && (
        <View style={[styles.testRow, { borderBottomColor: colors.border }]}>
          <TextInput
            style={[styles.testInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.card }]}
            value={testInput}
            onChangeText={setTestInput}
            placeholder="Send test data..."
            placeholderTextColor={colors.mutedForeground}
            onSubmitEditing={handleSendTest}
          />
          <Pressable
            onPress={handleSendTest}
            style={[styles.sendBtn, { backgroundColor: colors.primary }]}
          >
            <Feather name="send" size={16} color={colors.primaryForeground} />
          </Pressable>
        </View>
      )}

      <View style={styles.headerRow}>
        <Text style={[styles.headerText, { color: colors.mutedForeground }]}>
          {logs.length} log entries
        </Text>
        <Pressable onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); clearLogs(); }}>
          <Text style={[styles.clearBtn, { color: colors.destructive }]}>Clear</Text>
        </Pressable>
      </View>

      <FlatList
        data={logs}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <LogItem item={item} />}
        contentContainerStyle={styles.list}
        scrollEnabled={logs.length > 0}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Feather name="terminal" size={40} color={colors.border} />
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              No logs yet. Connect to see engine activity.
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  testRow: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  testInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === "web" ? 8 : 10,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  headerText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  clearBtn: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  list: { paddingBottom: 100 },
  logRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 6,
  },
  logTime: { fontSize: 11, fontFamily: "Inter_500Medium", width: 55 },
  levelBadge: { paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 },
  levelText: { fontSize: 9, fontFamily: "Inter_700Bold" },
  logMessage: { fontSize: 12, fontFamily: "Inter_400Regular", flex: 1 },
  empty: { alignItems: "center", justifyContent: "center", paddingTop: 80, gap: 12 },
  emptyText: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center", paddingHorizontal: 40 },
});
