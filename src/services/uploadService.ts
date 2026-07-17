import { PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getS3Client } from "../config/s3";
import { env, isS3Configured } from "../config/env";
import { ApiError } from "../utils/errors";

function randomKey(folder: string, originalName: string): string {
  const ext = originalName.includes(".") ? originalName.slice(originalName.lastIndexOf(".")) : "";
  const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
  return `${folder}/${unique}${ext.toLowerCase()}`;
}

function publicUrlFor(key: string): string {
  if (env.aws.s3PublicBaseUrl) {
    return `${env.aws.s3PublicBaseUrl.replace(/\/$/, "")}/${key}`;
  }
  return `https://${env.aws.s3Bucket}.s3.${env.aws.region}.amazonaws.com/${key}`;
}

/**
 * Uploads a buffer to S3 under `folder/` and returns its public URL.
 * Throws a clear ApiError (rather than a raw AWS SDK error) if S3 hasn't
 * been configured, or if the upload itself fails.
 */
export async function uploadBufferToS3(
  buffer: Buffer,
  contentType: string,
  originalName: string,
  folder: string
): Promise<{ key: string; url: string }> {
  if (!isS3Configured()) {
    throw new ApiError(
      503,
      "Image upload isn't configured yet. Set AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and S3_BUCKET_NAME."
    );
  }

  const key = randomKey(folder, originalName);
  const client = getS3Client();

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: env.aws.s3Bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType,
        // No ACL here on purpose — buckets created since 2023 default to
        // "ACLs disabled" (Bucket owner enforced) and reject PutObject
        // requests that set one. Public read is granted via a bucket policy
        // instead (see the README for the exact policy JSON).
      })
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown S3 error";
    throw new ApiError(502, `Failed to upload image to S3: ${message}`);
  }

  return { key, url: publicUrlFor(key) };
}

export async function deleteFromS3(key: string): Promise<void> {
  if (!isS3Configured()) return;
  const client = getS3Client();
  try {
    await client.send(new DeleteObjectCommand({ Bucket: env.aws.s3Bucket, Key: key }));
  } catch {
    // Best-effort cleanup — a failed delete of an old/replaced image
    // shouldn't block the request that triggered it.
  }
}

/**
 * Extracts the S3 object key from a public URL produced by publicUrlFor(),
 * so a replaced image's old object can be cleaned up. Returns null for
 * anything that doesn't look like one of our own S3/CDN URLs (e.g. a
 * legacy local /uploads path from before this feature existed).
 */
export function keyFromPublicUrl(url: string | null): string | null {
  if (!url) return null;
  const base = env.aws.s3PublicBaseUrl?.replace(/\/$/, "");
  const prefix = base
    ? `${base}/`
    : env.aws.s3Bucket && env.aws.region
      ? `https://${env.aws.s3Bucket}.s3.${env.aws.region}.amazonaws.com/`
      : null;
  if (!prefix || !url.startsWith(prefix)) return null;
  return url.slice(prefix.length);
}
