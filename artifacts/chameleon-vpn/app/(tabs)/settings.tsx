import { Feather } from "@expo/vector-icons";
import React, { useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { SettingsToggle } from "@/components/SettingsToggle";
import { useColors } from "@/hooks/useColors";
import { useVpn } from "@/contexts/VpnContext";

export default function SettingsScreen() {
  const colors = useColors();
  const {
    obfuscationEnabled, setObfuscationEnabled,
    paddingEnabled, setPaddingEnabled,
    jitterEnabled, setJitterEnabled,
    noiseEnabled, setNoiseEnabled,
    tunnelKey, setTunnelKey,
    customServerUrl, setCustomServerUrl,
    status,
  } = useVpn();

  const [keyVisible, setKeyVisible] = useState(false);
  const isConnected = status === "connected" || status === "connecting" || status === "authenticating";

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>SERVER CONNECTION</Text>
        <View style={styles.inputRow}>
          <Text style={[styles.inputLabel, { color: colors.foreground }]}>Tunnel Key</Text>
          <View style={styles.keyRow}>
            <TextInput
              style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background, flex: 1 }]}
              value={tunnelKey}
              onChangeText={setTunnelKey}
              placeholder="Enter tunnel key..."
              placeholderTextColor={colors.mutedForeground}
              secureTextEntry={!keyVisible}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!isConnected}
            />
            <Pressable onPress={() => setKeyVisible(!keyVisible)} style={[styles.eyeBtn, { borderColor: colors.border }]}>
              <Feather name={keyVisible ? "eye" : "eye-off"} size={18} color={colors.mutedForeground} />
            </Pressable>
          </View>
        </View>
        <View style={styles.inputRow}>
          <Text style={[styles.inputLabel, { color: colors.foreground }]}>Server URL</Text>
          <TextInput
            style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            value={customServerUrl}
            onChangeText={setCustomServerUrl}
            placeholder="wss://your-server.com/api/tunnel/ws"
            placeholderTextColor={colors.mutedForeground}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            editable={!isConnected}
          />
          <Text style={[styles.inputHint, { color: colors.mutedForeground }]}>
            WebSocket endpoint of your Chameleon server
          </Text>
        </View>
      </View>

      <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>ANTI-DPI PROTECTION</Text>
        <View style={[styles.fixedRow, { borderBottomColor: colors.border }]}>
          <View style={[styles.fixedIconWrap, { backgroundColor: colors.primary + "20" }]}>
            <Feather name="lock" size={18} color={colors.primary} />
          </View>
          <View style={styles.fixedTextWrap}>
            <Text style={[styles.fixedTitle, { color: colors.foreground }]}>XOR Obfuscation</Text>
            <Text style={[styles.fixedDesc, { color: colors.mutedForeground }]}>Always on — required by protocol</Text>
          </View>
          <View style={[styles.fixedBadge, { backgroundColor: colors.primary + "20" }]}>
            <Text style={[styles.fixedBadgeText, { color: colors.primary }]}>REQUIRED</Text>
          </View>
        </View>
        <SettingsToggle
          icon="maximize"
          title="Random Padding"
          description="0-1024 random bytes per frame"
          value={paddingEnabled}
          onToggle={setPaddingEnabled}
        />
        <SettingsToggle
          icon="zap"
          title="Timing Jitter"
          description="0-100ms random delays per frame"
          value={jitterEnabled}
          onToggle={setJitterEnabled}
        />
        <SettingsToggle
          icon="radio"
          title="Noise Frames"
          description="Generate fake NOISE frames to mask traffic"
          value={noiseEnabled}
          onToggle={setNoiseEnabled}
        />
      </View>

      <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>CHAMELEON CORE ENGINE</Text>
        <View style={styles.protocolRow}>
          <View style={[styles.protocolIcon, { backgroundColor: colors.primary + "20" }]}>
            <Feather name="cpu" size={20} color={colors.primary} />
          </View>
          <View style={styles.protocolInfo}>
            <Text style={[styles.protocolName, { color: colors.foreground }]}>Chameleon Core v1</Text>
            <Text style={[styles.protocolDesc, { color: colors.mutedForeground }]}>
              WebSocket tunnel with multi-layer obfuscation
            </Text>
          </View>
        </View>
        <View style={styles.featureList}>
          {[
            { text: "XOR cipher with SHA-256 nonces", icon: "lock" as const },
            { text: "Random padding (0-1024 bytes)", icon: "maximize" as const },
            { text: "Timing jitter (0-100ms)", icon: "zap" as const },
            { text: "NOISE frame generation", icon: "radio" as const },
            { text: "WebSocket over TLS 1.3", icon: "shield" as const },
            { text: "PING/PONG keepalive", icon: "activity" as const },
            { text: "Auto-reconnect (3 attempts)", icon: "refresh-cw" as const },
            { text: "Looks like regular HTTPS", icon: "globe" as const },
          ].map((feature, i) => (
            <View key={i} style={styles.featureRow}>
              <Feather name={feature.icon} size={13} color={colors.primary} />
              <Text style={[styles.featureText, { color: colors.foreground }]}>{feature.text}</Text>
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
          <Text style={[styles.aboutLabel, { color: colors.mutedForeground }]}>Engine</Text>
          <Text style={[styles.aboutValue, { color: colors.foreground }]}>ChameleonEngine</Text>
        </View>
        <View style={styles.aboutRow}>
          <Text style={[styles.aboutLabel, { color: colors.mutedForeground }]}>Frame Types</Text>
          <Text style={[styles.aboutValue, { color: colors.foreground }]}>AUTH, DATA, PING, NOISE, CLOSE</Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingTop: 12, paddingBottom: 100, gap: 16 },
  section: { marginHorizontal: 16, borderRadius: 12, borderWidth: 1, overflow: "hidden" },
  sectionTitle: { fontSize: 12, fontFamily: "Inter_600SemiBold", letterSpacing: 1, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
  inputRow: { paddingHorizontal: 16, paddingVertical: 8 },
  inputLabel: { fontSize: 14, fontFamily: "Inter_600SemiBold", marginBottom: 6 },
  keyRow: { flexDirection: "row", gap: 8 },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: Platform.OS === "web" ? 10 : 12, fontSize: 14, fontFamily: "Inter_400Regular" },
  inputHint: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 4 },
  eyeBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: 8 },
  protocolRow: { flexDirection: "row", alignItems: "center", padding: 16, gap: 12 },
  protocolIcon: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  protocolInfo: { flex: 1, gap: 2 },
  protocolName: { fontSize: 16, fontFamily: "Inter_700Bold" },
  protocolDesc: { fontSize: 13, fontFamily: "Inter_400Regular" },
  featureList: { paddingHorizontal: 16, paddingBottom: 14, gap: 8 },
  featureRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  featureText: { fontSize: 14, fontFamily: "Inter_400Regular" },
  aboutRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12 },
  aboutLabel: { fontSize: 14, fontFamily: "Inter_400Regular" },
  aboutValue: { fontSize: 14, fontFamily: "Inter_500Medium", flexShrink: 1 },
  fixedRow: { flexDirection: "row", alignItems: "center", paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: 1, gap: 12 },
  fixedIconWrap: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  fixedTextWrap: { flex: 1, gap: 2 },
  fixedTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  fixedDesc: { fontSize: 12, fontFamily: "Inter_400Regular" },
  fixedBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  fixedBadgeText: { fontSize: 10, fontFamily: "Inter_700Bold" },
});
