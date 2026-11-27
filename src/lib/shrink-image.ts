// Scales a picked photo down before it is kept, so a logo and a header image
// fit comfortably in the browser's storage (about 5 MB for everything) instead
// of filling it with full-size camera pictures.

/** A data URL of `file`, no larger than `maxSide` pixels on its longest side. */
export async function shrinkImage(file: File, maxSide: number): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not available");
    context.drawImage(bitmap, 0, 0, width, height);
    // WebP keeps logo transparency at a small size. Browsers that cannot write
    // WebP hand back a PNG instead, which is still small at these dimensions.
    return canvas.toDataURL("image/webp", 0.85);
  } finally {
    bitmap.close();
  }
}
