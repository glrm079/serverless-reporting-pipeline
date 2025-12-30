import { S3Event, Context } from "aws-lambda";
import { SFNClient, StartExecutionCommand } from "@aws-sdk/client-sfn";
import { S3Client, HeadObjectCommand } from "@aws-sdk/client-s3";
import { SSMClient, GetParameterCommand } from "@aws-sdk/client-ssm";
import { CloudWatchClient, PutMetricDataCommand } from "@aws-sdk/client-cloudwatch";

const sfn = new SFNClient({});
const s3 = new S3Client({});
const ssm = new SSMClient({});
const cw = new CloudWatchClient({});

const ENV_STATE_MACHINE_ARN = process.env.STATE_MACHINE_ARN ?? "";
const SSM_STATE_MACHINE_PARAM = process.env.SSM_STATE_MACHINE_PARAM ?? "/serverless-reporting/state-machine-arn";
const ALLOWED_PREFIX = process.env.RAW_PREFIX ?? "raw/";

async function getStateMachineArn(): Promise<string> {
  if (ENV_STATE_MACHINE_ARN && ENV_STATE_MACHINE_ARN !== "") return ENV_STATE_MACHINE_ARN;
  const resp = await ssm.send(new GetParameterCommand({ Name: SSM_STATE_MACHINE_PARAM }));
  return resp.Parameter?.Value ?? "";
}

export const handler = async (event: S3Event, _ctx: Context) => {
  console.log(JSON.stringify({ level: "info", msg: "s3-trigger-received", records: event.Records.length }));
  const stateMachineArn = await getStateMachineArn();
  if (!stateMachineArn) {
    console.error(JSON.stringify({ level: "error", msg: "missing-state-machine-arn" }));
    throw new Error("Missing STATE_MACHINE_ARN");
  }

  for (const rec of event.Records) {
    const bucket = rec.s3.bucket.name;
    const key = decodeURIComponent(rec.s3.object.key.replace(/\+/g, " "));
    try {
      if (!key.startsWith(ALLOWED_PREFIX) || !key.toLowerCase().endsWith(".csv")) {
        console.log(JSON.stringify({ level: "info", msg: "skipping-file", key }));
        continue;
      }
      const head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      const size = head.ContentLength ?? 0;
      if (size === 0) {
        console.log(JSON.stringify({ level: "warn", msg: "empty-file-skip", key }));
        continue;
      }
      const payload = { bucket, key, triggeredAt: new Date().toISOString() };
      await sfn.send(new StartExecutionCommand({
        stateMachineArn,
        input: JSON.stringify(payload),
      }));


      await cw.send(new PutMetricDataCommand({
        Namespace: "ServerlessReportingPipeline",
        MetricData: [{
          MetricName: "StepExecutionsStarted",
          Value: 1,
          Unit: "Count",
          Dimensions: [{ Name: "Bucket", Value: bucket }]
        }]
      }));

      console.log(JSON.stringify({ level: "info", msg: "started-state-machine", key, stateMachineArn }));
    } catch (err) {
      console.error(JSON.stringify({ level: "error", msg: "s3-trigger-failed", key, error: String(err) }));
      throw err;
    }
  }
  return { status: "ok" };
};