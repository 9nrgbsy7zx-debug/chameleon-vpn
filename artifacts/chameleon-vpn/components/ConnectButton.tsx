import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";

import { useColors } from "@/hooks/useColors";
import { ConnectionStatus, useVpn } from "@/contexts/VpnContext";

const SIZE = 180;
const RING_SIZE = SIZE + 30;

function getStatusLabel(status: ConnectionStatus): string {
  switch (status) {
    case "disconnected": return "Tap to Connect";
    case "connecting": return "Connecting...";
    case "connected": return "Connected";
    case "disconnecting": return "Disconnecting...";
  }
}

export function ConnectButton() {
  const colors = useColors();
  const { status, connect, disconnect } = useVpn();
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;

  const isConnected = status === "connected";
  const isTransitioning = status === "connecting" || status === "disconnecting";

  const pulseLoop = useRef<Animated.CompositeAnimation | null>(null);
  const rotateLoop = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    if (isTransitioning) {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.08, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        ])
      );
      const rotate = Animated.loop(
        Animated.timing(rotateAnim, { toValue: 1, duration: 2000, easing: Easing.linear, useNativeDriver: true })
      );
      pulseLoop.current = pulse;
      rotateLoop.current = rotate;
      pulse.start();
      rotate.start();
    } else {
      pulseLoop.current?.stop();
      rotateLoop.current?.stop();
      pulseLoop.current = null;
      rotateLoop.current = null;
      pulseAnim.setValue(1);
      rotateAnim.setValue(0);
    }
    return () => {
      pulseLoop.current?.stop();
      rotateLoop.current?.stop();
    };
  }, [isTransitioning, pulseAnim, rotateAnim]);

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (status === "disconnected") connect();
    else if (status === "connected") disconnect();
  };

  const buttonColor = isConnected ? colors.primary : isTransitioning ? "#FFA500" : colors.border;
  const ringColor = isConnected ? colors.primary + "40" : isTransitioning ? "#FFA50040" : colors.border + "20";

  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  return (
    <View style={styles.wrapper}>
      <Animated.View
        style={[
          styles.ring,
          {
            borderColor: ringColor,
            transform: [{ scale: pulseAnim }],
          },
        ]}
      />
      {isTransitioning && (
        <Animated.View
          style={[
            styles.spinnerRing,
            {
              borderColor: "transparent",
              borderTopColor: "#FFA500",
              transform: [{ rotate: spin }],
            },
          ]}
        />
      )}
      <Pressable
        onPress={handlePress}
        disabled={isTransitioning}
        style={({ pressed }) => [
          styles.button,
          {
            backgroundColor: buttonColor,
            opacity: pressed ? 0.85 : 1,
            transform: [{ scale: pressed ? 0.95 : 1 }],
          },
        ]}
      >
        <Feather
          name={isConnected ? "shield" : "power"}
          size={48}
          color={isConnected ? colors.primaryForeground : "#E8E8E8"}
        />
      </Pressable>
      <Text style={[styles.statusText, { color: isConnected ? colors.primary : colors.mutedForeground }]}>
        {getStatusLabel(status)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 24,
  },
  ring: {
    position: "absolute",
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: 2,
  },
  spinnerRing: {
    position: "absolute",
    width: RING_SIZE + 10,
    height: RING_SIZE + 10,
    borderRadius: (RING_SIZE + 10) / 2,
    borderWidth: 3,
  },
  button: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  statusText: {
    marginTop: 20,
    fontSize: 16,
    fontFamily: "Inter_500Medium",
  },
});
