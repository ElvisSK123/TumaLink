import { mkdtemp, rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { cleanFileName, sniffFileType } from "./file-check.ts"
import { LocalStorage } from "./storage/local.ts"

const pdf = Buffer.from("%PDF-1.7\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\n")
const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00])
const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0x24, 0, 0, 0]), Buffer.from("WEBPVP8 ")])

describe("sniffFileType", () => {
  it("recognises PDF, JPEG, PNG and WebP by their bytes", () => {
    expect(sniffFileType(pdf)?.mime).toBe("application/pdf")
    expect(sniffFileType(jpg)?.mime).toBe("image/jpeg")
    expect(sniffFileType(png)?.mime).toBe("image/png")
    expect(sniffFileType(webp)?.mime).toBe("image/webp")
  })

  it("rejects everything else, whatever its name says", () => {
    expect(sniffFileType(Buffer.from("MZ\x90\x00 this is a windows program"))).toBeNull()
    expect(sniffFileType(Buffer.from("<svg onload=alert(1)>"))).toBeNull()
    expect(sniffFileType(Buffer.from("<html><script>"))).toBeNull()
    expect(sniffFileType(Buffer.alloc(0))).toBeNull()
  })
})

describe("cleanFileName", () => {
  it("drops folders and odd characters and uses the real extension", () => {
    expect(cleanFileName("C:\\Users\\me\\Insurance 2026.PDF", "pdf")).toBe("Insurance 2026.pdf")
    expect(cleanFileName("../../etc/passwd", "png")).toBe("passwd.png")
    expect(cleanFileName("licence<script>.exe", "jpg")).toBe("licence_script_.jpg")
    expect(cleanFileName("", "pdf")).toBe("file.pdf")
  })
})

describe("LocalStorage", () => {
  it("stores, reads and deletes, and refuses keys outside its folder", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "tl-store-"))
    try {
      const s = new LocalStorage(dir)
      await s.put("a/b/c.pdf", pdf)
      const got = await s.get("a/b/c.pdf")
      const chunks: Buffer[] = []
      for await (const ch of (got as { stream: AsyncIterable<Buffer> }).stream) chunks.push(ch)
      expect(Buffer.concat(chunks).equals(pdf)).toBe(true)
      await expect(s.put("../escape.pdf", pdf)).rejects.toThrow("Invalid storage key")
      await expect(s.put("a/b/c.pdf", pdf)).rejects.toThrow() // never overwrites
      await s.delete("a/b/c.pdf")
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
