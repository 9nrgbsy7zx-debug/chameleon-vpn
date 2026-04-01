import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ConnectButton } from "@/components/ConnectButton";
import { StatsBar } from "@/components/StatsBar";
import { useColors } from "@/hooks/useColors";
import { useVpn } from "@/contexts/VpnContext";

export default function HomeScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { selectedServer, status, obfuscationEnabled, paddingEnabled, jitterEnabled } = useVpn();

  const activeFeatures = [obfuscationEnabled, paddingEnabled, jitterEnabled].filter(Boolean).length;
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 8 }]}>
        <Text style={[styles.logo, { color: colors.primary }]}>Chameleon</Text>
        <View style={[styles.protocolBadge, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={[styles.dot, { backgroundColor: colors.primary }]} />
          <Text style={[styles.protocolText, { color: colors.mutedForeground }]}>
            Chameleon Core
          </Text>
        </View>
      </View>

      <View style={styles.centerContent}>
        <ConnectButton />
      </View>

      {status === "connected" && <StatsBar />}

      <Pressable
        onPress={() => router.push("/(tabs)/servers")}
        style={[styles.serverRow, { backgroundColor: colors.card, borderColor: colors.border }]}
      >
        <Text style={styles.serverFlag}>{selectedServer?.flag || "🌍"}</Text>
        <View style={styles.serverInfo}>
          <Text style={[styles.serverName, { color: colors.foreground }]}>
            {selectedServer?.name || "Select Server"}
          </Text>
          <Text style={[styles.serverCity, { color: colors.mutedForeground }]}>
            {selectedServer?.city || "Tap to choose"}
          </Text>
        </View>
        <Feather name="chevron-right" size={20} color={colors.mutedForeground} />
      </Pressable>

      <View style={[styles.featuresRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Feather name="shield" size={16} color={colors.primary} />
        <Text style={[styles.featuresText, { color: colors.mutedForeground }]}>
          {activeFeatures}/3 anti-DPI features active
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  logo: {
    fontSize: 22,
    fontFamily: "Inter_700Bold",
  },
  protocolBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  protocolText: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  centerContent: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  serverRow: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 20,
    marginTop: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    gap: 12,
  },
  serverFlag: {
    fontSize: 24,
  },
  serverInfo: {
    flex: 1,
    gap: 2,
  },
  serverName: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  serverCity: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },
  featuresRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginHorizontal: 20,
    marginTop: 8,
    marginBottom: Platform.OS === "web" ? 100 : 90,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  featuresText: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
});
