/**
 * Lightweight browser-side Canvas image compression before uploading to Supabase Storage.
 * Resizes oversized photos (max 1600px on the longer edge) and re-encodes to WebP/JPEG
 * while keeping small or already-optimized files untouched.
 */
export async function compressImageForUpload(
  file: File,
  options?: { maxDimension?: number; quality?: number },
): Promise<File> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return file;
  }
  if (!file.type.startsWith("image/") || file.size <= 350_000) {
    return file;
  }

  const maxDimension = options?.maxDimension ?? 1600;
  const quality = options?.quality ?? 0.82;

  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return file;
    }

    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
    bitmap.close();

    const targetMime =
      file.type === "image/png" || file.type === "image/webp"
        ? "image/webp"
        : "image/jpeg";

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetMime, quality),
    );

    if (!blob || blob.size >= file.size) {
      return file;
    }

    const ext = targetMime === "image/webp" ? "webp" : "jpg";
    const baseName = file.name.replace(/\.[^.]+$/, "") || "upload";
    return new File([blob], `${baseName}.${ext}`, { type: targetMime });
  } catch {
    return file;
  }
}
