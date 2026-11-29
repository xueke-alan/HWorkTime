import type { Screenshot } from "./template";

export async function readScreenshot(file: File): Promise<Screenshot> {
  if (
    !/^image\/(png|jpeg|webp)$/.test(file.type) ||
    file.size > 20 * 1024 * 1024
  )
    throw Error("invalidImage");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const width = image.naturalWidth,
      height = image.naturalHeight;
    if (!width || !height || width * height > 40000000)
      throw Error("invalidImage");
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw Error("invalidImage");
    context.drawImage(image, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(Error("invalidImage"))),
        "image/png",
      ),
    );
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function pastedImage(data: DataTransfer) {
  for (const item of Array.from(data.items))
    if (item.kind === "file" && item.type.startsWith("image/"))
      return item.getAsFile();
  return null;
}
