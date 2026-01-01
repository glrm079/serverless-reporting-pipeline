
const ENV_STATE_MACHINE_ARN = process.env.STATE_MACHINE_ARN ?? "";
const SSM_STATE_MACHINE_PARAM = process.env.SSM_STATE_MACHINE_PARAM ?? "/serverless-reporting/state-machine-arn";
import { SSMClient, GetParameterCommand } from "@aws-sdk/client-ssm";

const ssm = new SSMClient({});

export async function getStateMachineArn(): Promise<string> {
  if (ENV_STATE_MACHINE_ARN && ENV_STATE_MACHINE_ARN !== "") return ENV_STATE_MACHINE_ARN;
  const resp = await ssm.send(new GetParameterCommand({ Name: SSM_STATE_MACHINE_PARAM }));
  return resp.Parameter?.Value ?? "";
}