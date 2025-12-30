import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { DynamoStack } from '../lib/dynamo-stack';
import { LambdaStack } from '../lib/lambda-stack';
import { S3Stack } from '../lib/s3-stack';
import { StepFunctionsStack } from '../lib/step-functions-stack';
import { MainStack } from '../lib/main-stack';

const app = new cdk.App();

const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT || process.env.AWS_ACCOUNT_ID || '',
  region: process.env.CDK_DEFAULT_REGION || process.env.AWS_REGION || 'us-east-1',
};


const rawPrefix = process.env.RAW_PREFIX || 'raw/';
const rawBucketNameOverride = process.env.REPORTS_RAW_BUCKET || undefined;
const processedBucketName = process.env.REPORTS_PROCESSED_BUCKET || 'reports-processed';


const useFull = process.env.USE_FULL === '1' || process.env.USE_FULL === 'true';

if (useFull) {
 
  new MainStack(app, 'MainStack', {
    env,
    rawPrefix,
    rawBucketNameOverride,
    processedBucketName,
  });
} else {
  
  const dynamo = new DynamoStack(app, 'DynamoStack', { env });


  const s3Stack = new S3Stack(app, 'S3Stack', {
    env,
    processedBucketName,
  });


  const stepStack = new StepFunctionsStack(app, 'StepFunctionsStack', {
    env,
    processedBucket: s3Stack.processedBucket,
    rawPrefix,
    rawBucketName: rawBucketNameOverride,
  });

  const lambdaStack = new LambdaStack(app, 'LambdaStack', {
    env,
    dynamoTable: dynamo.table,
    rawBucketName: stepStack.rawBucket.bucketName,
    rawPrefix,
  });

  new cdk.CfnOutput(dynamo, 'TableName', { value: dynamo.table.tableName });
  new cdk.CfnOutput(lambdaStack, 'CronFunctionName', { value: lambdaStack.cronLambda.functionName });
}