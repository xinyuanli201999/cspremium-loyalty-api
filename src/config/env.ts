import "dotenv/config";

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required(
    "DATABASE_URL",
    "postgresql://postgres:postgres@localhost:5432/loyalty_db"
  ),
  jwtSecret: required("JWT_SECRET", "dev-only-secret-change-me"),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "8h",
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:3000",
  uploadsDir: process.env.UPLOADS_DIR ?? "uploads",

  // S3 — deliberately NOT required() here. The server should start fine even
  // if image upload hasn't been configured yet; uploadService throws a clear
  // error only when someone actually tries to use it without these set.
  aws: {
    region: process.env.AWS_REGION ?? process.env.AWS_DEFAULT_REGION,
    // accessKeyId/secretAccessKey are OPTIONAL. If you're running on real AWS
    // compute (ECS, EC2, App Runner, Lambda) with an IAM role attached, leave
    // these unset — the SDK's default credential provider chain resolves
    // credentials from the role automatically. Only set these explicitly if
    // you're running somewhere that isn't AWS itself (e.g. this API hosted
    // on Render/Railway/Fly, talking to an AWS-hosted bucket).
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    // AWS_BUCKET_NAME is the name most platforms/tutorials use; S3_BUCKET_NAME
    // kept as a fallback for anyone who already set that instead.
    s3Bucket: process.env.AWS_BUCKET_NAME ?? process.env.S3_BUCKET_NAME,
    // Optional override for a CDN/custom domain in front of the bucket
    // (e.g. CloudFront). If unset, falls back to the standard virtual-hosted
    // S3 URL: https://{bucket}.s3.{region}.amazonaws.com/{key}
    s3PublicBaseUrl: process.env.S3_PUBLIC_BASE_URL,
  },
};

// Only the bucket name is truly required. Region and credentials are both
// resolvable by the AWS SDK itself when running on real AWS compute (ECS,
// EC2, App Runner, Lambda all expose region + role credentials to the SDK
// automatically) — see config/s3.ts for how those get left unset on purpose
// so the SDK's own default chains take over.
export function isS3Configured(): boolean {
  return Boolean(env.aws.s3Bucket);
}

export const isProd = env.nodeEnv === "production";
