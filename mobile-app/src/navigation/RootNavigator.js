import React, { useEffect } from "react";
import { View, Text, ActivityIndicator, StyleSheet } from "react-native";
import {
  NavigationContainer,
  DefaultTheme,
  DarkTheme,
  createNavigationContainerRef,
} from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import * as Notifications from "expo-notifications";
import { Ionicons } from "@expo/vector-icons";
import { useAuthStore } from "../store/useAuthStore";
import { useChatStore } from "../store/useChatStore";
import { useStatusStore } from "../store/useStatusStore";
import { useCallStore } from "../store/useCallStore";
import { useUIStore, useColors } from "../store/useUIStore";
import { useSocket } from "../hooks/useSocket";
import { useWebRTC } from "../hooks/useWebRTC";
import {
  registerForPushNotifications,
  handleNotificationResponse,
} from "../services/notifications";
import { OrvixLogo } from "../components/common/OrvixLogo";
import { IncomingCallModal } from "../components/calls/IncomingCallModal";
import { ActiveCallOverlay } from "../components/calls/ActiveCallOverlay";

const navigationRef = createNavigationContainerRef();

import { LoginScreen } from "../screens/LoginScreen";
import { ChatsListScreen } from "../screens/ChatsListScreen";
import { ChatRoomScreen } from "../screens/ChatRoomScreen";
import { NewChatScreen } from "../screens/NewChatScreen";
import { NewGroupScreen } from "../screens/NewGroupScreen";
import { StatusScreen } from "../screens/StatusScreen";
import { CreateStatusScreen } from "../screens/CreateStatusScreen";
import { StatusViewerScreen } from "../screens/StatusViewerScreen";
import { CallsScreen } from "../screens/CallsScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { ProfileScreen } from "../screens/ProfileScreen";
import { InfoScreen } from "../screens/InfoScreen";
import { StarredMessagesScreen } from "../screens/StarredMessagesScreen";

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function MainTabs() {
  const colors = useColors();
  const conversations = useChatStore((s) => s.conversations);
  const unreadTotal = conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
  const others = useStatusStore((s) => s.others);
  const hasUnviewedStatus = others.some((g) => g.hasUnviewed);

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.icon,
        tabBarStyle: {
          backgroundColor: colors.tabBarBg,
          borderTopColor: colors.border,
          borderTopWidth: StyleSheet.hairlineWidth,
          height: 62,
          paddingTop: 6,
          paddingBottom: 8,
        },
        tabBarLabelStyle: {
          fontSize: 11.5,
          fontWeight: "600",
        },
        tabBarIcon: ({ focused, color, size }) => {
          let name = "chatbubbles-outline";
          if (route.name === "Chats") {
            name = focused ? "chatbubbles" : "chatbubbles-outline";
          } else if (route.name === "Status") {
            name = focused ? "disc" : "disc-outline";
          } else if (route.name === "Calls") {
            name = focused ? "call" : "call-outline";
          } else if (route.name === "Settings") {
            name = focused ? "settings" : "settings-outline";
          }
          return (
            <View>
              <Ionicons name={name} size={size - 1} color={color} />
              {route.name === "Status" && hasUnviewedStatus && (
                <View style={[styles.statusDot, { backgroundColor: colors.primary }]} />
              )}
            </View>
          );
        },
      })}
    >
      <Tab.Screen
        name="Chats"
        component={ChatsListScreen}
        options={{
          tabBarBadge: unreadTotal > 0 ? (unreadTotal > 99 ? "99+" : unreadTotal) : undefined,
          tabBarBadgeStyle: {
            backgroundColor: colors.unread,
            color: "#FFFFFF",
            fontSize: 10,
            fontWeight: "700",
          },
        }}
      />
      <Tab.Screen name="Status" component={StatusScreen} />
      <Tab.Screen name="Calls" component={CallsScreen} />
      <Tab.Screen name="Settings" component={SettingsScreen} />
    </Tab.Navigator>
  );
}

function AuthenticatedNavigator() {
  useSocket();
  useWebRTC();
  const colors = useColors();
  const fetchConversations = useChatStore((s) => s.fetchConversations);
  const fetchStatuses = useStatusStore((s) => s.fetchStatuses);
  const fetchCallLogs = useCallStore((s) => s.fetchCallLogs);

  useEffect(() => {
    fetchConversations();
    fetchStatuses();
    fetchCallLogs();
    registerForPushNotifications();

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      handleNotificationResponse(response, navigationRef);
    });

    Notifications.getLastNotificationResponseAsync().then((initialResponse) => {
      if (initialResponse) {
        setTimeout(() => {
          handleNotificationResponse(initialResponse, navigationRef);
        }, 350);
      }
    });

    return () => {
      sub.remove();
    };
  }, []);

  return (
    <View style={{ flex: 1 }}>
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.panel },
          animation: "slide_from_right",
        }}
      >
        <Stack.Screen name="MainTabs" component={MainTabs} />
        <Stack.Screen name="ChatRoom" component={ChatRoomScreen} />
        <Stack.Screen name="NewChat" component={NewChatScreen} />
        <Stack.Screen name="NewGroup" component={NewGroupScreen} />
        <Stack.Screen
          name="CreateStatus"
          component={CreateStatusScreen}
          options={{ animation: "slide_from_bottom" }}
        />
        <Stack.Screen
          name="StatusViewer"
          component={StatusViewerScreen}
          options={{ animation: "fade" }}
        />
        <Stack.Screen name="Profile" component={ProfileScreen} />
        <Stack.Screen name="Info" component={InfoScreen} />
        <Stack.Screen name="StarredMessages" component={StarredMessagesScreen} />
      </Stack.Navigator>
      <IncomingCallModal />
      <ActiveCallOverlay />
    </View>
  );
}

export function RootNavigator() {
  const user = useAuthStore((s) => s.user);
  const loading = useAuthStore((s) => s.loading);
  const theme = useUIStore((s) => s.theme);
  const colors = useColors();

  if (loading) {
    return (
      <View style={[styles.splash, { backgroundColor: colors.panel }]}>
        <OrvixLogo size={78} />
        <OrvixLogo
          variant="wordmark"
          textSize={26}
          textColor={colors.text}
          style={{ marginTop: 14 }}
        />
        <ActivityIndicator
          size="small"
          color={colors.primary}
          style={{ marginTop: 22 }}
        />
        <Text style={[styles.splashText, { color: colors.textSecondary }]}>
          Loading Orvix...
        </Text>
      </View>
    );
  }

  const baseTheme = theme === "dark" ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...baseTheme,
    colors: {
      ...baseTheme.colors,
      primary: colors.primary,
      background: colors.panel,
      card: colors.header,
      text: colors.text,
      border: colors.border,
      notification: colors.unread,
    },
  };

  return (
    <NavigationContainer ref={navigationRef} theme={navTheme}>
      {user ? <AuthenticatedNavigator /> : <LoginScreen />}
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  splashText: {
    marginTop: 10,
    fontSize: 12.5,
  },
  statusDot: {
    position: "absolute",
    top: -1,
    right: -3,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
