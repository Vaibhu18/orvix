import { NativeModules, Platform } from "react-native";
import { ENV } from "../config/env";

let webrtcLib = null;

/**
 * Safely load react-native-webrtc ONLY when its native module is linked
 * (custom EAS / prebuild dev build or standalone APK).
 * In Expo Go, isWebRTCAvailable is false and the app continues running cleanly.
 */
if (Platform.OS !== "web" && NativeModules?.WebRTCModule) {
  try {
    webrtcLib = require("react-native-webrtc");
  } catch {
    webrtcLib = null;
  }
}

export const isWebRTCAvailable = Boolean(
  webrtcLib?.RTCPeerConnection && webrtcLib?.mediaDevices
);

export const RTCPeerConnection = webrtcLib?.RTCPeerConnection || null;
export const RTCIceCandidate = webrtcLib?.RTCIceCandidate || null;
export const RTCSessionDescription = webrtcLib?.RTCSessionDescription || null;
export const RTCView = webrtcLib?.RTCView || null;
export const mediaDevices = webrtcLib?.mediaDevices || null;
export const MediaStream = webrtcLib?.MediaStream || null;

export function getFallbackIceServers() {
  const stunEnv =
    ENV.stunUrls || "stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302";
  const servers = stunEnv
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((urls) => ({ urls }));

  if (ENV.turnUrl) {
    const turn = { urls: ENV.turnUrl };
    if (ENV.turnUsername) turn.username = ENV.turnUsername;
    if (ENV.turnCredential) turn.credential = ENV.turnCredential;
    servers.push(turn);
  }
  return servers;
}
