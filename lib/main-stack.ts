import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import { DynamoStack } from "./dynamo-stack";
import { S3Stack } from "./s3-stack";
import { StepFunctionsStack } from "./step-functions-stack";
import { LambdaStack } from "./lambda-stack";

export interface MainStackProps extends cdk.StackProps {
  rawPrefix?: string;
  rawBucketNameOverride?: string;
  processedBucketName?: string;
}

export class MainStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: MainStackProps) {
    super(scope, id, props);

    const env = props?.env;

    const dynamo = new DynamoStack(this, "DynamoStackNested", { env });

    const s3Stack = new S3Stack(this, "S3StackNested", {
      env,
      processedBucketName: props?.processedBucketName,
    });

    const stepStack = new StepFunctionsStack(this, "StepFunctionsStackNested", {
      env,
      processedBucket: s3Stack.processedBucket,
      rawPrefix: props?.rawPrefix,
      rawBucketName: props?.rawBucketNameOverride,
    });

    const lambdaStack = new LambdaStack(this, "LambdaStackNested", {
      env,
      dynamoTable: dynamo.table,
      rawBucketName: stepStack.rawBucket.bucketName,
      rawPrefix: props?.rawPrefix,
    });

    new cdk.CfnOutput(this, "RawBucketName", {
      value: stepStack.rawBucket.bucketName,
    });
    new cdk.CfnOutput(this, "ProcessedBucketName", {
      value: s3Stack.processedBucket.bucketName,
    });
    new cdk.CfnOutput(this, "StateMachineArn", {
      value: stepStack.stateMachine.stateMachineArn,
    });
  }
}
