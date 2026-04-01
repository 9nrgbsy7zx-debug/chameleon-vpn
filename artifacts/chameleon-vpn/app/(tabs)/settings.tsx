import { Feather } from "@expo/vector-icons";
import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { SettingsToggle } from "@/components/SettingsToggle";
import { useColors } from "@/hooks/useColors";
import { useVpn } from "@/contexts/VpnContext";

export default function SettingsScreen() {
  const colors = useColors();
  const {
    obfuscationEnabled,
    setObfuscationEnabled,
    paddingEnabled,
    setPaddingEnabled,
    jitterEnabled,
    setJitterEnabled,
  } = useVpn();

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>ANTI-DPI PROTECTION</Text>
        <SettingsToggle
          icon="eye-off"
          title="XOR Obfuscation"
          description="Encrypt frames with per-packet SHA-256 nonces"
          value={obfuscationEnabled}
          onToggle={setObfuscationEnabled}
        />
        <SettingsToggle
          icon="maximize"
          title="Random Padding"
          description="Add 0-1024B random padding to each frame"
          value={paddingEnabled}
          onToggle={setPaddingEnabled}
        />
        <SettingsToggle
          icon="zap"
          title="Timing Jitter"
          description="Random 0-100ms delays to defeat traffic analysis"
          value={jitterEnabled}
          onToggle={setJitterEnabled}
        />
      </View>

      <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>PROTOCOL</Text>
        <View style={styles.protocolRow}>
          <View style={[styles.protocolIcon, { backgroundColor: colors.primary + "20" }]}>
            <Feather name="shield" size={20} color={colors.primary} />
          </View>
          <View style={styles.protocolInfo}>
            <Text style={[styles.protocolName, { color: colors.foreground }]}>Chameleon Core</Text>
            <Text style={[styles.protocolDesc, { color: colors.mutedForeground }]}>
              WebSocket tunnel with multi-layer obfuscation
            </Text>
          </View>
        </View>
        <View style={styles.featureList}>
          {[
            "XOR cipher with SHA-256 nonces",
            "Random padding (0-1024 bytes)",
            "Timing jitter (0-100ms)",
            "NOISE frame generation",
            "WebSocket over TLS",
            "Looks like regular HTTPS traffic",
          ].map((feature, i) => (
            <View key={i} style={styles.featureRow}>
              <Feather name="check" size={14} color={colors.primary} />
              <Text style={[styles.featureText, { color: colors.foreground }]}>{feature}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>ABOUT</Text>
        <View style={styles.aboutRow}>
          <Text style={[styles.aboutLabel, { color: colors.mutedForeground }]}>Version</Text>
          <Text style={[styles.aboutValue, { color: colors.foreground }]}>1.0.0</Text>
        </View>
        <View style={styles.aboutRow}>
          <Text style={[styles.aboutLabel, { color: colors.mutedForeground }]}>Protocol</Text>
          <Text style={[styles.aboutValue, { color: colors.foreground }]}>Chameleon Core v1</Text>
        </View>
        <View style={styles.aboutRow}>
          <Text style={[styles.aboutLabel, { color: colors.mutedForeground }]}>Transport</Text>
          <Text style={[styles.aboutValue, { color: colors.foreground }]}>WebSocket / TLS 1.3</Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingTop: 12,
    paddingBottom: 100,
    gap: 16,
  },
  section: {
    marginHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
  },
  sectionTitle: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 1,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  protocolRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    gap: 12,
  },
  protocolIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  protocolInfo: {
    flex: 1,
    gap: 2,
  },
  protocolName: {
    fontSize: 16,
    fontFamily: "Inter_700Bold",
  },
  protocolDesc: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
  featureList: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    gap: 8,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  featureText: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  aboutRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  aboutLabel: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  aboutValue: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
  },
});
