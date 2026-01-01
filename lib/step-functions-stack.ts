import * as path from "path";
import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as s3n from "aws-cdk-lib/aws-s3-notifications";
import * as sfn from "aws-cdk-lib/aws-stepfunctions";
import * as tasks from "aws-cdk-lib/aws-stepfunctions-tasks";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as destinations from "aws-cdk-lib/aws-lambda-destinations";
import * as ssm from "aws-cdk-lib/aws-ssm";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as cwActions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as sns from "aws-cdk-lib/aws-sns";
import * as iam from "aws-cdk-lib/aws-iam";
import * as logs from "aws-cdk-lib/aws-logs";

export interface StepFunctionsStackProps extends cdk.StackProps {
  processedBucket: s3.Bucket;
  rawBucketName?: string;
  rawPrefix?: string;
}

export class StepFunctionsStack extends cdk.Stack {
  public readonly rawBucket: s3.Bucket;
  public readonly s3TriggerLambda: lambda.Function;
  public readonly readCsvLambda: lambda.Function;
  public readonly aggregateLambda: lambda.Function;
  public readonly generateFinalLambda: lambda.Function;
  public readonly saveToS3Lambda: lambda.Function;
  public readonly stateMachine: sfn.StateMachine;

  constructor(scope: Construct, id: string, props: StepFunctionsStackProps) {
    super(scope, id, props);

    const processedBucket = props.processedBucket;
    const rawPrefix = props.rawPrefix ?? "raw/";
    const rawBucketName = props.rawBucketName;

    this.rawBucket = new s3.Bucket(this, "ReportsRawBucket", {
      bucketName: rawBucketName,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      objectOwnership: s3.ObjectOwnership.OBJECT_WRITER,
      versioned: true,
    });

    const s3TriggerDlq = new sqs.Queue(this, "S3TriggerDLQ", {
      retentionPeriod: cdk.Duration.days(14),
    });

    const stepLambdasDlq = new sqs.Queue(this, "StepLambdasDLQ", {
      retentionPeriod: cdk.Duration.days(14),
    });

    const dlqAlarmTopic = new sns.Topic(this, "DLQAlertsTopic", {
      displayName: "DLQ Alerts for Serverless Reporting",
    });

    this.s3TriggerLambda = new lambda.Function(this, "S3TriggerFunction", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "index.handler",
      code: lambda.Code.fromAsset(
        path.join(__dirname, "..", "lambdas", "s3-trigger")
      ),
      timeout: cdk.Duration.seconds(20),
      environment: {
        RAW_PREFIX: rawPrefix,
        SSM_STATE_MACHINE_PARAM: "/serverless-reporting/state-machine-arn",
      },
      logRetention: logs.RetentionDays.ONE_WEEK,
    });

    new lambda.EventInvokeConfig(this, "S3TriggerInvokeConfig", {
      function: this.s3TriggerLambda,
      onFailure: new destinations.SqsDestination(s3TriggerDlq),
    });

    this.rawBucket.grantRead(this.s3TriggerLambda);
    this.rawBucket.addEventNotification(
      s3.EventType.OBJECT_CREATED,
      new s3n.LambdaDestination(this.s3TriggerLambda),
      { prefix: rawPrefix } as s3.NotificationKeyFilter
    );

    this.readCsvLambda = new lambda.Function(this, "ReadCsvLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "read-csv.handler",
      code: lambda.Code.fromAsset(
        path.join(__dirname, "..", "lambdas", "step")
      ),
      timeout: cdk.Duration.seconds(30),
      environment: {
        RAW_BUCKET: this.rawBucket.bucketName,
      },
      logRetention: logs.RetentionDays.ONE_WEEK,
    });
    new lambda.EventInvokeConfig(this, "ReadCsvInvokeConfig", {
      function: this.readCsvLambda,
      onFailure: new destinations.SqsDestination(stepLambdasDlq),
    });

    this.aggregateLambda = new lambda.Function(this, "AggregateLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "aggregate.handler",
      code: lambda.Code.fromAsset(
        path.join(__dirname, "..", "lambdas", "step")
      ),
      timeout: cdk.Duration.seconds(20),
      logRetention: logs.RetentionDays.ONE_WEEK,
    });
    new lambda.EventInvokeConfig(this, "AggregateInvokeConfig", {
      function: this.aggregateLambda,
      onFailure: new destinations.SqsDestination(stepLambdasDlq),
    });

    this.generateFinalLambda = new lambda.Function(
      this,
      "GenerateFinalLambda",
      {
        runtime: lambda.Runtime.NODEJS_18_X,
        handler: "generate-final.handler",
        code: lambda.Code.fromAsset(
          path.join(__dirname, "..", "lambdas", "step")
        ),
        timeout: cdk.Duration.seconds(20),
        logRetention: logs.RetentionDays.ONE_WEEK,
      }
    );
    new lambda.EventInvokeConfig(this, "GenerateInvokeConfig", {
      function: this.generateFinalLambda,
      onFailure: new destinations.SqsDestination(stepLambdasDlq),
    });

    this.saveToS3Lambda = new lambda.Function(this, "SaveToS3Lambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "save-to-s3.handler",
      code: lambda.Code.fromAsset(
        path.join(__dirname, "..", "lambdas", "step")
      ),
      timeout: cdk.Duration.seconds(30),
      environment: {
        PROCESSED_BUCKET: processedBucket.bucketName,
      },
      logRetention: logs.RetentionDays.ONE_WEEK,
    });
    new lambda.EventInvokeConfig(this, "SaveToS3InvokeConfig", {
      function: this.saveToS3Lambda,
      onFailure: new destinations.SqsDestination(stepLambdasDlq),
    });

    this.rawBucket.grantRead(this.readCsvLambda);
    processedBucket.grantPut(this.saveToS3Lambda);

    const readTask = new tasks.LambdaInvoke(this, "ReadCSVFromS3", {
      lambdaFunction: this.readCsvLambda,
      outputPath: "$.Payload",
      payloadResponseOnly: true,
    });

    const aggregateTask = new tasks.LambdaInvoke(this, "AggregateData", {
      lambdaFunction: this.aggregateLambda,
      outputPath: "$.Payload",
      payloadResponseOnly: true,
    });

    const generateTask = new tasks.LambdaInvoke(this, "GenerateFinalCSV", {
      lambdaFunction: this.generateFinalLambda,
      outputPath: "$.Payload",
      payloadResponseOnly: true,
    });

    const saveTask = new tasks.LambdaInvoke(this, "SaveToS3", {
      lambdaFunction: this.saveToS3Lambda,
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
        .addCatch(failure)
        .next(
          aggregateTask
            .addRetry({
              maxAttempts: 2,
              backoffRate: 2,
              interval: cdk.Duration.seconds(1),
            })
            .addCatch(failure)
        )
        .next(
          generateTask
            .addRetry({
              maxAttempts: 2,
              backoffRate: 2,
              interval: cdk.Duration.seconds(1),
            })
            .addCatch(failure)
        )
        .next(
          saveTask
            .addRetry({
              maxAttempts: 2,
              backoffRate: 2,
              interval: cdk.Duration.seconds(1),
            })
            .addCatch(failure)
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

    this.stateMachine.grantStartExecution(this.s3TriggerLambda);

    this.s3TriggerLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["ssm:GetParameter", "ssm:GetParameters"],
        resources: [
          `arn:aws:ssm:${cdk.Stack.of(this).region}:${
            cdk.Stack.of(this).account
          }:parameter/serverless-reporting/*`,
        ],
      })
    );

   

    new ssm.StringParameter(this, "RawBucketParam", {
      parameterName: "/serverless-reporting/raw-bucket",
      stringValue: this.rawBucket.bucketName,
      description: "Raw bucket name for serverless reporting pipeline",
    });

    new ssm.StringParameter(this, "RawPrefixParam", {
      parameterName: "/serverless-reporting/raw-prefix",
      stringValue: rawPrefix,
      description: "Raw prefix used for uploads",
    });

    new ssm.StringParameter(this, "StateMachineArnParam", {
      parameterName: "/serverless-reporting/state-machine-arn",
      stringValue: this.stateMachine.stateMachineArn,
      description: "State machine ARN for serverless reporting pipeline",
    });

    const s3DlqMetric = s3TriggerDlq.metricApproximateNumberOfMessagesVisible();
    const s3DlqAlarm = new cloudwatch.Alarm(this, "S3TriggerDLQAlarm", {
      metric: s3DlqMetric,
      threshold: 1,
      evaluationPeriods: 1,
      alarmDescription: "S3 trigger DLQ has messages",
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    s3DlqAlarm.addAlarmAction(new cwActions.SnsAction(dlqAlarmTopic));

    const stepDlqMetric =
      stepLambdasDlq.metricApproximateNumberOfMessagesVisible();
    const stepDlqAlarm = new cloudwatch.Alarm(this, "StepLambdasDLQAlarm", {
      metric: stepDlqMetric,
      threshold: 1,
      evaluationPeriods: 1,
      alarmDescription: "Step lambdas DLQ has messages",
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    stepDlqAlarm.addAlarmAction(new cwActions.SnsAction(dlqAlarmTopic));

    new cdk.CfnOutput(this, "ReportsRawBucketName", {
      value: this.rawBucket.bucketName,
    });
    new cdk.CfnOutput(this, "S3TriggerFunctionName", {
      value: this.s3TriggerLambda.functionName,
    });
    new cdk.CfnOutput(this, "StateMachineArn", {
      value: this.stateMachine.stateMachineArn,
    });
    new cdk.CfnOutput(this, "S3TriggerDLQUrl", {
      value: s3TriggerDlq.queueUrl,
    });
    new cdk.CfnOutput(this, "StepLambdasDLQUrl", {
      value: stepLambdasDlq.queueUrl,
    });
    new cdk.CfnOutput(this, "DLQAlertsTopicArn", {
      value: dlqAlarmTopic.topicArn,
    });
  }
}