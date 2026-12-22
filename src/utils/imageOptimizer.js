/**
 * TyreSaathi Image Optimizer & Fast Upload Utility
 * Automatically compresses large mobile/camera photos to web-friendly JPEG
 * within target size limits and provides instant preview fallback.
 */

export function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function compressImage(file, maxWidth = 1000, maxHeight = 1000, quality = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file) {
      return reject(new Error("No file provided"));
    }

    // If explicitly a non-image MIME type, resolve directly with standard file reader
    if (file.type && !file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = (e) => resolve({ blob: file, dataUrl: e.target.result });
      reader.onerror = reject;
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = (event) => {
      const img = new Image();
      img.onerror = () => {
        // Fallback to raw dataUrl if image decode fails
        resolve({ blob: file, dataUrl: event.target.result });
      };
      img.onload = () => {
        try {
          let width = img.width;
          let height = img.height;

          if (!width || !height) {
            resolve({ blob: file, dataUrl: event.target.result });
            return;
          }

          if (width > height) {
            if (width > maxWidth) {
              height = Math.round((height * maxWidth) / width);
              width = maxWidth;
            }
          } else {
            if (height > maxHeight) {
              width = Math.round((width * maxHeight) / height);
              height = maxHeight;
            }
          }

          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);

          const dataUrl = canvas.toDataURL("image/jpeg", quality);

          canvas.toBlob(
            (blob) => {
              resolve({ blob: blob || file, dataUrl });
            },
            "image/jpeg",
            quality
          );
        } catch (e) {
          console.warn("Canvas compression fallback:", e);
          resolve({ blob: file, dataUrl: event.target.result });
        }
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Adaptive compression that ensures any large camera photo (>2MB) is automatically
 * compressed cleanly under `targetMaxBytes` (default: 2 MB) without rejecting the user.
 */
export async function compressImageWithinLimit(
  file,
  {
    targetMaxBytes = 2 * 1024 * 1024,
    maxWidth = 1400,
    maxHeight = 1400,
    initialQuality = 0.86,
  } = {}
) {
  const attempts = [
    { w: maxWidth, h: maxHeight, q: initialQuality },
    { w: Math.min(maxWidth, 1200), h: Math.min(maxHeight, 1200), q: 0.78 },
    { w: Math.min(maxWidth, 1000), h: Math.min(maxHeight, 1000), q: 0.70 },
    { w: Math.min(maxWidth, 840), h: Math.min(maxHeight, 840), q: 0.60 },
    { w: Math.min(maxWidth, 600), h: Math.min(maxHeight, 600), q: 0.52 },
  ];

  let result = await compressImage(file, attempts[0].w, attempts[0].h, attempts[0].q);

  for (let i = 1; i < attempts.length; i++) {
    const size = result?.blob?.size || 0;
    if (size > 0 && size <= targetMaxBytes) {
      break;
    }
    result = await compressImage(file, attempts[i].w, attempts[i].h, attempts[i].q);
  }

  return {
    ...result,
    originalSize: file?.size || 0,
    finalSize: result?.blob?.size || file?.size || 0,
    wasCompressed: (file?.size || 0) > (result?.blob?.size || 0),
  };
}
