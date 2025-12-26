import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as s3 from "aws-cdk-lib/aws-s3";


export interface S3StackProps extends cdk.StackProps {
  rawBucketName?: string;
  processedBucketName?: string;
}

export class S3Stack extends cdk.Stack {
  public readonly rawBucket: s3.Bucket;

  constructor(scope: Construct, id: string, props?: S3StackProps) {
    super(scope, id, props);
    this.rawBucket = new s3.Bucket(this, "ReportsRawBucket", {
      bucketName: `reports-${cdk.Stack.of(this).account}-${
        cdk.Stack.of(this).region
      }`,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });
  }
}
