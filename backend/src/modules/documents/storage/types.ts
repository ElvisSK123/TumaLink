import type { Readable } from "node:stream"

/** Where document bytes live. Swappable without touching the documents module. */
export interface StorageProvider {
  readonly name: string
  put(key: string, body: Buffer, contentType: string): Promise<void>
  /** Either a stream to send through the API, or a short-lived URL to redirect to. */
  get(key: string, fileName: string, contentType: string): Promise<{ stream: Readable } | { url: string }>
  delete(key: string): Promise<void>
}
