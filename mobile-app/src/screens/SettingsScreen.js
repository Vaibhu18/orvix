import React, { useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useAuthStore } from "../store/useAuthStore";
import { useUIStore, useColors } from "../store/useUIStore";
import { useChatStore } from "../store/useChatStore";
import { api } from "../services/api";
import { getPushState, registerForPushNotifications } from "../services/notifications";
import { toast } from "../store/useToastStore";
import { UserAvatar } from "../components/common/UserAvatar";

const SCOPES = ["everyone", "contacts", "nobody"];
const SCOPE_LABEL = {
  everyone: "Everyone",
  contacts: "Contacts",
  nobody: "Nobody",
};

export function SettingsScreen() {
  const navigation = useNavigation();
  const colors = useColors();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const logout = useAuthStore((s) => s.logout);
  const resetChats = useChatStore((s) => s.reset);
  const theme = useUIStore((s) => s.theme);
  const toggleTheme = useUIStore((s) => s.toggleTheme);
  const [pushState, setPushState] = useState(() => getPushState());

  const handleRetryPush = async () => {
    await registerForPushNotifications();
    const next = getPushState();
    setPushState(next);
    if (next.status === "registered") {
      toast.success("Notifications enabled!");
    } else if (next.error) {
      toast.error(next.error);
    }
  };

  const privacy = user?.privacy || {
    lastSeen: "everyone",
    profilePhoto: "everyone",
    about: "everyone",
    readReceipts: true,
  };

  const updatePrivacy = async (patch) => {
    try {
      const { data } = await api.patch("/users/privacy", patch);
      setUser(data.user);
      toast.success("Privacy settings saved");
    } catch {
      toast.error("Failed to save privacy settings");
    }
  };

  const cycleScope = (field, currentValue = "everyone") => {
    const idx = SCOPES.indexOf(currentValue);
    const next = SCOPES[(idx + 1) % SCOPES.length];
    updatePrivacy({ [field]: next });
  };

  const handleLogout = () => {
    Alert.alert("Log out", "Are you sure you want to log out of Orvix?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Log out",
        style: "destructive",
        onPress: async () => {
          resetChats();
          await logout();
        },
      },
    ]);
  };

  return (
    <SafeAreaView edges={["top"]} style={[styles.container, { backgroundColor: colors.panel }]}>
      <View style={[styles.header, { backgroundColor: colors.header }]}>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Settings</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => navigation.navigate("Profile")}
          style={[styles.profileRow, { borderBottomColor: colors.border }]}
        >
          <UserAvatar src={user?.avatar} name={user?.name} size="lg" />
          <View style={{ flex: 1 }}>
            <Text style={[styles.profileName, { color: colors.text }]} numberOfLines={1}>
              {user?.name}
            </Text>
            <Text style={[styles.profileAbout, { color: colors.textSecondary }]} numberOfLines={1}>
              {user?.about || "Hey there! I am using Orvix."}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </TouchableOpacity>

        <View style={[styles.section, { borderBottomColor: colors.search }]}>
          <Text style={[styles.sectionTitle, { color: colors.primary }]}>Appearance</Text>
          <View style={styles.settingRow}>
            <View style={styles.settingLeft}>
              <Ionicons
                name={theme === "dark" ? "moon-outline" : "sunny-outline"}
                size={21}
                color={colors.icon}
              />
              <View>
                <Text style={[styles.settingLabel, { color: colors.text }]}>Dark mode</Text>
                <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
                  Using {theme === "dark" ? "obsidian dark" : "violet light"} theme
                </Text>
              </View>
            </View>
            <Switch
              value={theme === "dark"}
              onValueChange={toggleTheme}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>

        <View style={[styles.section, { borderBottomColor: colors.search }]}>
          <Text style={[styles.sectionTitle, { color: colors.primary }]}>Messages</Text>
          <TouchableOpacity
            onPress={() => navigation.navigate("StarredMessages")}
            style={styles.settingRow}
          >
            <View style={styles.settingLeft}>
              <Ionicons name="star-outline" size={21} color={colors.icon} />
              <Text style={[styles.settingLabel, { color: colors.text }]}>
                Starred messages
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        <View style={[styles.section, { borderBottomColor: colors.search }]}>
          <Text style={[styles.sectionTitle, { color: colors.primary }]}>Privacy</Text>

          <View style={styles.settingRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={[styles.settingLabel, { color: colors.text }]}>Read receipts</Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
                Show blue ticks when you read 1-to-1 messages.
              </Text>
            </View>
            <Switch
              value={privacy.readReceipts !== false}
              onValueChange={(val) => updatePrivacy({ readReceipts: val })}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor="#FFFFFF"
            />
          </View>

          <TouchableOpacity
            onPress={() => cycleScope("lastSeen", privacy.lastSeen)}
            style={styles.settingRow}
          >
            <View>
              <Text style={[styles.settingLabel, { color: colors.text }]}>
                Last seen &amp; online
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
                Tap to cycle visibility
              </Text>
            </View>
            <Text style={[styles.scopeValue, { color: colors.primary }]}>
              {SCOPE_LABEL[privacy.lastSeen] || "Everyone"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => cycleScope("profilePhoto", privacy.profilePhoto)}
            style={styles.settingRow}
          >
            <View>
              <Text style={[styles.settingLabel, { color: colors.text }]}>Profile photo</Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
                Tap to cycle visibility
              </Text>
            </View>
            <Text style={[styles.scopeValue, { color: colors.primary }]}>
              {SCOPE_LABEL[privacy.profilePhoto] || "Everyone"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => cycleScope("about", privacy.about)}
            style={styles.settingRow}
          >
            <View>
              <Text style={[styles.settingLabel, { color: colors.text }]}>About</Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
                Tap to cycle visibility
              </Text>
            </View>
            <Text style={[styles.scopeValue, { color: colors.primary }]}>
              {SCOPE_LABEL[privacy.about] || "Everyone"}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.section, { borderBottomColor: colors.search }]}>
          <Text style={[styles.sectionTitle, { color: colors.primary }]}>Notifications</Text>
          <TouchableOpacity onPress={handleRetryPush} style={styles.settingRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={[styles.settingLabel, { color: colors.text }]}>
                Push notifications
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary }]} numberOfLines={3}>
                {pushState.status === "registered"
                  ? "Enabled for calls & messages"
                  : pushState.error || "Tap to register this device"}
              </Text>
            </View>
            <Text
              style={[
                styles.scopeValue,
                {
                  color:
                    pushState.status === "registered"
                      ? "#22c55e"
                      : colors.primary,
                },
              ]}
            >
              {pushState.status === "registered" ? "Active" : "Retry"}
            </Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity onPress={handleLogout} style={styles.logoutRow}>
          <Ionicons name="log-out-outline" size={21} color={colors.dangerColor} />
          <Text style={[styles.logoutText, { color: colors.dangerColor }]}>Log out</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    height: 58,
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  headerTitle: { fontSize: 22, fontWeight: "700" },
  profileRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 16,
    gap: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  profileName: { fontSize: 17, fontWeight: "600" },
  profileAbout: { fontSize: 13, marginTop: 2 },
  section: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 8,
    gap: 14,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  settingLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  settingLabel: { fontSize: 15, fontWeight: "500" },
  settingDesc: { fontSize: 12, marginTop: 2 },
  scopeValue: { fontSize: 13.5, fontWeight: "600" },
  logoutRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 18,
  },
  logoutText: { fontSize: 15.5, fontWeight: "600" },
});
