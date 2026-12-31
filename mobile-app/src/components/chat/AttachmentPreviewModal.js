import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  Image,
  TextInput,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { formatFileSize } from "../../lib/formatters";

export function AttachmentPreviewModal({ file, onClose, onSend, sending }) {
  const [caption, setCaption] = useState("");
  const [isViewOnce, setIsViewOnce] = useState(false);

  useEffect(() => {
    setCaption("");
    setIsViewOnce(false);
  }, [file?.uri]);

  if (!file) return null;

  const isImage = file.mimeType?.startsWith("image/");
  const isVideo = file.mimeType?.startsWith("video/");
  const supportsViewOnce = isImage || isVideo;

  const handleSend = () => {
    if (sending) return;
    onSend({
      file,
      caption: caption.trim(),
      isViewOnce: supportsViewOnce && isViewOnce,
    });
  };

  return (
    <Modal visible={Boolean(file)} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <SafeAreaView edges={["top"]} style={styles.header}>
          <TouchableOpacity disabled={sending} onPress={onClose} style={styles.iconBtn}>
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.fileName} numberOfLines={1}>
              {file.name}
            </Text>
            <Text style={styles.fileSize}>{formatFileSize(file.size || 0)}</Text>
          </View>
        </SafeAreaView>

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View style={styles.stage}>
            {isImage ? (
              <Image
                source={{ uri: file.uri }}
                resizeMode="contain"
                style={styles.previewImage}
              />
            ) : isVideo ? (
              <View style={styles.docCard}>
                <Ionicons name="videocam" size={56} color="#0088f8" />
                <Text style={styles.docName} numberOfLines={2}>
                  {file.name}
                </Text>
                <Text style={styles.docMeta}>
                  Video • {formatFileSize(file.size || 0)}
                </Text>
              </View>
            ) : (
              <View style={styles.docCard}>
                <Ionicons name="document-text" size={56} color="#7818f8" />
                <Text style={styles.docName} numberOfLines={2}>
                  {file.name}
                </Text>
                <Text style={styles.docMeta}>
                  {formatFileSize(file.size || 0)} • {file.mimeType || "Document"}
                </Text>
              </View>
            )}
          </View>

          <SafeAreaView edges={["bottom"]} style={styles.footer}>
            <View style={styles.captionBar}>
              <TextInput
                value={caption}
                onChangeText={setCaption}
                placeholder="Add a caption..."
                placeholderTextColor="rgba(255,255,255,0.55)"
                style={styles.input}
                maxLength={1000}
              />
              {supportsViewOnce && (
                <TouchableOpacity
                  onPress={() => setIsViewOnce((v) => !v)}
                  style={[
                    styles.viewOnceBtn,
                    isViewOnce && styles.viewOnceBtnActive,
                  ]}
                >
                  <Text style={styles.viewOnceText}>1</Text>
                </TouchableOpacity>
              )}
            </View>

            <TouchableOpacity
              disabled={sending}
              onPress={handleSend}
              style={[styles.sendBtn, sending && { opacity: 0.65 }]}
            >
              {sending ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="send" size={20} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </SafeAreaView>

          {isViewOnce && (
            <Text style={styles.viewOnceHint}>
              View once enabled — recipient can open this only once.
            </Text>
          )}
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0b0b0f" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingBottom: 10,
    gap: 8,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  fileName: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  fileSize: { color: "rgba(255,255,255,0.6)", fontSize: 12 },
  stage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  previewImage: {
    width: "100%",
    height: "100%",
  },
  docCard: {
    backgroundColor: "rgba(255,255,255,0.08)",
    borderRadius: 20,
    paddingHorizontal: 28,
    paddingVertical: 32,
    alignItems: "center",
    gap: 10,
    maxWidth: 320,
  },
  docName: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
    textAlign: "center",
  },
  docMeta: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 12.5,
    textAlign: "center",
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  captionBar: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1f1f27",
    borderRadius: 999,
    paddingLeft: 16,
    paddingRight: 8,
    height: 46,
    gap: 8,
  },
  input: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 14.5,
  },
  viewOnceBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.65)",
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  viewOnceBtnActive: {
    backgroundColor: "#7818f8",
    borderColor: "#7818f8",
    borderStyle: "solid",
  },
  viewOnceText: { color: "#FFFFFF", fontSize: 12.5, fontWeight: "700" },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#0088f8",
    alignItems: "center",
    justifyContent: "center",
  },
  viewOnceHint: {
    color: "#c4b5fd",
    fontSize: 12,
    textAlign: "center",
    paddingBottom: 12,
  },
});
