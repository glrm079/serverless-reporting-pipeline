import { S3Event, Context } from "aws-lambda";
import { SFNClient, StartExecutionCommand } from "@aws-sdk/client-sfn";
import { S3Client, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getStateMachineArn } from "../../Utils/getStateMachineArn";

const sfn = new SFNClient({});
const s3 = new S3Client({});

const ALLOWED_PREFIX = process.env.RAW_PREFIX ?? "raw/";

function emitProcessedFileMetric() {
  const emf = {
    _aws: {
      Timestamp: Date.now(),
      CloudWatchMetrics: [
        [
          {
            Namespace: "ServerlessReporting",
            Metrics: [{ Name: "S3TriggerStarts", Unit: "Count" }],
            Dimensions: [["functionName"]],
          },
        ],
      ],
    },
    functionName: process.env.AWS_LAMBDA_FUNCTION_NAME,
    S3TriggerStarts: 1,
  };
  console.log(JSON.stringify(emf));
}

export const handler = async (event: S3Event, _ctx: Context) => {
  console.log(
    JSON.stringify({
      level: "info",
      msg: "s3-trigger-received",
      records: event.Records.length,
    })
  );
  const stateMachineArn = await getStateMachineArn();
  if (!stateMachineArn) {
    console.error(
      JSON.stringify({ level: "error", msg: "missing-state-machine-arn" })
    );
    throw new Error("Missing STATE_MACHINE_ARN");
  }

  for (const rec of event.Records) {
    const bucket = rec.s3.bucket.name;
    const key = decodeURIComponent(rec.s3.object.key.replace(/\+/g, " "));
    try {
      if (
        !key.startsWith(ALLOWED_PREFIX) ||
        !key.toLowerCase().endsWith(".csv")
      ) {
        console.log(
          JSON.stringify({ level: "info", msg: "skipping-file", key })
        );
        continue;
      }
      const head = await s3.send(
        new HeadObjectCommand({ Bucket: bucket, Key: key })
      );
      const size = head.ContentLength ?? 0;
      if (size === 0) {
        console.log(
          JSON.stringify({ level: "warn", msg: "empty-file-skip", key })
        );
        continue;
      }
      const payload = { bucket, key, triggeredAt: new Date().toISOString() };
      await sfn.send(
        new StartExecutionCommand({
          stateMachineArn,
          input: JSON.stringify(payload),
        })
      );

      emitProcessedFileMetric();

      console.log(
        JSON.stringify({
          level: "info",
          msg: "started-state-machine",
          key,
          stateMachineArn,
        })
      );
    } catch (err) {
      console.error(
        JSON.stringify({
          level: "error",
          msg: "s3-trigger-failed",
          key,
          error: String(err),
        })
      );
      throw err;
    }
  }
  return { status: "ok" };
};
