import { env } from "../../../config/env.ts"
import { logger } from "../../../lib/logger.ts"
import { LocalStorage } from "./local.ts"
import { S3Storage } from "./s3.ts"
import type { StorageProvider } from "./types.ts"

let storage: StorageProvider | null = null

export function getStorage(): StorageProvider {
  if (storage) return storage
  if (env.STORAGE_PROVIDER === "s3") {
    if (!env.STORAGE_BUCKET || !env.STORAGE_ACCESS_KEY_ID || !env.STORAGE_SECRET_ACCESS_KEY) {
      throw new Error("STORAGE_PROVIDER=s3 needs STORAGE_BUCKET, STORAGE_ACCESS_KEY_ID and STORAGE_SECRET_ACCESS_KEY")
    }
    storage = new S3Storage({ bucket: env.STORAGE_BUCKET, endpoint: env.STORAGE_ENDPOINT, region: env.STORAGE_REGION, accessKeyId: env.STORAGE_ACCESS_KEY_ID, secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY })
  } else {
    storage = new LocalStorage(env.LOCAL_STORAGE_DIR)
    logger.info(`documents stored on local disk (${env.LOCAL_STORAGE_DIR}) — use STORAGE_PROVIDER=s3 in production`)
  }
  return storage
}

/** Tests use a temporary folder. */
export function setStorage(s: StorageProvider | null) {
  storage = s
}
