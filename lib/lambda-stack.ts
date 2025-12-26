import * as path from "path";
import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as s3n from "aws-cdk-lib/aws-s3-notifications";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as iam from "aws-cdk-lib/aws-iam";
import { Table } from "aws-cdk-lib/aws-dynamodb";

export interface LambdaStackProps extends cdk.StackProps {
  dynamoTable: Table;
  rawBucket: s3.Bucket;
  rawPrefix?: string;
}

export class LambdaStack extends cdk.Stack {
  public readonly cronLambda: lambda.Function;
  public readonly s3TriggerLambda: lambda.Function;

  constructor(scope: Construct, id: string, props: LambdaStackProps) {
    super(scope, id, props);

    const { dynamoTable, rawBucket, rawPrefix = "raw/" } = props;

    this.cronLambda = new lambda.Function(this, "CronCollectorFunction", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "index.handler",
      code: lambda.Code.fromAsset(
        path.join(__dirname, "..", "lambdas", "cron-collector")
      ),
      timeout: cdk.Duration.seconds(60),
      environment: {
        TABLE_NAME: dynamoTable.tableName,
        RAW_BUCKET: rawBucket.bucketName,
        RAW_PREFIX: rawPrefix,
      },
      logRetention: 7,
    });

    dynamoTable.grantReadData(this.cronLambda);
    rawBucket.grantPut(this.cronLambda);

    const rule = new events.Rule(this, "CronRuleEvery10Min", {
      schedule: events.Schedule.cron({ minute: "*/10" }),
      description: "Run cron collector every 10 minutes",
    });
    rule.addTarget(new targets.LambdaFunction(this.cronLambda));

    this.s3TriggerLambda = new lambda.Function(this, "S3TriggerFunction", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "index.handler",
      code: lambda.Code.fromAsset(
        path.join(__dirname, "..", "lambdas", "s3-trigger")
      ),
      timeout: cdk.Duration.seconds(20),
      environment: {},
      logRetention: 7,
    });

    rawBucket.addEventNotification(
      s3.EventType.OBJECT_CREATED,
      new s3n.LambdaDestination(this.s3TriggerLambda),
      { prefix: rawPrefix } as s3.NotificationKeyFilter
    );

    rawBucket.grantRead(this.s3TriggerLambda);
  }
}
