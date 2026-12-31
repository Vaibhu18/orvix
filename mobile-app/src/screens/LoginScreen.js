import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import * as WebBrowser from "expo-web-browser";
import * as Crypto from "expo-crypto";
import * as Google from "expo-auth-session/providers/google";
import { makeRedirectUri } from "expo-auth-session";
import { Ionicons } from "@expo/vector-icons";
import { ENV } from "../config/env";
import { api } from "../services/api";
import { useAuthStore } from "../store/useAuthStore";
import { useUIStore, useColors } from "../store/useUIStore";
import { toast } from "../store/useToastStore";
import { OrvixLogo } from "../components/common/OrvixLogo";

WebBrowser.maybeCompleteAuthSession();

const FEATURES = [
  "1-to-1 & Group chats with typing, presence & read receipts",
  "View-once photos/videos, reactions, replies & message editing",
  "24-hour Status stories with viewer lists & auto-expiry",
  "Call history logs synced with the Orvix web app",
];

function parseCallbackParams(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return {
      token: parsed.searchParams.get("token") || "",
      error: parsed.searchParams.get("error") || "",
    };
  } catch {
    const tokenMatch = rawUrl.match(/[?&#]token=([^&#]+)/);
    const errorMatch = rawUrl.match(/[?&#]error=([^&#]+)/);
    return {
      token: tokenMatch ? decodeURIComponent(tokenMatch[1]) : "",
      error: errorMatch ? decodeURIComponent(errorMatch[1]) : "",
    };
  }
}

function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function MobileGoogleRelayButton({ onSuccessToken, onError }) {
  const [busy, setBusy] = useState(false);

  const claimOnce = async (pollSecret) => {
    try {
      const res = await api.post("/auth/google/mobile/claim", { pollSecret });
      if (res.status === 200 && res.data?.token) {
        return { token: res.data.token };
      }
      if (res.status === 200 && res.data?.error) {
        return { error: res.data.error };
      }
      return { pending: true };
    } catch {
      return { pending: true };
    }
  };

  const handlePress = async () => {
    setBusy(true);
    let pollTimer = null;
    let completed = false;

    const finishWithToken = async (token) => {
      if (completed) return;
      completed = true;
      if (pollTimer) clearInterval(pollTimer);
      try {
        WebBrowser.dismissBrowser();
      } catch {
        // Android may not support dismissBrowser
      }
      await onSuccessToken(token);
    };

    try {
      const rawBytes = await Crypto.getRandomBytesAsync(32);
      const pollSecret = bytesToHex(rawBytes);
      const claimKey = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        pollSecret
      );

      const returnUrl = makeRedirectUri({ path: "auth" });
      const baseApi = ENV.apiUrl.replace(/\/+$/, "");
      const startUrl = `${baseApi}/auth/google/mobile/start?returnUrl=${encodeURIComponent(
        returnUrl
      )}&claimKey=${encodeURIComponent(claimKey)}`;

      // Poll in the background so login succeeds even if Chrome blocks the deep-link redirect
      pollTimer = setInterval(async () => {
        if (completed) return;
        const claimed = await claimOnce(pollSecret);
        if (claimed.token) {
          await finishWithToken(claimed.token);
        } else if (claimed.error && !completed) {
          completed = true;
          clearInterval(pollTimer);
          onError(new Error(claimed.error));
        }
      }, 1500);

      const result = await WebBrowser.openAuthSessionAsync(startUrl, returnUrl);

      if (completed) return;

      if (result.type === "success" && result.url) {
        const { token, error } = parseCallbackParams(result.url);
        if (error) {
          completed = true;
          onError(new Error(error));
          return;
        }
        if (token) {
          await finishWithToken(token);
          return;
        }
      }

      // If browser was closed/dismissed after sign-in, check one final time for the token
      const finalCheck = await claimOnce(pollSecret);
      if (finalCheck.token) {
        await finishWithToken(finalCheck.token);
      } else if (finalCheck.error) {
        completed = true;
        onError(new Error(finalCheck.error));
      }
    } catch (err) {
      if (!completed) onError(err);
    } finally {
      if (pollTimer) clearInterval(pollTimer);
      setBusy(false);
    }
  };

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      disabled={busy}
      onPress={handlePress}
      style={[styles.googleBtn, busy && { opacity: 0.65 }]}
    >
      {busy ? (
        <ActivityIndicator size="small" color="#111b21" />
      ) : (
        <Ionicons name="logo-google" size={20} color="#4285F4" />
      )}
      <Text style={styles.googleBtnText}>
        {busy ? "Signing you in..." : "Continue with Google"}
      </Text>
    </TouchableOpacity>
  );
}

function WebGoogleAuthButton({ onSuccess, onError }) {
  const [busy, setBusy] = useState(false);

  const [request, response, promptAsync] = Google.useAuthRequest({
    webClientId: ENV.googleWebClientId || undefined,
    redirectUri: makeRedirectUri(),
  });

  useEffect(() => {
    if (!response) return;
    if (response.type === "success") {
      const accessToken = response.authentication?.accessToken || response.params?.access_token;
      const idToken = response.authentication?.idToken || response.params?.id_token;
      if (accessToken || idToken) {
        setBusy(true);
        onSuccess({ accessToken, credential: idToken })
          .catch((err) => onError(err))
          .finally(() => setBusy(false));
      } else {
        onError(new Error("Google did not return an access or ID token."));
      }
    } else if (response.type === "error") {
      onError(response.error || new Error("Google sign-in failed."));
    }
  }, [response]);

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      disabled={!request || busy}
      onPress={() => promptAsync()}
      style={[styles.googleBtn, (!request || busy) && { opacity: 0.65 }]}
    >
      {busy ? (
        <ActivityIndicator size="small" color="#111b21" />
      ) : (
        <Ionicons name="logo-google" size={20} color="#4285F4" />
      )}
      <Text style={styles.googleBtnText}>
        {busy ? "Signing you in..." : "Continue with Google"}
      </Text>
    </TouchableOpacity>
  );
}

export function LoginScreen() {
  const loginWithGoogle = useAuthStore((s) => s.loginWithGoogle);
  const loginWithToken = useAuthStore((s) => s.loginWithToken);
  const theme = useUIStore((s) => s.theme);
  const toggleTheme = useUIStore((s) => s.toggleTheme);
  const colors = useColors();
  const [errorMsg, setErrorMsg] = useState("");
  const isWeb = Platform.OS === "web";
  const canUseWebAuth = isWeb && Boolean(ENV.googleWebClientId);

  const handleSuccess = async ({ accessToken, credential }) => {
    setErrorMsg("");
    await loginWithGoogle({ accessToken, credential });
    toast.success("Welcome to Orvix!");
  };

  const handleSuccessToken = async (token) => {
    setErrorMsg("");
    await loginWithToken(token);
    toast.success("Welcome to Orvix!");
  };

  const handleError = (err) => {
    const msg =
      err?.userMessage ||
      err?.message ||
      "Google sign-in failed. Please verify your Google Client IDs and backend connection.";
    setErrorMsg(msg);
    toast.error(msg);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.appBg }]}>
      <ScrollView contentContainerStyle={styles.scrollContent} bounces={false}>
        <LinearGradient
          colors={colors.gradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <SafeAreaView edges={["top"]}>
            <View style={styles.heroHeader}>
              <OrvixLogo variant="full" mono monoColor="#FFFFFF" size={32} textSize={21} />
              <TouchableOpacity
                onPress={toggleTheme}
                activeOpacity={0.8}
                style={styles.themePill}
              >
                <Ionicons
                  name={theme === "dark" ? "sunny-outline" : "moon-outline"}
                  size={16}
                  color="#FFFFFF"
                />
                <Text style={styles.themePillText}>
                  {theme === "dark" ? "Light" : "Dark"}
                </Text>
              </TouchableOpacity>
            </View>
          </SafeAreaView>
        </LinearGradient>

        <View
          style={[
            styles.card,
            { backgroundColor: colors.panel, borderColor: colors.border },
          ]}
        >
          <View
            style={[
              styles.authBox,
              { backgroundColor: colors.header, borderColor: colors.border },
            ]}
          >
            <OrvixLogo size={64} />
            <Text style={[styles.authTitle, { color: colors.text }]}>
              Sign in to get started
            </Text>
            <Text style={[styles.authSubtitle, { color: colors.textSecondary }]}>
              Continue securely with your Google account. Your profile is created automatically
              on first login.
            </Text>

            {isWeb ? (
              canUseWebAuth ? (
                <WebGoogleAuthButton onSuccess={handleSuccess} onError={handleError} />
              ) : (
                <View style={styles.warnBox}>
                  <Text style={[styles.warnTitle, { color: theme === "dark" ? "#fbbf24" : "#92400e" }]}>
                    Google Web Client ID not configured
                  </Text>
                  <Text style={[styles.warnText, { color: theme === "dark" ? "#fde68a" : "#78350f" }]}>
                    Set EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in mobile-app/.env and restart Expo.
                  </Text>
                </View>
              )
            ) : (
              <MobileGoogleRelayButton
                onSuccessToken={handleSuccessToken}
                onError={handleError}
              />
            )}

            {errorMsg ? (
              <Text style={[styles.errorText, { color: colors.dangerColor }]}>
                {errorMsg}
              </Text>
            ) : null}

            <View style={styles.secureRow}>
              <Ionicons name="lock-closed-outline" size={14} color={colors.textSecondary} />
              <Text style={[styles.secureText, { color: colors.textSecondary }]}>
                Your personal messages are protected in transit
              </Text>
            </View>
          </View>

          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Orvix on Mobile
          </Text>
          <Text style={[styles.sectionDesc, { color: colors.textSecondary }]}>
            Fast, real-time messaging connected directly to your Orvix backend.
          </Text>

          <View style={styles.featureList}>
            {FEATURES.map((item) => (
              <View key={item} style={styles.featureItem}>
                <Ionicons
                  name="checkmark-circle-outline"
                  size={19}
                  color={colors.primary}
                  style={{ marginTop: 1 }}
                />
                <Text style={[styles.featureText, { color: colors.textSecondary }]}>
                  {item}
                </Text>
              </View>
            ))}
          </View>

          <View
            style={[
              styles.serverInfo,
              { backgroundColor: colors.search, borderColor: colors.border },
            ]}
          >
            <Ionicons name="server-outline" size={15} color={colors.textSecondary} />
            <Text style={[styles.serverText, { color: colors.textSecondary }]} numberOfLines={1}>
              API: {ENV.apiUrl}
            </Text>
          </View>
        </View>

        <SafeAreaView edges={["bottom"]}>
          <Text style={[styles.footer, { color: colors.textSecondary }]}>
            Powered by <Text style={{ color: colors.primary, fontWeight: "700" }}>vcode.dev</Text>
          </Text>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  hero: {
    height: 170,
    paddingHorizontal: 18,
  },
  heroHeader: {
    paddingTop: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  themePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.18)",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  themePillText: {
    color: "#FFFFFF",
    fontSize: 12.5,
    fontWeight: "600",
  },
  card: {
    marginTop: -68,
    marginHorizontal: 16,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    shadowColor: "#000",
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  authBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 22,
    alignItems: "center",
    marginBottom: 22,
  },
  authTitle: {
    fontSize: 19,
    fontWeight: "600",
    marginTop: 14,
  },
  authSubtitle: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: "center",
    marginTop: 6,
    marginBottom: 18,
  },
  googleBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    width: "100%",
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    paddingVertical: 13,
    paddingHorizontal: 20,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  googleBtnText: {
    color: "#111b21",
    fontSize: 15,
    fontWeight: "600",
  },
  warnBox: {
    width: "100%",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.45)",
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    padding: 12,
  },
  warnTitle: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  warnText: {
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 4,
  },
  errorText: {
    fontSize: 12,
    marginTop: 10,
    textAlign: "center",
  },
  secureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 16,
  },
  secureText: {
    fontSize: 11,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: "600",
  },
  sectionDesc: {
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 6,
  },
  featureList: {
    marginTop: 14,
    gap: 10,
  },
  featureItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
  },
  featureText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  serverInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 18,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  serverText: {
    fontSize: 11.5,
    flex: 1,
  },
  footer: {
    textAlign: "center",
    fontSize: 12.5,
    paddingVertical: 20,
  },
});
