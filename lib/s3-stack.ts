import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as ssm from "aws-cdk-lib/aws-ssm";

export interface S3StackProps extends cdk.StackProps {
  processedBucketName?: string;
}

export class S3Stack extends cdk.Stack {
  public readonly processedBucket: s3.Bucket;
  public readonly processedBucketParamName: string;

  constructor(scope: Construct, id: string, props?: S3StackProps) {
    super(scope, id, props);

    const processedBucketName = props?.processedBucketName;

    this.processedBucket = new s3.Bucket(this, "ReportsProcessedBucket", {
      bucketName: processedBucketName,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      objectOwnership: s3.ObjectOwnership.OBJECT_WRITER,
      versioned: true,
    });

    const processedParam = new ssm.StringParameter(this, "ProcessedBucketParam", {
      parameterName: "/serverless-reporting/processed-bucket",
      stringValue: this.processedBucket.bucketName,
      description: "Processed bucket name for Serverless Reporting Pipeline",
    });
    this.processedBucketParamName = processedParam.parameterName;

    new cdk.CfnOutput(this, "ReportsProcessedBucketName", { value: this.processedBucket.bucketName });
    new cdk.CfnOutput(this, "ProcessedBucketParamName", { value: this.processedBucketParamName });
  }
}