import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const s3 = new S3Client({});

const PROCESSED_BUCKET = process.env.PROCESSED_BUCKET!;

export const handler = async (event: any) => {
  console.log(JSON.stringify({ level: "info", msg: "save-to-s3-start" }));
  const csv = event.csv;
  if (!csv) throw new Error("Missing csv in input");

  const now = new Date().toISOString().slice(0, 10);
  const key = `processed/processed-report-${now}.csv`;

  await s3.send(new PutObjectCommand({
    Bucket: PROCESSED_BUCKET,
    Key: key,
    Body: csv,
    ContentType: "text/csv",
  }));

  console.log(JSON.stringify({ level: "info", msg: "save-to-s3-complete", key }));
  return { bucket: PROCESSED_BUCKET, key };
};