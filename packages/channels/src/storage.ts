import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import { db, mediaAssets } from '@engage/db';

export function buildMediaObjectKey(workspaceId: string, assetId: string, filename: string): string {
  const safe = filename.split(/[\\/]/).pop()!.replace(/[^\w.\-]+/g, '_').replace(/^\.+/, '') || 'file';
  return `workspaces/${workspaceId}/${assetId}/${safe}`;
}

let s3: S3Client | undefined;
const client = () =>
  (s3 ??= new S3Client({
    region: process.env.S3_REGION ?? 'us-east-1',
    endpoint: process.env.S3_ENDPOINT,
    forcePathStyle: true, // MinIO
    credentials: { accessKeyId: process.env.S3_ACCESS_KEY ?? '', secretAccessKey: process.env.S3_SECRET_KEY ?? '' },
  }));

export async function createPresignedUpload(input: {
  workspaceId: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
}): Promise<{ uploadUrl: string; key: string; assetId: string }> {
  const assetId = randomUUID();
  const key = buildMediaObjectKey(input.workspaceId, assetId, input.filename);
  await db.insert(mediaAssets).values({
    id: assetId,
    workspaceId: input.workspaceId,
    s3Key: key,
    filename: input.filename,
    mimeType: input.contentType,
    sizeBytes: input.sizeBytes,
  });
  const uploadUrl = await getSignedUrl(
    client(),
    new PutObjectCommand({ Bucket: process.env.S3_BUCKET ?? 'engage', Key: key, ContentType: input.contentType, ContentLength: input.sizeBytes }),
    { expiresIn: 300 },
  );
  return { uploadUrl, key, assetId };
}
