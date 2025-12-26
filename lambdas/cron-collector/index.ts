import { DynamoDBClient, ScanCommand } from "@aws-sdk/client-dynamodb";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { unmarshall } from "@aws-sdk/util-dynamodb";
import { toCsv } from "../../Utils/ToCsv";

const ddb = new DynamoDBClient({});
const s3 = new S3Client({});

const TABLE_NAME = process.env.TABLE_NAME!;
const RAW_BUCKET = process.env.RAW_BUCKET!;
const RAW_PREFIX = process.env.RAW_PREFIX ?? "raw/";

export const handler = async (_event: any = {}) => {
  const start = Date.now();
  console.log(JSON.stringify({ level: "info", msg: "cron-start" }));

  if (!TABLE_NAME || !RAW_BUCKET) {
    console.error(JSON.stringify({ level: "error", msg: "missing-env", TABLE_NAME: TABLE_NAME ?? null, RAW_BUCKET: RAW_BUCKET ?? null }));
    throw new Error("Missing required env vars TABLE_NAME or RAW_BUCKET");
  }

  try {
    const items: Record<string, any>[] = [];
    let ExclusiveStartKey: any = undefined;

    do {
      const resp = await ddb.send(new ScanCommand({
        TableName: TABLE_NAME,
        ExclusiveStartKey,
      }));
      const page = (resp.Items ?? []).map(i => unmarshall(i));
      items.push(...page);
      ExclusiveStartKey = (resp as any).LastEvaluatedKey;
    } while (ExclusiveStartKey);

    console.log(JSON.stringify({ level: "info", msg: "scan-complete", count: items.length }));

    if (items.length === 0) {
      console.log(JSON.stringify({ level: "info", msg: "no-records-skip-upload" }));
      return { uploaded: false, records: 0 };
    }

    const csv = toCsv(items);

    const now = new Date();
    const datePart = now.toISOString().slice(0, 10);
    const filename = `raw-report-${datePart}.csv`;
    const key = `${RAW_PREFIX}${filename}`;

    await s3.send(new PutObjectCommand({
      Bucket: RAW_BUCKET,
      Key: key,
      Body: csv,
      ContentType: "text/csv"
    }));

    console.log(JSON.stringify({ level: "info", msg: "upload-complete", key, records: items.length, durationMs: Date.now() - start }));
    return { uploaded: true, key, records: items.length };
  } catch (error) {
    console.error(JSON.stringify({ level: "error", msg: "cron-failed", error: String(error) }));
    throw error;
  }
};
