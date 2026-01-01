# AWS CDK Exercise — Serverless Reporting Pipeline

A hands-on exercise intended for a junior developer to learn AWS CDK and core serverless services by building an event-driven reporting pipeline. This repository contains a CDK app that creates a DynamoDB table, Lambdas, S3 buckets, EventBridge rule, Step Functions, DLQs, CloudWatch alarms, and SSM parameters.

The system simulates collecting user events into DynamoDB, periodically exporting a raw CSV to S3, triggering a Step Functions pipeline to process that CSV, and saving the final report into a processed S3 bucket.

Table of contents

- Overview
- Architecture & data flow
- What is included in this repository
- Prerequisites
- Environment variables & configuration
- Project structure (where to find things)
- Deploying the stacks (quickstart)
- Detailed deployment (options & flags)
- Manual testing and verification steps
- Useful AWS CLI commands and examples
- Observability & metrics
- Security & IAM notes
- Troubleshooting
- Cleaning up / teardown
- Optional improvements & challenges
- Files of interest (map to code)

---

## Overview

Learning objectives:

- Learn AWS CDK (v2) and modeling infrastructure as code
- Work with DynamoDB, Lambda, S3, EventBridge, Step Functions, SSM, CloudWatch
- Implement an event-driven, scheduled pipeline
- Apply least-privilege IAM permissions and DLQs
- Read and generate CSV reports programmatically
- Understand retry and error handling in Step Functions

---

## Architecture & data flow

High-level flow:

1. Application writes event items into DynamoDB (`UserEventsTable`).
2. An EventBridge Rule runs a scheduled Lambda (cron every 10 minutes) that scans the DynamoDB table, converts items to a CSV file and uploads it to the raw S3 bucket under the configured prefix (default `raw/`).
3. S3 `ObjectCreated` event for CSV files triggers an S3-trigger Lambda.
4. The S3-trigger Lambda validates the object and calls `StartExecution` on the Step Functions state machine.
5. The state machine invokes a chain of Lambdas:
   - ReadCSVFromS3: reads raw CSV and parses to JSON rows
   - AggregateData: aggregates events into counts by eventType
   - GenerateFinalCSV: converts aggregated payload to final CSV
   - SaveToS3: stores final CSV to processed S3 bucket (default `processed/` prefix)
6. DLQs and CloudWatch alarms are configured for pipeline Lambdas and S3-trigger failures.

Notes:

- EMF (Embedded Metric Format) logs are emitted by several Lambdas to publish custom CloudWatch metrics.
- SSM Parameter Store is used to persist the raw bucket name, raw prefix, processed bucket name, and state machine ARN for cross-stack configuration.

---

## What is included

Key stacks implemented in CDK (TypeScript):

- bin/app.ts — app entry (assemble stacks, toggle Full vs split stacks)
- lib/dynamo-stack.ts — DynamoDB table (UserEventsTable)
- lib/s3-stack.ts — Processed S3 bucket + SSM parameter
- lib/step-functions-stack.ts — Raw S3 bucket, step lambdas, state machine, DLQs, alarms, SSM params
- lib/lambda-stack.ts — Cron collector lambda, writer lambda (data seeder), EventBridge Rule
- lib/main-stack.ts — Convenience stack that builds everything together

Lambda code (under lib/../lambdas):

- cron-collector — scans DynamoDB, generates raw CSV, uploads to S3
- s3-trigger — validates S3 object and starts Step Functions
- step/ — read-csv, aggregate, generate-final, save-to-s3 lambdas used by the state machine
- writer — convenience Lambda to seed DynamoDB with random events

Utilities:

- Utils helpers (CSV conversion, SSM getters, stream helpers, batching)

---

## Prerequisites

- Node.js >= 18 (recommended)
- npm or yarn
- AWS CLI configured with a profile that has permissions to deploy resources (CloudFormation, IAM, S3, Lambda, StepFunctions, DynamoDB, SSM, CloudWatch)
- AWS CDK v2 installed globally (cdk >= 2.x)
  - Install: npm install -g aws-cdk

Confirm versions:

- node -v
- npm -v
- cdk --version
- aws --version

---

## Environment variables & configuration

The CDK app and some Lambdas depend on environment variables. These can be provided as environment variables when you run `cdk deploy`, or set in your shell.

Important variables:

- AWS_ACCOUNT_ID (optional) — if not using the environment defaults
- AWS_REGION (optional) — default `us-east-1` in app if not provided
- REPORTS_RAW_BUCKET — (optional) supply an existing raw bucket name to avoid CDK creating a bucket or prevent wildcard S3 permissions on the cron Lambda
- REPORTS_PROCESSED_BUCKET — (optional) provide a name for the processed bucket
- RAW_PREFIX — override the raw prefix (defaults to `raw/`)
- USE_FULL — set to `1` or `true` to deploy a single `MainStack` that creates everything together

## Project structure

Root layout (relevant files):

- bin/app.ts
- lib/
  - dynamo-stack.ts
  - lambda-stack.ts
  - s3-stack.ts
  - step-functions-stack.ts
  - main-stack.ts
- lambdas/
  - writer/
  - cron-collector/
  - s3-trigger/
  - step/
- test/
- package.json
- tsconfig.json
- README.md (this file)

Refer to the actual code locations to inspect handlers and environment variable usage:

- bin/app.ts — app wiring and USE_FULL flag
- lib/lambda-stack.ts — cron/writer lambdas, EventBridge rule, IAM starts
- lib/step-functions-stack.ts — raw bucket, lambdas, state machine, SSM params
- lib/s3-stack.ts — processed bucket with versioning, SSM param

---

## Quickstart — Deploy the stacks

1. Install dependencies

   - npm install

2. Bootstrap your account (only required once per account/region)

   - cdk bootstrap aws://ACCOUNT/REGION
   - Example:
     - AWS_PROFILE=default cdk bootstrap aws://123456789012/us-east-1

3. Synthesize the CloudFormation templates:

   - cdk synth

4. Deploy:
   - Option A — deploy everything as one stack (MainStack)
     - USE_FULL=1 cdk deploy MainStack --require-approval never
   - Option B — deploy split stacks (recommended for learning)
     - cdk deploy DynamoStack S3Stack StepFunctionsStack LambdaStack --require-approval never

Notes:

- If you want the raw bucket to be created and wired correctly, do not override REPORTS_RAW_BUCKET. If you want to restrict cron Lambda permissions, set REPORTS_RAW_BUCKET to the exact bucket name (existing or the one created by S3Stack/StepFunctionsStack).
- Use `--outputs-file outputs.json` to capture outputs into a JSON file for automation.

Example (Linux/macOS):

- export AWS_PROFILE=your-profile
- npm run build (if there's a build script)
- cdk synth
- cdk deploy DynamoStack S3Stack StepFunctionsStack LambdaStack --require-approval never

---

## Deployment details & notes

- The app will create CloudFormation Outputs which include useful values:

  - TableName
  - CronFunctionName
  - WriterFunctionName
  - RawBucketName (if created)
  - ProcessedBucketName
  - StateMachineArn
  - DLQ URL(s) and SNS topic ARNs

- If you see a CDK output named "WarningCronS3Wildcard", follow the guidance in the output — this happens only when the raw bucket is not passed to the LambdaStack and no REPORTS_RAW_BUCKET env var was provided. Fix by supplying REPORTS_RAW_BUCKET or using MainStack so stacks share the bucket.

- Default schedule: EventBridge rule runs the cron collector every 10 minutes (`Schedule.cron({ minute: "*/10" })`). You can override by changing the CDK stack code or manually invoking the cron Lambda for testing.

---

## Manual testing & verification

After deploying, perform the following steps to verify correctness:

1. Identify key resources (from CDK outputs or CloudFormation outputs)

   - Raw S3 bucket name (ReportsRawBucketName / RawBucketName)
   - Processed S3 bucket name (ReportsProcessedBucketName)
   - WriterFunctionName (for seeding)
   - CronFunctionName (to force an export)
   - S3TriggerFunctionName
   - StateMachineArn

2. Seed DynamoDB with sample events using the provided writer Lambda:

   - Example using AWS CLI (replace <WriterFunctionName>):
     - aws lambda invoke --function-name <WriterFunctionName> --payload '{"count": 25}' /tmp/writer-response.json
   - Or invoke from the AWS Console (Lambda -> Test -> provide {"count": 25})

3. Force the cron flow (run exporter now):

   - Invoke the cron Lambda directly (replace <CronFunctionName>):
     - aws lambda invoke --function-name <CronFunctionName> --payload '{}' /tmp/cron-response.json
   - The cron Lambda will scan the DynamoDB table and upload a CSV named like `raw-report-YYYY-MM-DD.csv` under the raw prefix (default `raw/`).

4. Verify raw CSV in the raw bucket:

   - aws s3 ls s3://<raw-bucket>/raw/
   - aws s3 cp s3://<raw-bucket>/raw/raw-report-YYYY-MM-DD.csv ./raw-report.csv

5. Check the S3-trigger and Step Functions:

   - The raw S3 upload should trigger the S3 Lambda and start the state machine. List executions:
     - aws stepfunctions list-executions --state-machine-arn <StateMachineArn> --status-filter RUNNING
   - Inspect the latest execution:
     - aws stepfunctions describe-execution --execution-arn <executionArn>
   - You can also view execution details in the AWS Console -> Step Functions -> State machine -> Executions

6. Confirm processed report:

   - The final CSV should be saved to the processed bucket under `processed/` (filename like `processed-report-YYYY-MM-DD.csv`).
   - aws s3 ls s3://<processed-bucket>/processed/
   - aws s3 cp s3://<processed-bucket>/processed/processed-report-YYYY-MM-DD.csv ./processed-report.csv

7. Logs & metrics:
   - Check CloudWatch Logs for each Lambda (by function name).
   - EMF metrics emitted will show under the custom namespace `ServerlessReporting` (for example metrics `ProcessedFiles`, `S3TriggerStarts`, `FinalProcessedFiles`).

---

## Useful AWS CLI examples

- Invoke writer:
  - aws lambda invoke --function-name WriterFunctionName --payload '{"count":10}' /tmp/out.json
- Invoke cron manually:
  - aws lambda invoke --function-name CronFunctionName --payload '{}' /tmp/out.json
- List raw bucket objects:
  - aws s3 ls s3://<raw-bucket>/raw/
- Download a raw file:
  - aws s3 cp s3://<raw-bucket>/raw/raw-report-YYYY-MM-DD.csv ./raw-report.csv
- List state machine executions:
  - aws stepfunctions list-executions --state-machine-arn <StateMachineArn>
- Describe an execution:
  - aws stepfunctions describe-execution --execution-arn <ExecutionArn>

---

## Observability & metrics

- CloudWatch Logs:
  - All Lambdas log structured JSON objects using a `level` and `msg` fields.
  - Example: {"level":"info","msg":"upload-complete","key":"raw/...", "records": 10}
- EMF metrics:
  - Namespace: `ServerlessReporting`
  - Examples: ProcessedFiles, S3TriggerStarts, FinalProcessedFiles
- DLQs:
  - S3TriggerDLQ (SQS) and StepLambdasDLQ are configured; alarms publish to an SNS topic (`DLQAlertsTopic`) if messages appear.
- Alarms:
  - CloudWatch alarms exist for DLQ message counts and will publish to the SNS topic to notify operators.

---

## Security & IAM notes

- The code tries to follow least privilege. However:
  - If the cron Lambda is not given a concrete raw bucket to write to, the stack will add a wildcard S3 PutObject permission (arn:aws:s3:::_/_) and will emit a CDK CfnOutput warning. Avoid this by passing `REPORTS_RAW_BUCKET` (exact name) or by deploying `MainStack` so the bucket is created and passed properly.
  - The S3-trigger Lambda receives `grantRead` on the raw bucket and `stateMachine.grantStartExecution` for the Step Functions.
  - All Lambdas have bounded timeouts (20–60s) and DLQs to capture failures.
- Do NOT deploy this in a production account without reviewing IAM policies and removal policies.
- For production:
  - Remove RemovalPolicy.DESTROY and autoDeleteObjects to avoid accidental data loss.
  - Use KMS encryption for S3 and enable S3 access logging.
  - Use fine-grained IAM policies (no wildcards).

---

## Troubleshooting

- Cron Lambda uploaded but no file in S3:
  - Check CloudWatch logs for errors (inspect the returned error if available).
  - Confirm that TABLE_NAME env var is set and the Lambda has DynamoDB read permissions. The CDK output contains `TableName`.
  - If S3 PutObject fails, confirm the cron Lambda role policy and whether `REPORTS_RAW_BUCKET` was provided correctly.
- Step Function not starting:
  - Check S3-trigger logs in CloudWatch.
  - Confirm the SSM parameter `/serverless-reporting/state-machine-arn` exists (the StepFunctions stack creates it).
  - Ensure the S3 object key matches the configured prefix (default `raw/`) and ends with `.csv`.
- DLQ messages:
  - Inspect the DLQ queue for the message body to see the Lambda event that failed.
  - Review the CloudWatch Alarm and the SNS topic subscription for notifications.

---

## Cleaning up / teardown

To remove all resources created by the CDK stacks:

- cdk destroy LambdaStack StepFunctionsStack S3Stack DynamoStack --force
- or if deployed as MainStack:
  - USE_FULL=1 cdk destroy MainStack --force

Be careful: the stacks use RemovalPolicy.DESTROY and `autoDeleteObjects: true`, so S3 buckets and their contents will be removed when destroying. Only use `destroy` if you want to delete the resources and data.

## Files of interest

Open these files to see how things are wired:

- [bin/app.ts](./bin/app.ts)
- [lib/dynamo-stack.ts](./lib/dynamo-stack.ts)
- [lib/lambda-stack.ts](./lib/lambda-stack.ts)
- [lib/s3-stack.ts](./lib/s3-stack.ts)
- [lib/step-functions-stack.ts](./lib/step-functions-stack.ts)
- [lib/main-stack.ts](./lib/main-stack.ts)
- Lambda handlers:
  - [lambdas/cron-collector/index.ts](/lambdas/cron-collector) — scans DynamoDB and uploads raw CSV to S3
  - [lambdas/writer/index.ts](/lambdas/writer) — seeder for DynamoDB
  - [lambdas/s3-trigger/index.ts](/lambdas/s3-trigger) — validates S3 upload and starts Step Function
  - [lambdas/step/read-csv.ts](/lambdas/step), [lambdas/step/aggregate.ts](/lambdas/step), [lambdas/step/generate-final.ts](/lambdas/step), [lambdas/step/save-to-s3.ts](/lambdas/step)

---

## Final notes

This exercise is intentionally opinionated and attempts to model real-world patterns: event-driven architecture, SSM for cross-stack configuration, structured JSON logs and EMF metrics, DLQs and alarms, and explicit retry/catch paths in Step Functions.
