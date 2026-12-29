import "server-only";
import sharp from "sharp";

export const maxSize = 12 * 1024 * 1024;

export async function preparePhoto(file: File) {
  if (!file.size || file.size > maxSize) return null;
  try {
    const input = sharp(await file.arrayBuffer(), { limitInputPixels: 52_000_000 });
    const { format } = await input.metadata();
    if (!["jpeg", "png", "webp"].includes(format)) return null;
    return await input.rotate()
      .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 87 }).toBuffer();
  } catch {
    return null;
  }
}
