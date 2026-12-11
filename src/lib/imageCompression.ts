export interface CompressedProofResult {
  file: File;
  originalBytes: number;
  finalBytes: number;
  wasCompressed: boolean;
  width?: number;
  height?: number;
}

const MAX_DIMENSION = 1440;
const SKIP_IF_UNDER_BYTES = 160 * 1024; // 160 KB already fast enough

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function decodeImageDimensions(
  file: File
): Promise<{
  width: number;
  height: number;
  drawToCanvas: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        drawToCanvas: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => {
          try {
            bitmap.close();
          } catch {
            // ignore
          }
        },
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return await new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        drawToCanvas: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Unable to decode image"));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Compresses mobile/desktop task proof screenshots cleanly before uploading to Supabase Storage.
 * - Resizes longest side to max 1440px while preserving text clarity for verification.
 * - Encodes to WebP (q=0.80) or JPEG (q=0.82) fallback — valid magic bytes & extension preserved.
 * - Never enlarges an already small image.
 */
export async function compressProofImage(file: File): Promise<CompressedProofResult> {
  const originalBytes = file.size;

  if (typeof document === "undefined") {
    return { file, originalBytes, finalBytes: originalBytes, wasCompressed: false };
  }

  let decoded: Awaited<ReturnType<typeof decodeImageDimensions>> | null = null;
  try {
    decoded = await decodeImageDimensions(file);
    const { width, height } = decoded;
    if (!width || !height) {
      return { file, originalBytes, finalBytes: originalBytes, wasCompressed: false };
    }

    const longestSide = Math.max(width, height);
    if (originalBytes <= SKIP_IF_UNDER_BYTES && longestSide <= MAX_DIMENSION) {
      return { file, originalBytes, finalBytes: originalBytes, wasCompressed: false, width, height };
    }

    const scale = longestSide > MAX_DIMENSION ? MAX_DIMENSION / longestSide : 1;
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) {
      return { file, originalBytes, finalBytes: originalBytes, wasCompressed: false, width, height };
    }

    // White matte background prevents black transparency artifacts when PNG -> WebP/JPEG
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    decoded.drawToCanvas(ctx, targetW, targetH);

    let encodedBlob = await canvasToBlob(canvas, "image/webp", 0.80);
    let outExt = "webp";
    let outMime = "image/webp";

    if (!encodedBlob || encodedBlob.type !== "image/webp" || encodedBlob.size < 64) {
      encodedBlob = await canvasToBlob(canvas, "image/jpeg", 0.82);
      outExt = "jpg";
      outMime = "image/jpeg";
    }

    if (!encodedBlob || encodedBlob.size < 64) {
      return { file, originalBytes, finalBytes: originalBytes, wasCompressed: false, width, height };
    }

    // Only keep compressed output if it meaningfully saves bytes OR original was oversized/high-res
    if (encodedBlob.size >= originalBytes * 0.95 && longestSide <= MAX_DIMENSION) {
      return { file, originalBytes, finalBytes: originalBytes, wasCompressed: false, width, height };
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "proof";
    const compressedFile = new File([encodedBlob], `${baseName}.${outExt}`, {
      type: outMime,
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      originalBytes,
      finalBytes: compressedFile.size,
      wasCompressed: compressedFile.size < originalBytes,
      width: targetW,
      height: targetH,
    };
  } catch {
    return { file, originalBytes, finalBytes: originalBytes, wasCompressed: false };
  } finally {
    decoded?.cleanup();
  }
}

export async function computeFileSha256Hex(file: Blob): Promise<string | undefined> {
  try {
    if (typeof window === "undefined" || !window.crypto?.subtle) return undefined;
    const buf = await file.arrayBuffer();
    const digest = await window.crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return undefined;
  }
}
