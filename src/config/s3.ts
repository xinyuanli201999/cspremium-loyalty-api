import { S3Client } from "@aws-sdk/client-s3";
import { env } from "./env";

let client: S3Client | null = null;

/**
 * Lazily constructs the S3 client so importing this module never throws —
 * only calling getS3Client() without AWS env vars set does, with a clear
 * message, at the point something actually tries to use it.
 */
export function getS3Client(): S3Client {
  if (client) return client;

  if (!env.aws.region || !env.aws.accessKeyId || !env.aws.secretAccessKey) {
    throw new Error(
      "S3 is not configured. Set AWS_REGION, AWS_ACCESS_KEY_ID, and AWS_SECRET_ACCESS_KEY."
    );
  }

  client = new S3Client({
    region: env.aws.region,
    credentials: {
      accessKeyId: env.aws.accessKeyId,
      secretAccessKey: env.aws.secretAccessKey,
    },
  });

  return client;
}
