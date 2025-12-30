import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as s3 from "aws-cdk-lib/aws-s3";

export interface S3StackProps extends cdk.StackProps {
  processedBucketName?: string;
}

export class S3Stack extends cdk.Stack {
  public readonly processedBucket: s3.Bucket;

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

    new cdk.CfnOutput(this, "ReportsProcessedBucketName", { value: this.processedBucket.bucketName });
  }
}