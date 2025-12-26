import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import { DynamoStack } from "./dynamo-stack";
import { S3Stack } from "./s3-stack";
import { LambdaStack } from "./lambda-stack";

export interface MainStackProps extends cdk.StackProps {}

export class MainStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: MainStackProps) {
    super(scope, id, props);
    
    const dynamo = new DynamoStack(this, "DynamoStack");
    const s3stack = new S3Stack(this, "S3Stack", {});

    const lambdaStack = new LambdaStack(this, "LambdaStack", {
      dynamoTable: dynamo.table,
      rawBucket: s3stack.rawBucket,
      rawPrefix: "raw/",
    });

    new cdk.CfnOutput(this, "TableName", {
      value: dynamo.table.tableName,
    });
    new cdk.CfnOutput(this, "ReportsRawBucketName", {
      value: s3stack.rawBucket.bucketName,
    });
    new cdk.CfnOutput(this, "CronFunctionName", {
      value: lambdaStack.cronLambda.functionName,
    });
  }
}
