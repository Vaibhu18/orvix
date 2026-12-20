import { cloudinary, isCloudinaryConfigured } from "../config/cloudinary.js";

/**
 * Uploads a Multer in-memory file buffer to Cloudinary.
 */
export function uploadBufferToCloudinary(buffer, options = {}) {
  return new Promise((resolve, reject) => {
    if (!isCloudinaryConfigured) {
      return reject(
        new Error("Cloudinary is not configured on the server. Set CLOUDINARY_* env variables.")
      );
    }

    const uploadOptions = {
      folder: options.folder || "orvix",
      resource_type: options.resourceType || "auto",
      ...options,
    };
    delete uploadOptions.resourceType;

    const stream = cloudinary.uploader.upload_stream(uploadOptions, (error, result) => {
      if (error) {
        console.error("[Cloudinary Upload Error]", {
          http_code: error.http_code,
          message: error.message,
          name: error.name,
          uploadOptions,
        });

        if (error.http_code === 403) {
          const err = new Error(
            `Cloudinary upload forbidden (403): ${error.message || "Check credentials and permissions."}`
          );
          err.statusCode = 403;
          return reject(err);
        }
        return reject(error);
      }
      resolve({
        url: result.secure_url,
        publicId: result.public_id,
        resourceType: result.resource_type,
        bytes: result.bytes,
        duration: result.duration || 0,
        format: result.format,
      });
    });

    stream.end(buffer);
  });
}

/**
 * Safely deletes a media asset from Cloudinary by publicId.
 */
export async function deleteFromCloudinary(publicId, resourceType = "image") {
  if (!publicId || !isCloudinaryConfigured) return null;
  try {
    const resType = ["image", "video", "raw"].includes(resourceType) ? resourceType : "image";
    const result = await cloudinary.uploader.destroy(publicId, { resource_type: resType });
    return result;
  } catch (err) {
    console.error(`[Cloudinary] Failed to delete ${publicId}:`, err.message);
    return null;
  }
}

/**
 * Determines message media type & Cloudinary resource_type from MIME type.
 */
export function detectMediaCategory(mimeType = "") {
  if (mimeType.startsWith("image/")) {
    return { messageType: "image", resourceType: "image" };
  }
  if (mimeType.startsWith("video/")) {
    return { messageType: "video", resourceType: "video" };
  }
  if (mimeType.startsWith("audio/")) {
    // Cloudinary stores audio files under resource_type: "video"
    return { messageType: "audio", resourceType: "video" };
  }
  return { messageType: "document", resourceType: "raw" };
}
