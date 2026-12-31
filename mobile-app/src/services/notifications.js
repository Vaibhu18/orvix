import { Platform } from "react-native";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { api } from "./api";
import { useChatStore } from "../store/useChatStore";
import { useCallStore } from "../store/useCallStore";
import { getSocket } from "./socket";

const IS_EXPO_GO =
  Platform.OS !== "web" &&
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

let currentPushToken = null;
let pendingCallPayload = null;
let lastPushState = { status: "unknown", token: "", error: "" };

export function getPushState() {
  return lastPushState;
}

export function consumePendingCallNotification() {
  const val = pendingCallPayload;
  pendingCallPayload = null;
  return val;
}

// Configure how notifications appear when the app is in the foreground
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const data = notification.request.content.data || {};
    const activeConvId = useChatStore.getState().activeConversationId;
    const activeCall = useCallStore.getState().activeCall;
    const incomingCall = useCallStore.getState().incomingCall;

    // Suppress message banner if user is already viewing that exact conversation
    if (data.type === "message" && activeConvId && activeConvId === data.conversationId) {
      return {
        shouldShowBanner: false,
        shouldShowList: false,
        shouldPlaySound: false,
        shouldSetBadge: false,
      };
    }

    // Suppress duplicate call banner if full-screen incoming/active call UI is already visible
    if (data.type === "call" && (activeCall || incomingCall)) {
      return {
        shouldShowBanner: false,
        shouldShowList: false,
        shouldPlaySound: false,
        shouldSetBadge: false,
      };
    }

    return {
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    };
  },
});

export async function setupNotificationChannelsAndCategories() {
  if (Platform.OS === "web") return;

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("calls", {
      name: "Incoming Calls",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 500, 300, 500, 300, 500],
      lightColor: "#0088f8",
      sound: "default",
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      bypassDnd: true,
      enableVibrate: true,
    });

    await Notifications.setNotificationChannelAsync("messages", {
      name: "Messages",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 100, 200],
      lightColor: "#7818f8",
      sound: "default",
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
      enableVibrate: true,
    });
  }

  try {
    await Notifications.setNotificationCategoryAsync("incoming_call", [
      {
        identifier: "accept",
        buttonTitle: "Accept",
        options: { opensAppToForeground: true },
      },
      {
        identifier: "decline",
        buttonTitle: "Decline",
        options: { isDestructive: true, opensAppToForeground: false },
      },
    ]);
  } catch {
    // non-fatal
  }
}

export async function registerForPushNotifications() {
  if (Platform.OS === "web") return null;

  await setupNotificationChannelsAndCategories();

  // Expo Go removed remote push notifications on Android SDK 53+
  if (IS_EXPO_GO && Platform.OS === "android") {
    lastPushState = {
      status: "unavailable",
      token: "",
      error: "Remote push is not supported in Expo Go on Android.",
    };
    return null;
  }

  if (!Device.isDevice) {
    lastPushState = {
      status: "unavailable",
      token: "",
      error: "Use a physical device for push notifications.",
    };
    return null;
  }

  try {
    const existing = await Notifications.getPermissionsAsync();
    let finalStatus = existing.status;
    if (finalStatus !== "granted") {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
    }
    if (finalStatus !== "granted") {
      lastPushState = {
        status: "denied",
        token: "",
        error: "Notification permission denied. Enable it in phone Settings.",
      };
      return null;
    }

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ||
      Constants.easConfig?.projectId;
    if (!projectId) {
      lastPushState = { status: "error", token: "", error: "Missing EAS projectId." };
      return null;
    }

    const tokenRes = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = tokenRes?.data;
    if (!token) {
      lastPushState = { status: "error", token: "", error: "Expo did not return a push token." };
      return null;
    }

    currentPushToken = token;
    await api.post("/users/push-token", {
      token,
      platform: Platform.OS,
    });
    lastPushState = { status: "registered", token, error: "" };
    return token;
  } catch (err) {
    const message = err?.message || String(err);
    lastPushState = { status: "error", token: "", error: message };
    console.warn("[Push] Registration skipped:", message);
    return null;
  }
}

export async function unregisterPushToken() {
  if (!currentPushToken) return;
  const token = currentPushToken;
  currentPushToken = null;
  try {
    await api.delete("/users/push-token", { data: { token } });
  } catch {
    // proceed with logout even if network call fails
  }
}

export function handleNotificationResponse(response, navigationRef) {
  const actionId = response?.actionIdentifier;
  const data = response?.notification?.request?.content?.data || {};

  if (data.type === "message" && data.conversationId) {
    if (navigationRef?.isReady()) {
      navigationRef.navigate("ChatRoom", { conversationId: data.conversationId });
    }
    return;
  }

  if (data.type === "missed_call") {
    if (navigationRef?.isReady()) {
      navigationRef.navigate("MainTabs", { screen: "Calls" });
    }
    return;
  }

  if (data.type === "call" && data.callId) {
    if (actionId === "decline") {
      getSocket()?.emit("call:decline", { callId: data.callId, reason: "declined" });
      useCallStore.getState().setIncomingCall(null);
      return;
    }

    const callInfo = {
      callId: data.callId,
      conversationId: data.conversationId || null,
      callType: data.callType || "voice",
      isGroupCall: Boolean(data.isGroupCall),
      caller: data.caller || { _id: "", name: "Unknown", avatar: "" },
      participants: Array.isArray(data.participants) ? data.participants : [],
      autoAccept: actionId === "accept",
    };

    const socket = getSocket();
    if (socket?.connected) {
      socket.emit("call:get-active", { callId: data.callId }, (res) => {
        if (res?.active && res.call) {
          useCallStore.getState().setIncomingCall(res.call);
          if (actionId === "accept") {
            setTimeout(() => {
              useCallStore.getState().handlers.acceptCall?.();
            }, 150);
          }
        }
      });
    } else {
      pendingCallPayload = callInfo;
      useCallStore.getState().setIncomingCall(callInfo);
    }
  }
}
