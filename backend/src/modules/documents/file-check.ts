/** Accepted uploads, identified by their actual bytes — the file name and browser-declared type are not trusted. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

export type AllowedType = { mime: "application/pdf" | "image/jpeg" | "image/png" | "image/webp"; ext: "pdf" | "jpg" | "png" | "webp" }

export function sniffFileType(buf: Buffer): AllowedType | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString("latin1") === "%PDF-") return { mime: "application/pdf", ext: "pdf" }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" }
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" }
  if (buf.length >= 12 && buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return { mime: "image/webp", ext: "webp" }
  return null
}

/** A safe display name: no paths, no control characters, limited length. */
export function cleanFileName(name: string, ext: string) {
  const base = name.split(/[\\/]/).pop() ?? "file"
  const stem = base.replace(/\.[^.]*$/, "").replace(/[^\p{L}\p{N} ._()-]/gu, "_").trim().slice(0, 80) || "file"
  return `${stem}.${ext}`
}
