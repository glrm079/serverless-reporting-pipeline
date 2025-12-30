import { DynamoDBClient, ScanCommand } from "@aws-sdk/client-dynamodb";
dadimport { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { unmarshall } from "@aws-sdk/util-dynamodb";
import { toCsv } from "../../Utils/ToCsv";
import { SSMClient, GetParameterCommand } from "@aws-sdk/client-ssm";
import { CloudWatchClient, PutMetricDataCommand } from "@aws-sdk/client-cloudwatch";

const ddb = new DynamoDBClient({});
const s3 = new S3Client({});
const ssm = new SSMClient({});
const cw = new CloudWatchClient({});

const TABLE_NAME = process.env.TABLE_NAME!;
const RAW_BUCKET_ENV = process.env.RAW_BUCKET ?? "";
const SSM_RAW_BUCKET_PARAM = process.env.SSM_RAW_BUCKET_PARAM ?? "/serverless-reporting/raw-bucket";
const SSM_RAW_PREFIX_PARAM = process.env.SSM_RAW_PREFIX_PARAM ?? "/serverless-reporting/raw-prefix";
const RAW_PREFIX_ENV = process.env.RAW_PREFIX ?? "raw/";

async function getRawBucketName(): Promise<string> {
  if (RAW_BUCKET_ENV && RAW_BUCKET_ENV !== "") return RAW_BUCKET_ENV;
  const resp = await ssm.send(new GetParameterCommand({ Name: SSM_RAW_BUCKET_PARAM }));
  return resp.Parameter?.Value ?? "";
}

async function getRawPrefix(): Promise<string> {
  if (RAW_PREFIX_ENV && RAW_PREFIX_ENV !== "") return RAW_PREFIX_ENV;
  const resp = await ssm.send(new GetParameterCommand({ Name: SSM_RAW_PREFIX_PARAM }));
  return resp.Parameter?.Value ?? "raw/";
}

export const handler = async (_event: any = {}) => {
  const start = Date.now();
  console.log(JSON.stringify({ level: "info", msg: "cron-start" }));

  const rawBucketName = await getRawBucketName();
  const rawPrefix = await getRawPrefix();

  if (!TABLE_NAME || !rawBucketName) {
    console.error(JSON.stringify({ level: "error", msg: "missing-env", TABLE_NAME: TABLE_NAME ?? null, RAW_BUCKET: rawBucketName ?? null }));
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
    const key = `${rawPrefix}${filename}`;

    await s3.send(new PutObjectCommand({
      Bucket: rawBucketName,
      Key: key,
      Body: csv,
      ContentType: "text/csv"
    }));

  
    await cw.send(new PutMetricDataCommand({
      Namespace: "ServerlessReportingPipeline",
      MetricData: [{
        MetricName: "RawReportsUploaded",
        Value: 1,
        Unit: "Count",
        Dimensions: [{ Name: "Bucket", Value: rawBucketName }]
      }]
    }));

    console.log(JSON.stringify({ level: "info", msg: "upload-complete", key, records: items.length, durationMs: Date.now() - start }));
    return { uploaded: true, key, records: items.length };
  } catch (error) {
    console.error(JSON.stringify({ level: "error", msg: "cron-failed", error: String(error) }));
    throw error;
  }
};