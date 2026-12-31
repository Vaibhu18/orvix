import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";

const TOKEN_KEY = "orvix_auth_token";
const THEME_KEY = "orvix_theme";

export async function getAuthToken() {
  try {
    if (Platform.OS === "web") {
      return await AsyncStorage.getItem(TOKEN_KEY);
    }
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return await AsyncStorage.getItem(TOKEN_KEY);
  }
}

export async function setAuthToken(token) {
  try {
    if (Platform.OS === "web") {
      await AsyncStorage.setItem(TOKEN_KEY, token);
      return;
    }
    await SecureStore.setItemAsync(TOKEN_KEY, token);
  } catch {
    await AsyncStorage.setItem(TOKEN_KEY, token);
  }
}

export async function clearAuthToken() {
  try {
    if (Platform.OS === "web") {
      await AsyncStorage.removeItem(TOKEN_KEY);
      return;
    }
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    await AsyncStorage.removeItem(TOKEN_KEY);
  }
}

export async function getSavedTheme() {
  try {
    const val = await AsyncStorage.getItem(THEME_KEY);
    if (val === "light" || val === "dark") return val;
    return "dark";
  } catch {
    return "dark";
  }
}

export async function saveTheme(theme) {
  try {
    await AsyncStorage.setItem(THEME_KEY, theme);
  } catch {
    // non-fatal
  }
}
