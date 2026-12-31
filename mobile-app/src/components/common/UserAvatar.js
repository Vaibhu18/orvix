import React from "react";
import { View, Image, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getInitials } from "../../lib/formatters";
import { useColors } from "../../store/useUIStore";

const SIZES = {
  xs: 28,
  sm: 36,
  md: 42,
  lg: 50,
  xl: 64,
  "2xl": 112,
};

export function UserAvatar({
  src,
  name = "",
  isGroup = false,
  size = "md",
  showOnline = false,
  isOnline = false,
  style,
}) {
  const colors = useColors();
  const dim = typeof size === "number" ? size : SIZES[size] || SIZES.md;
  const fontSize = Math.max(11, Math.round(dim * 0.36));
  const dotSize = Math.max(10, Math.round(dim * 0.24));

  return (
    <View style={[{ width: dim, height: dim }, style]}>
      {src ? (
        <Image
          source={{ uri: src }}
          style={{
            width: dim,
            height: dim,
            borderRadius: dim / 2,
            backgroundColor: colors.search,
          }}
        />
      ) : (
        <View
          style={[
            styles.fallback,
            {
              width: dim,
              height: dim,
              borderRadius: dim / 2,
              backgroundColor: isGroup ? colors.purpleDark : colors.primary,
            },
          ]}
        >
          {isGroup ? (
            <Ionicons name="people" size={Math.round(dim * 0.48)} color="#FFFFFF" />
          ) : (
            <Text style={[styles.initials, { fontSize }]}>{getInitials(name)}</Text>
          )}
        </View>
      )}

      {showOnline && isOnline && (
        <View
          style={[
            styles.onlineDot,
            {
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize / 2,
              borderColor: colors.panel,
            },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  initials: {
    color: "#FFFFFF",
    fontWeight: "600",
  },
  onlineDot: {
    position: "absolute",
    bottom: 0,
    right: 0,
    backgroundColor: "#22c55e",
    borderWidth: 2,
  },
});
