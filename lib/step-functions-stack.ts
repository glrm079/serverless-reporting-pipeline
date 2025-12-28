import * as path from "path";
import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as sfn from "aws-cdk-lib/aws-stepfunctions";
import * as tasks from "aws-cdk-lib/aws-stepfunctions-tasks";
import * as s3 from "aws-cdk-lib/aws-s3";

export interface StepFunctionsStackProps extends cdk.StackProps {
  rawBucket: s3.Bucket;
  processedBucket: s3.Bucket;
}

export class StepFunctionsStack extends cdk.Stack {
  public readonly stateMachine: sfn.StateMachine;

  constructor(scope: Construct, id: string, props: StepFunctionsStackProps) {
    super(scope, id, props);
    const { rawBucket, processedBucket } = props;

    const readCsv = new lambda.Function(this, "ReadCsvLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "read-csv.handler",
      code: lambda.Code.fromAsset(
        path.join(__dirname, "..", "lambdas", "step")
      ),
      timeout: cdk.Duration.seconds(30),
      environment: {
        RAW_BUCKET: rawBucket.bucketName,
      },
    });

    const aggregate = new lambda.Function(this, "AggregateLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "aggregate.handler",
      code: lambda.Code.fromAsset(
        path.join(__dirname, "..", "lambdas", "step")
      ),
      timeout: cdk.Duration.seconds(20),
    });

    const generateFinal = new lambda.Function(this, "GenerateFinalLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "generate-final-csv.handler",
      code: lambda.Code.fromAsset(
        path.join(__dirname, "..", "lambdas", "step")
      ),
      timeout: cdk.Duration.seconds(20),
    });

    const saveToS3 = new lambda.Function(this, "SaveToS3Lambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "save-to-s3.handler",
      code: lambda.Code.fromAsset(
        path.join(__dirname, "..", "lambdas", "step")
      ),
      timeout: cdk.Duration.seconds(30),
      environment: {
        PROCESSED_BUCKET: processedBucket.bucketName,
      },
    });

    rawBucket.grantRead(readCsv);
    processedBucket.grantPut(saveToS3);

    const readTask = new tasks.LambdaInvoke(this, "ReadCSVFromS3", {
      lambdaFunction: readCsv,
      outputPath: "$.Payload",
      payloadResponseOnly: true,
    });

    const aggregateTask = new tasks.LambdaInvoke(this, "AggregateData", {
      lambdaFunction: aggregate,
      outputPath: "$.Payload",
      payloadResponseOnly: true,
    });

    const generateTask = new tasks.LambdaInvoke(this, "GenerateFinalCSV", {
      lambdaFunction: generateFinal,
      outputPath: "$.Payload",
      payloadResponseOnly: true,
    });

    const saveTask = new tasks.LambdaInvoke(this, "SaveToS3", {
      lambdaFunction: saveToS3,
      outputPath: "$.Payload",
      payloadResponseOnly: true,
    });

    const failure = new sfn.Fail(this, "Failure", {
      cause: "ProcessingFailed",
      error: "StepFailed",
    });

    const chain = sfn.Chain.start(
      readTask
        .addRetry({
          maxAttempts: 2,
          backoffRate: 2,
          interval: cdk.Duration.seconds(2),
        })
        .addCatch(failure, { errors: ["States.TaskFailed"] })
        .next(
          aggregateTask
            .addRetry({
              maxAttempts: 2,
              backoffRate: 2,
              interval: cdk.Duration.seconds(1),
            })
            .addCatch(failure, { errors: ["States.TaskFailed"] })
        )
        .next(
          generateTask
            .addRetry({
              maxAttempts: 2,
              backoffRate: 2,
              interval: cdk.Duration.seconds(1),
            })
            .addCatch(failure, { errors: ["States.TaskFailed"] })
        )
        .next(
          saveTask
            .addRetry({
              maxAttempts: 2,
              backoffRate: 2,
              interval: cdk.Duration.seconds(1),
            })
            .addCatch(failure, { errors: ["States.TaskFailed"] })
        )
        .next(new sfn.Succeed(this, "Success"))
    );

    this.stateMachine = new sfn.StateMachine(
      this,
      "ReportProcessingStateMachine",
      {
        definition: chain,
        timeout: cdk.Duration.minutes(15),
        stateMachineType: sfn.StateMachineType.STANDARD,
      }
    );

    new cdk.CfnOutput(this, "StateMachineArn", {
      value: this.stateMachine.stateMachineArn,
    });
  }
}
