import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { api } from "../services/api";
import { useStatusStore } from "../store/useStatusStore";
import { toast } from "../store/useToastStore";

const BG_PALETTE = [
  "#5008C8",
  "#0088F8",
  "#7818F8",
  "#2040F0",
  "#0F766E",
  "#BE123C",
  "#18181B",
];

export function CreateStatusScreen() {
  const navigation = useNavigation();
  const addMyStatus = useStatusStore((s) => s.addMyStatus);

  const [mode, setMode] = useState("text"); // "text" | "image"
  const [content, setContent] = useState("");
  const [caption, setCaption] = useState("");
  const [bgIndex, setBgIndex] = useState(0);
  const [pickedImage, setPickedImage] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const bgColor = BG_PALETTE[bgIndex];

  const handlePickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      toast.error("Photo library permission is required.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    if (!result.canceled && result.assets?.[0]) {
      setPickedImage(result.assets[0]);
      setMode("image");
    }
  };

  const handlePost = async () => {
    if (mode === "text" && !content.trim()) {
      toast.error("Write something for your status.");
      return;
    }
    if (mode === "image" && !pickedImage) {
      toast.error("Pick an image first.");
      return;
    }

    setSubmitting(true);
    try {
      let data;
      if (mode === "image" && pickedImage) {
        const fd = new FormData();
        fd.append("type", "image");
        fd.append("caption", caption.trim());
        fd.append("media", {
          uri: pickedImage.uri,
          name: pickedImage.fileName || `status-${Date.now()}.jpg`,
          type: pickedImage.mimeType || "image/jpeg",
        });
        const res = await api.post("/statuses", fd, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        data = res.data;
      } else {
        const res = await api.post("/statuses", {
          type: "text",
          content: content.trim(),
          backgroundColor: bgColor,
        });
        data = res.data;
      }
      addMyStatus(data.status);
      toast.success("Status posted!");
      navigation.goBack();
    } catch (err) {
      toast.error(err.userMessage || "Failed to post status");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: mode === "image" ? "#09090b" : bgColor },
      ]}
    >
      <SafeAreaView edges={["top"]} style={styles.topBar}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.roundBtn}>
          <Ionicons name="close" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={styles.topActions}>
          {mode === "text" && (
            <TouchableOpacity
              onPress={() => setBgIndex((i) => (i + 1) % BG_PALETTE.length)}
              style={styles.roundBtn}
            >
              <Ionicons name="color-palette-outline" size={22} color="#FFFFFF" />
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={handlePickImage} style={styles.roundBtn}>
            <Ionicons name="image-outline" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          {mode === "image" && (
            <TouchableOpacity
              onPress={() => {
                setMode("text");
                setPickedImage(null);
              }}
              style={styles.roundBtn}
            >
              <Ionicons name="text-outline" size={22} color="#FFFFFF" />
            </TouchableOpacity>
          )}
        </View>
      </SafeAreaView>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View style={styles.body}>
          {mode === "image" && pickedImage ? (
            <Image
              source={{ uri: pickedImage.uri }}
              resizeMode="contain"
              style={styles.previewImage}
            />
          ) : (
            <TextInput
              value={content}
              onChangeText={setContent}
              placeholder="Type a status..."
              placeholderTextColor="rgba(255,255,255,0.65)"
              multiline
              autoFocus
              maxLength={400}
              style={styles.textInput}
            />
          )}
        </View>

        <SafeAreaView edges={["bottom"]} style={styles.footer}>
          {mode === "image" && (
            <TextInput
              value={caption}
              onChangeText={setCaption}
              placeholder="Add a caption..."
              placeholderTextColor="rgba(255,255,255,0.65)"
              style={styles.captionInput}
            />
          )}
          <TouchableOpacity
            disabled={submitting}
            onPress={handlePost}
            style={styles.sendBtn}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="send" size={21} color="#FFFFFF" />
            )}
          </TouchableOpacity>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: 8,
  },
  topActions: {
    flexDirection: "row",
    gap: 10,
  },
  roundBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.28)",
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  textInput: {
    width: "100%",
    color: "#FFFFFF",
    fontSize: 28,
    fontWeight: "600",
    textAlign: "center",
  },
  previewImage: {
    width: "100%",
    height: "85%",
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    paddingHorizontal: 16,
    paddingBottom: 14,
    gap: 10,
  },
  captionInput: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    color: "#FFFFFF",
    borderRadius: 999,
    paddingHorizontal: 16,
    height: 44,
    fontSize: 14.5,
  },
  sendBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: "#0088F8",
    alignItems: "center",
    justifyContent: "center",
  },
});
