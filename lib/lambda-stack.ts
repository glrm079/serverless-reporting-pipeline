import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as nodeLambda from "aws-cdk-lib/aws-lambda-nodejs";
import * as path from "path";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as iam from "aws-cdk-lib/aws-iam";
import { Table } from "aws-cdk-lib/aws-dynamodb";

export interface LambdaStackProps extends cdk.StackProps {
  dynamoTable: Table;
  rawBucket: s3.IBucket;
  schedule?: events.Schedule;
  rawPrefix?: string;
}

export class LambdaStack extends cdk.Stack {
  public readonly cronLambda: nodeLambda.NodejsFunction;

  constructor(scope: Construct, id: string, props: LambdaStackProps) {
    super(scope, id, props);

    const rawPrefix = props.rawPrefix ?? "raw/";

    this.cronLambda = new nodeLambda.NodejsFunction(this, "CronCollectorFn", {
      entry: path.join(
        __dirname,
        "..",
        "lambdas",
        "cron-collector",
        "index.ts"
      ),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_18_X,
      timeout: cdk.Duration.seconds(60),
      memorySize: 256,
      environment: {
        TABLE_NAME: props.dynamoTable.tableName,
        RAW_BUCKET: props.rawBucket.bucketName,
        RAW_PREFIX: rawPrefix,
      },
    });

    props.dynamoTable.grantReadData(this.cronLambda);

    const s3PutPolicy = new iam.PolicyStatement({
      actions: ["s3:PutObject"],
      resources: [props.rawBucket.bucketArn + "/" + rawPrefix + "*"],
      effect: iam.Effect.ALLOW,
    });
    this.cronLambda.addToRolePolicy(s3PutPolicy);

    const schedule = props.schedule ?? events.Schedule.cron({ minute: "0/10" });
    const rule = new events.Rule(this, "CronCollectorRule", {
      schedule,
      ruleName: "CronCollectorRule",
    });
    rule.addTarget(new targets.LambdaFunction(this.cronLambda));

    new cdk.CfnOutput(this, "CronFunctionName", {
      value: this.cronLambda.functionName,
    });
  }
}
