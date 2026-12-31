import React, { useId } from "react";
import { View, Text, StyleSheet } from "react-native";
import Svg, { Defs, LinearGradient, Stop, Mask, Rect, Circle, Ellipse, Path } from "react-native-svg";

export function OrvixLogo({
  variant = "gradient",
  mono = false,
  monoColor = "#FFFFFF",
  size = 36,
  textSize = 22,
  textColor = "#FFFFFF",
  style,
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const gradId = `orvixGrad${uid}`;
  const maskId = `orvixMask${uid}`;
  const useMono = mono || variant === "mono";

  const glyph = (
    <Svg width={size} height={size} viewBox="0 0 100 100" fill="none">
      <Defs>
        {!useMono && (
          <LinearGradient id={gradId} x1="10" y1="20" x2="92" y2="75" gradientUnits="userSpaceOnUse">
            <Stop offset="0%" stopColor="#0088F8" />
            <Stop offset="45%" stopColor="#2040F0" />
            <Stop offset="100%" stopColor="#7818F8" />
          </LinearGradient>
        )}
        <Mask id={maskId}>
          <Rect width="100" height="100" fill="white" />
          <Circle cx="51" cy="48" r="21" stroke="black" strokeWidth="5.6" fill="none" />
          <Ellipse
            cx="51"
            cy="48"
            rx="28"
            ry="11.5"
            transform="rotate(-38 51 48)"
            stroke="black"
            strokeWidth="5.2"
            fill="none"
          />
          <Circle cx="59" cy="56" r="8.2" fill="white" />
          <Circle cx="59" cy="56" r="5" fill="black" />
        </Mask>
      </Defs>
      <Path
        d="M50 8H52C74.5 8 92 24.5 92 47V49C92 71.5 74.5 88 52 88H49C41.5 88 34.8 86.2 29 83.2L15.2 88.2C12.3 89.2 9.8 86.6 10.9 83.7L16.5 70C12.8 63.8 10 56.6 10 49V47C10 24.5 27.5 8 50 8Z"
        fill={useMono ? monoColor : `url(#${gradId})`}
        mask={`url(#${maskId})`}
      />
    </Svg>
  );

  const wordmark = (
    <Text style={[styles.wordmark, { fontSize: textSize, color: textColor }]}>Orvix</Text>
  );

  if (variant === "wordmark") {
    return <View style={style}>{wordmark}</View>;
  }

  if (variant === "full") {
    return (
      <View style={[styles.row, style]}>
        {glyph}
        {wordmark}
      </View>
    );
  }

  return <View style={style}>{glyph}</View>;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  wordmark: {
    fontWeight: "700",
    letterSpacing: -0.6,
  },
});
