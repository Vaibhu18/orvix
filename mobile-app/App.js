import React, { useEffect } from "react";
import { View, StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useAuthStore } from "./src/store/useAuthStore";
import { useUIStore, useColors } from "./src/store/useUIStore";
import { RootNavigator } from "./src/navigation/RootNavigator";
import { ToastContainer } from "./src/components/common/ToastContainer";

function AppRoot() {
  const colors = useColors();
  const hydrateTheme = useUIStore((s) => s.hydrateTheme);
  const checkAuth = useAuthStore((s) => s.checkAuth);

  useEffect(() => {
    hydrateTheme();
    checkAuth();
  }, []);

  return (
    <View style={[styles.root, { backgroundColor: colors.appBg }]}>
      <StatusBar style={colors.statusBarStyle} />
      <RootNavigator />
      <ToastContainer />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppRoot />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
