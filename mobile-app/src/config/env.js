import { Platform } from "react-native";
import Constants from "expo-constants";

function getDevHost() {
  const hostUri =
    Constants.expoConfig?.hostUri ||
    Constants.manifest2?.extra?.expoGo?.debuggerHost ||
    Constants.manifest?.debuggerHost ||
    "";
  if (!hostUri) return null;
  const host = hostUri.split(":")[0];
  return host && host !== "localhost" && host !== "127.0.0.1" ? host : null;
}

function getDefaultBaseUrl() {
  const devHost = getDevHost();
  if (devHost) {
    return `http://${devHost}:5000`;
  }
  if (Platform.OS === "android") {
    // Android emulator alias to host machine localhost
    return "http://10.0.2.2:5000";
  }
  return "http://localhost:5000";
}

const DEFAULT_BASE_URL = getDefaultBaseUrl();

export const ENV = {
  apiUrl: process.env.EXPO_PUBLIC_API_URL || `${DEFAULT_BASE_URL}/api`,
  socketUrl: process.env.EXPO_PUBLIC_SOCKET_URL || DEFAULT_BASE_URL,
  googleExpoClientId: process.env.EXPO_PUBLIC_GOOGLE_EXPO_CLIENT_ID || "",
  googleIosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || "",
  googleAndroidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || "",
  googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "",
  stunUrls: process.env.EXPO_PUBLIC_STUN_URLS || "stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302",
  turnUrl: process.env.EXPO_PUBLIC_TURN_URL || "",
  turnUsername: process.env.EXPO_PUBLIC_TURN_USERNAME || "",
  turnCredential: process.env.EXPO_PUBLIC_TURN_CREDENTIAL || "",
};

export const hasGoogleAuthConfigured = Boolean(
  ENV.googleWebClientId ||
    ENV.googleExpoClientId ||
    ENV.googleIosClientId ||
    ENV.googleAndroidClientId
);
