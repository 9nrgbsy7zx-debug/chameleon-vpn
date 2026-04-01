import React from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";

import { ServerCard } from "@/components/ServerCard";
import { useColors } from "@/hooks/useColors";
import { SERVERS, useVpn } from "@/contexts/VpnContext";

export default function ServersScreen() {
  const colors = useColors();
  const { selectedServer, setSelectedServer, status } = useVpn();
  const isConnected = status === "connected" || status === "connecting";

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {isConnected && (
        <View style={[styles.warning, { backgroundColor: colors.destructive + "15", borderColor: colors.destructive + "40" }]}>
          <Text style={[styles.warningText, { color: colors.destructive }]}>
            Disconnect before switching servers
          </Text>
        </View>
      )}
      <FlatList
        data={SERVERS}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <ServerCard
            server={item}
            isSelected={selectedServer?.id === item.id}
            onPress={() => {
              if (!isConnected) setSelectedServer(item);
            }}
          />
        )}
        scrollEnabled={SERVERS.length > 0}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  warning: {
    marginHorizontal: 16,
    marginTop: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
  },
  warningText: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
  },
  list: {
    paddingTop: 12,
    paddingBottom: 100,
  },
});
