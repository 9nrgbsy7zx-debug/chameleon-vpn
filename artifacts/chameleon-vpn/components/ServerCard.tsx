import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useColors } from "@/hooks/useColors";
import { ServerInfo } from "@/contexts/VpnContext";

interface ServerCardProps {
  server: ServerInfo;
  isSelected: boolean;
  onPress: () => void;
}

function getPingColor(ping: number): string {
  if (ping < 50) return "#00E59B";
  if (ping < 100) return "#FFA500";
  return "#F85149";
}

function getLoadColor(load: number): string {
  if (load < 40) return "#00E59B";
  if (load < 70) return "#FFA500";
  return "#F85149";
}

export function ServerCard({ server, isSelected, onPress }: ServerCardProps) {
  const colors = useColors();

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPress();
  };

  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: isSelected ? colors.primary + "15" : colors.card,
          borderColor: isSelected ? colors.primary : colors.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text style={styles.flag}>{server.flag}</Text>
      <View style={styles.info}>
        <Text style={[styles.name, { color: colors.foreground }]}>{server.name}</Text>
        <Text style={[styles.city, { color: colors.mutedForeground }]}>{server.city}</Text>
      </View>
      <View style={styles.stats}>
        <View style={styles.statRow}>
          <Feather name="activity" size={12} color={getPingColor(server.ping)} />
          <Text style={[styles.statValue, { color: getPingColor(server.ping) }]}>{server.ping}ms</Text>
        </View>
        <View style={styles.statRow}>
          <View style={[styles.loadDot, { backgroundColor: getLoadColor(server.load) }]} />
          <Text style={[styles.statValue, { color: colors.mutedForeground }]}>{server.load}%</Text>
        </View>
      </View>
      {isSelected && (
        <Feather name="check-circle" size={20} color={colors.primary} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    marginHorizontal: 16,
    marginBottom: 8,
    gap: 12,
  },
  flag: {
    fontSize: 28,
  },
  info: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  city: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
  stats: {
    alignItems: "flex-end",
    gap: 4,
  },
  statRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  statValue: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  loadDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
