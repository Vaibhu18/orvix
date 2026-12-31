import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useAuthStore } from "../store/useAuthStore";
import { useColors } from "../store/useUIStore";
import { api } from "../services/api";
import { toast } from "../store/useToastStore";
import { UserAvatar } from "../components/common/UserAvatar";

export function ProfileScreen() {
  const navigation = useNavigation();
  const colors = useColors();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);

  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState(user?.name || "");
  const [editingAbout, setEditingAbout] = useState(false);
  const [about, setAbout] = useState(user?.about || "");
  const [uploading, setUploading] = useState(false);

  const handleSaveName = async () => {
    if (!name.trim()) return;
    try {
      const { data } = await api.patch("/users/profile", { name: name.trim() });
      setUser(data.user);
      setEditingName(false);
      toast.success("Display name updated");
    } catch (err) {
      toast.error(err.userMessage || "Failed to update name");
    }
  };

  const handleSaveAbout = async () => {
    try {
      const { data } = await api.patch("/users/profile", { about: about.trim() });
      setUser(data.user);
      setEditingAbout(false);
      toast.success("About updated");
    } catch (err) {
      toast.error(err.userMessage || "Failed to update about");
    }
  };

  const handlePickAvatar = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      toast.error("Photo library permission is required.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]) return;

    const asset = result.assets[0];
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("avatar", {
        uri: asset.uri,
        name: asset.fileName || `avatar-${Date.now()}.jpg`,
        type: asset.mimeType || "image/jpeg",
      });
      const { data } = await api.post("/users/avatar", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setUser(data.user);
      toast.success("Profile photo updated");
    } catch (err) {
      toast.error(err.userMessage || "Failed to upload photo");
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveAvatar = async () => {
    try {
      const { data } = await api.delete("/users/avatar");
      setUser(data.user);
      toast.success("Profile photo removed");
    } catch {
      toast.error("Failed to remove photo");
    }
  };

  return (
    <SafeAreaView edges={["top", "bottom"]} style={[styles.container, { backgroundColor: colors.panel }]}>
      <View
        style={[
          styles.header,
          { backgroundColor: colors.header, borderBottomColor: colors.border },
        ]}
      >
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={23} color={colors.icon} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Profile</Text>
      </View>

      <ScrollView>
        <View style={styles.avatarWrap}>
          <View>
            <UserAvatar src={user?.avatar} name={user?.name} size="2xl" />
            <TouchableOpacity
              disabled={uploading}
              onPress={handlePickAvatar}
              style={[
                styles.camBadge,
                { backgroundColor: colors.primary, borderColor: colors.panel },
              ]}
            >
              {uploading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="camera" size={18} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </View>
          {user?.avatar ? (
            <TouchableOpacity onPress={handleRemoveAvatar} style={styles.removeBtn}>
              <Ionicons name="trash-outline" size={14} color={colors.textSecondary} />
              <Text style={[styles.removeText, { color: colors.textSecondary }]}>
                Remove photo
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={[styles.field, { borderColor: colors.border }]}>
          <Text style={[styles.label, { color: colors.primary }]}>Your name</Text>
          {editingName ? (
            <View style={[styles.editRow, { borderBottomColor: colors.primary }]}>
              <TextInput
                value={name}
                onChangeText={setName}
                maxLength={60}
                autoFocus
                style={[styles.input, { color: colors.text }]}
              />
              <TouchableOpacity onPress={handleSaveName}>
                <Ionicons name="checkmark" size={22} color={colors.primary} />
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.displayRow}>
              <Text style={[styles.value, { color: colors.text }]}>{user?.name}</Text>
              <TouchableOpacity
                onPress={() => {
                  setName(user?.name || "");
                  setEditingName(true);
                }}
              >
                <Ionicons name="pencil-outline" size={20} color={colors.icon} />
              </TouchableOpacity>
            </View>
          )}
          <Text style={[styles.hint, { color: colors.textSecondary }]}>
            This name is visible to your contacts and group chats.
          </Text>
        </View>

        <View style={[styles.field, { borderBottomColor: colors.border, borderTopWidth: 0 }]}>
          <Text style={[styles.label, { color: colors.primary }]}>About</Text>
          {editingAbout ? (
            <View style={[styles.editRow, { borderBottomColor: colors.primary }]}>
              <TextInput
                value={about}
                onChangeText={setAbout}
                maxLength={139}
                autoFocus
                style={[styles.input, { color: colors.text }]}
              />
              <TouchableOpacity onPress={handleSaveAbout}>
                <Ionicons name="checkmark" size={22} color={colors.primary} />
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.displayRow}>
              <Text style={[styles.value, { color: colors.text }]}>
                {user?.about || "Hey there! I am using Orvix."}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setAbout(user?.about || "");
                  setEditingAbout(true);
                }}
              >
                <Ionicons name="pencil-outline" size={20} color={colors.icon} />
              </TouchableOpacity>
            </View>
          )}
        </View>

        <View style={[styles.field, { borderWidth: 0 }]}>
          <Text style={[styles.label, { color: colors.primary }]}>Google account</Text>
          <Text style={[styles.email, { color: colors.textSecondary }]}>{user?.email}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 18, fontWeight: "600" },
  avatarWrap: {
    alignItems: "center",
    paddingVertical: 28,
  },
  camBadge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  removeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 14,
  },
  removeText: { fontSize: 12.5 },
  field: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  label: { fontSize: 12.5, fontWeight: "600" },
  displayRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
    gap: 12,
  },
  editRow: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 2,
    marginTop: 6,
    paddingBottom: 4,
    gap: 10,
  },
  input: {
    flex: 1,
    fontSize: 15.5,
    paddingVertical: 2,
  },
  value: { flex: 1, fontSize: 16 },
  hint: { fontSize: 12, marginTop: 10 },
  email: { fontSize: 14.5, marginTop: 6 },
});
