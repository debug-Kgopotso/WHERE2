export type PreparedEventImage = {
  blob: Blob;
  contentType: "image/webp" | "image/jpeg";
  extension: "webp" | "jpg";
};

async function loadImage(file: File) {
  try {
    return await createImageBitmap(file);
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error("unread"));
        element.src = url;
      });
      return await createImageBitmap(image);
    } catch {
      throw new Error("This picture could not be read. Try a different photo.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

async function encode(canvas: HTMLCanvasElement, type: "image/webp" | "image/jpeg") {
  for (const quality of [0.86, 0.74, 0.62, 0.5, 0.38]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    if (blob?.type === type && blob.size <= 512 * 1024) return blob;
  }
  return null;
}

export async function prepareEventImage(file: File): Promise<PreparedEventImage> {
  if (file.type && !file.type.startsWith("image/")) {
    throw new Error("Choose a picture file.");
  }
  if (file.size > 20 * 1024 * 1024) throw new Error("Choose a picture smaller than 20 MB.");

  const image = await loadImage(file);
  const scale = Math.min(1, 1600 / image.width, 1600 / image.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser could not process the picture.");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();

  const webp = await encode(canvas, "image/webp");
  if (webp) return { blob: webp, contentType: "image/webp", extension: "webp" };
  const jpeg = await encode(canvas, "image/jpeg");
  if (jpeg) return { blob: jpeg, contentType: "image/jpeg", extension: "jpg" };
  throw new Error("This picture could not be saved. Try a smaller photo.");
}
