import { S3Event, Context } from "aws-lambda";
import { SFNClient, StartExecutionCommand } from "@aws-sdk/client-sfn";
import { S3Client, HeadObjectCommand } from "@aws-sdk/client-s3";

const sfn = new SFNClient({});
const s3 = new S3Client({});

const STATE_MACHINE_ARN = process.env.STATE_MACHINE_ARN!;

const ALLOWED_PREFIX = process.env.RAW_PREFIX ?? "raw/";

export const handler = async (event: S3Event, _ctx: Context) => {
  console.log(
    JSON.stringify({
      level: "info",
      msg: "s3-trigger-received",
      records: event.Records.length,
    })
  );
  if (!STATE_MACHINE_ARN) {
    console.error(
      JSON.stringify({ level: "error", msg: "missing-state-machine-arn" })
    );
    throw new Error("Missing STATE_MACHINE_ARN env var");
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

      const payload = {
        bucket,
        key,
        triggeredAt: new Date().toISOString(),
      };

      await sfn.send(
        new StartExecutionCommand({
          stateMachineArn: STATE_MACHINE_ARN,
          input: JSON.stringify(payload),
        })
      );

      console.log(
        JSON.stringify({
          level: "info",
          msg: "started-state-machine",
          key,
          stateMachineArn: STATE_MACHINE_ARN,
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
