import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getProcessedBucket } from "../../Utils/getProcessedBucket";

const s3 = new S3Client({});

export const handler = async (event: any) => {
  const PROCESSED_BUCKET = await getProcessedBucket();
  const csv = event.csv;
  if (!csv) throw new Error("Missing csv in input");

  const now = new Date().toISOString().slice(0, 10);
  const key = `processed/processed-report-${now}.csv`;

  await s3.send(
    new PutObjectCommand({
      Bucket: PROCESSED_BUCKET,
      Key: key,
      Body: csv,
      ContentType: "text/csv",
    })
  );

  const emf = {
    _aws: {
      Timestamp: Date.now(),
      CloudWatchMetrics: [
        [
          {
            Namespace: "ServerlessReporting",
            Metrics: [{ Name: "FinalProcessedFiles", Unit: "Count" }],
            Dimensions: [["functionName"]],
          },
        ],
      ],
    },
    functionName: process.env.AWS_LAMBDA_FUNCTION_NAME,
    FinalProcessedFiles: 1,
  };
  console.log(JSON.stringify(emf));

  console.log(
    JSON.stringify({ level: "info", msg: "save-to-s3-complete", key })
  );
  return { bucket: PROCESSED_BUCKET, key };
};
