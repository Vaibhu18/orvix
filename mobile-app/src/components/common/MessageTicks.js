import React from "react";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "../../store/useUIStore";

export function MessageTicks({ message, size = 15 }) {
  const colors = useColors();
  if (!message) return null;

  if (message.status === "sending") {
    return <Ionicons name="time-outline" size={size - 2} color={colors.bubbleMeta} />;
  }

  const readByCount = message.readBy?.length || 0;
  const deliveredCount = message.deliveredTo?.length || 0;

  if (message.status === "read" || readByCount > 0) {
    return <Ionicons name="checkmark-done" size={size} color={colors.blueTick} />;
  }

  if (message.status === "delivered" || deliveredCount > 0) {
    return <Ionicons name="checkmark-done" size={size} color={colors.bubbleMeta} />;
  }

  return <Ionicons name="checkmark" size={size} color={colors.bubbleMeta} />;
}
