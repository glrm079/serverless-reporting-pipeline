import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import { DynamoStack } from "./dynamo-stack";

export interface MainStackProps extends cdk.StackProps {}

export class MainStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: MainStackProps) {
    super(scope, id, props);

    const dynamo = new DynamoStack(this, "DynamoStack");

    new cdk.CfnOutput(this, "TableName", { value: dynamo.table.tableName });
  }
}
