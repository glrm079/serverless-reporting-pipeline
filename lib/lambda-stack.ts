import * as path from "path";
import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as iam from "aws-cdk-lib/aws-iam";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as destinations from "aws-cdk-lib/aws-lambda-destinations";
import * as logs from "aws-cdk-lib/aws-logs";
import { Table } from "aws-cdk-lib/aws-dynamodb";

export interface LambdaStackProps extends cdk.StackProps {
  dynamoTable: Table;
  rawBucket?: s3.Bucket;
  rawPrefix?: string;
}

export class LambdaStack extends cdk.Stack {
  public readonly cronLambda: lambda.Function;
  public readonly writerLambda: lambda.Function;

  constructor(scope: Construct, id: string, props: LambdaStackProps) {
    super(scope, id, props);

    const { dynamoTable, rawBucket, rawPrefix = "raw/" } = props;

    const cronDlq = new sqs.Queue(this, "CronDLQ", {
      retentionPeriod: cdk.Duration.days(14),
    });

    this.cronLambda = new lambda.Function(this, "CronCollectorFunction", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "index.handler",
      code: lambda.Code.fromAsset(
        path.join(__dirname, "..", "lambdas", "cron-collector")
      ),
      timeout: cdk.Duration.seconds(60),
      environment: {
        TABLE_NAME: dynamoTable.tableName,

        SSM_RAW_BUCKET_PARAM: "/serverless-reporting/raw-bucket",
        SSM_RAW_PREFIX_PARAM: "/serverless-reporting/raw-prefix",
        RAW_BUCKET: rawBucket ? rawBucket.bucketName : "",
        RAW_PREFIX: rawPrefix,
      },
      logRetention: logs.RetentionDays.ONE_WEEK,
    });

    new lambda.EventInvokeConfig(this, "CronInvokeConfig", {
      function: this.cronLambda,
      onFailure: new destinations.SqsDestination(cronDlq),
    });

    this.writerLambda = new lambda.Function(this, "WriterFunction", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "index.handler",
      code: lambda.Code.fromAsset(
        path.join(__dirname, "..", "lambdas", "writer")
      ),
      timeout: cdk.Duration.seconds(30),
      environment: {
        TABLE_NAME: dynamoTable.tableName,
      },
      logRetention: logs.RetentionDays.ONE_WEEK,
    });

    const rawBucketNameEnv = process.env.REPORTS_RAW_BUCKET ?? "";

    if (rawBucket) {
      rawBucket.grantPut(this.cronLambda);
    } else if (rawBucketNameEnv && rawBucketNameEnv !== "") {
      this.cronLambda.addToRolePolicy(
        new iam.PolicyStatement({
          actions: ["s3:PutObject", "s3:PutObjectAcl"],
          resources: [`arn:aws:s3:::${rawBucketNameEnv}/*`],
        })
      );
    } else {
    
      this.cronLambda.addToRolePolicy(
        new iam.PolicyStatement({
          actions: ["s3:PutObject", "s3:PutObjectAcl"],
          resources: [`arn:aws:s3:::*/*`],
        })
      );
      new cdk.CfnOutput(this, "WarningCronS3Wildcard", {
        value:
          "WARNING: CronCollectorFunction has S3 wildcard PutObject permission. Set REPORTS_RAW_BUCKET env or pass rawBucket to LambdaStack to restrict.",
      });
    }

    dynamoTable.grantReadData(this.cronLambda);
    dynamoTable.grantWriteData(this.writerLambda);


    const ssmPolicy = new iam.PolicyStatement({
      actions: ["ssm:GetParameter", "ssm:GetParameters"],
      resources: [
        `arn:aws:ssm:${cdk.Stack.of(this).region}:${
          cdk.Stack.of(this).account
        }:parameter/serverless-reporting/*`,
      ],
    });
    this.cronLambda.addToRolePolicy(ssmPolicy);
    this.writerLambda.addToRolePolicy(ssmPolicy);

    const rule = new events.Rule(this, "CronRuleEvery10Min", {
      schedule: events.Schedule.cron({ minute: "*/10" }),
      description: "Run cron collector every 10 minutes",
    });
    rule.addTarget(new targets.LambdaFunction(this.cronLambda));

    new cdk.CfnOutput(this, "WriterFunctionName", {
      value: this.writerLambda.functionName,
    });
    new cdk.CfnOutput(this, "CronDLQUrl", { value: cronDlq.queueUrl });
  }
}