const SSM_RAW_PREFIX_PARAM =
  process.env.SSM_RAW_PREFIX_PARAM ?? "/serverless-reporting/raw-prefix";
const RAW_PREFIX_ENV = process.env.RAW_PREFIX ?? "raw/";
import { SSMClient, GetParameterCommand } from "@aws-sdk/client-ssm";

const ssm = new SSMClient({});

export async function getRawPrefix(): Promise<string> {
  if (RAW_PREFIX_ENV && RAW_PREFIX_ENV !== "") return RAW_PREFIX_ENV;
  const resp = await ssm.send(
    new GetParameterCommand({ Name: SSM_RAW_PREFIX_PARAM })
  );
  return resp.Parameter?.Value ?? "raw/";
}
