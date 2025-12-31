import { SSMClient, GetParameterCommand } from "@aws-sdk/client-ssm";

const ssm = new SSMClient({});

const PROCESSED_BUCKET_ENV = process.env.PROCESSED_BUCKET ?? "";
const SSM_PROCESSED_BUCKET_PARAM =
  process.env.SSM_PROCESSED_BUCKET_PARAM ??
  "/serverless-reporting/processed-bucket";

export async function getProcessedBucket(): Promise<string> {
  if (PROCESSED_BUCKET_ENV && PROCESSED_BUCKET_ENV !== "")
    return PROCESSED_BUCKET_ENV;
  const resp = await ssm.send(
    new GetParameterCommand({ Name: SSM_PROCESSED_BUCKET_PARAM })
  );
  return resp.Parameter?.Value ?? "";
}
