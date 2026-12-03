import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"
import type { StorageProvider } from "./types.ts"

/**
 * Cloudflare R2 / Amazon S3 storage. The bucket stays private; downloads use links that expire after 5 minutes.
 * Not yet exercised against a real bucket — it switches on only when STORAGE_PROVIDER=s3 and keys are set.
 */
export class S3Storage implements StorageProvider {
  readonly name = "s3"
  private readonly client: S3Client
  private readonly bucket: string

  constructor(cfg: { bucket: string; endpoint?: string; region: string; accessKeyId: string; secretAccessKey: string }) {
    this.bucket = cfg.bucket
    this.client = new S3Client({
      region: cfg.region,
      endpoint: cfg.endpoint,
      credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
    })
  }

  async put(key: string, body: Buffer, contentType: string) {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }))
  }

  async get(key: string, fileName: string, contentType: string) {
    const url = await getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucket, Key: key, ResponseContentType: contentType, ResponseContentDisposition: `inline; filename="${fileName.replace(/[^\w.\- ]/g, "_")}"` }),
      { expiresIn: 300 },
    )
    return { url }
  }

  async delete(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }))
  }
}
