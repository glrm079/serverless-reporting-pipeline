import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { SSMClient, GetParameterCommand } from "@aws-sdk/client-ssm";
import { CloudWatchClient, PutMetricDataCommand } from "@aws-sdk/client-cloudwatch";

const s3 = new S3Client({});
const ssm = new SSMClient({});
const cw = new CloudWatchClient({});

const PROCESSED_BUCKET_ENV = process.env.PROCESSED_BUCKET ?? "";
const SSM_PROCESSED_BUCKET_PARAM = process.env.SSM_PROCESSED_BUCKET_PARAM ?? "/serverless-reporting/processed-bucket";

async function getProcessedBucket(): Promise<string> {
  if (PROCESSED_BUCKET_ENV && PROCESSED_BUCKET_ENV !== "") return PROCESSED_BUCKET_ENV;
  const resp = await ssm.send(new GetParameterCommand({ Name: SSM_PROCESSED_BUCKET_PARAM }));
  return resp.Parameter?.Value ?? "";
}

export const handler = async (event: any) => {
  const PROCESSED_BUCKET = await getProcessedBucket();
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

 
  await cw.send(new PutMetricDataCommand({
    Namespace: "ServerlessReportingPipeline",
    MetricData: [{
      MetricName: "ProcessedReportsSaved",
      Value: 1,
      Unit: "Count",
      Dimensions: [{ Name: "Bucket", Value: PROCESSED_BUCKET }]
    }]
  }));

  console.log(JSON.stringify({ level: "info", msg: "save-to-s3-complete", key }));
  return { bucket: PROCESSED_BUCKET, key };
};