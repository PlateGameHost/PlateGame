const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;
const COMPRESS_THRESHOLD_BYTES = 400 * 1024; // Only compress images > 400 KB

/**
 * Resize and compress large photos client-side before uploading to Firebase Storage.
 * Keeps mobile camera uploads fast and lightweight while falling back cleanly to
 * the original file if canvas decoding isn't supported (e.g. GIFs or HEIC on desktop).
 */
export async function preparePhotoForUpload(file) {
  if (!file || !(file instanceof Blob)) {
    return file;
  }

  // Keep GIFs animated and skip already-small images
  if (file.type === "image/gif" || file.size <= COMPRESS_THRESHOLD_BYTES) {
    return file;
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Could not decode image"));
        el.src = objectUrl;
      });

      const origW = img.naturalWidth || img.width;
      const origH = img.naturalHeight || img.height;
      if (!origW || !origH) return file;

      const scale = Math.min(1, MAX_DIMENSION / Math.max(origW, origH));
      const targetW = Math.max(1, Math.round(origW * scale));
      const targetH = Math.max(1, Math.round(origH * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;

      ctx.drawImage(img, 0, 0, targetW, targetH);

      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
      );
      if (!blob || blob.size >= file.size) {
        return file;
      }

      const baseName = (file.name || "plate-photo").replace(/\.[^.]+$/, "");
      return new File([blob], `${baseName}.jpg`, {
        type: "image/jpeg",
        lastModified: Date.now(),
      });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    // Fall back to uploading the untouched original file
    return file;
  }
}
