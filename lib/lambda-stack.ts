import * as path from "path";
import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as iam from "aws-cdk-lib/aws-iam";
import { Table } from "aws-cdk-lib/aws-dynamodb";

export interface LambdaStackProps extends cdk.StackProps {
  dynamoTable: Table;
  rawBucketName?: string;
  rawPrefix?: string;
}

export class LambdaStack extends cdk.Stack {
  public readonly cronLambda: lambda.Function;

  constructor(scope: Construct, id: string, props: LambdaStackProps) {
    super(scope, id, props);

    const { dynamoTable, rawBucketName, rawPrefix = "raw/" } = props;

    this.cronLambda = new lambda.Function(this, "CronCollectorFunction", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "index.handler",
      code: lambda.Code.fromAsset(path.join(__dirname, "..", "lambdas", "cron-collector")),
      timeout: cdk.Duration.seconds(60),
      environment: {
        TABLE_NAME: dynamoTable.tableName,
        RAW_BUCKET: rawBucketName ?? "",
        RAW_PREFIX: rawPrefix,
      },
      logRetention: 7,
    });

    
    
    if (rawBucketName) {
      this.cronLambda.addToRolePolicy(new iam.PolicyStatement({
        actions: ['s3:PutObject', 's3:PutObjectAcl'],
        resources: [`arn:aws:s3:::${rawBucketName}/*`],
      }));
    }

 
    dynamoTable.grantReadData(this.cronLambda);

  
    const rule = new events.Rule(this, "CronRuleEvery10Min", {
      schedule: events.Schedule.cron({ minute: "*/10" }),
      description: "Run cron collector every 10 minutes",
    });
    rule.addTarget(new targets.LambdaFunction(this.cronLambda));
  }
}