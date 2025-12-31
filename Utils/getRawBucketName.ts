const RAW_BUCKET_ENV = process.env.RAW_BUCKET ?? "";
const SSM_RAW_BUCKET_PARAM =
  process.env.SSM_RAW_BUCKET_PARAM ?? "/serverless-reporting/raw-bucket";

import { SSMClient, GetParameterCommand } from "@aws-sdk/client-ssm";

const ssm = new SSMClient({});

export async function getRawBucketName(): Promise<string> {
  if (RAW_BUCKET_ENV && RAW_BUCKET_ENV !== "") return RAW_BUCKET_ENV;
  const resp = await ssm.send(
    new GetParameterCommand({ Name: SSM_RAW_BUCKET_PARAM })
  );
  return resp.Parameter?.Value ?? "";
}
