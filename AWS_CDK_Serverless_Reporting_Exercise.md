# AWS CDK Exercise – Serverless Reporting Pipeline

## Overview

This exercise is designed for a junior developer to **learn AWS CDK and core serverless services** by building a realistic, event-driven data processing pipeline.

The system simulates the collection of events, generation of reports, and multi-step data processing using AWS managed services.

---

## Learning Objectives

By completing this exercise, the developer should be able to:

- Understand Infrastructure as Code (IaC) using **AWS CDK**
- Model and deploy AWS resources programmatically
- Work with **DynamoDB**, **Lambda**, **S3**, **EventBridge**, and **Step Functions**
- Implement event-driven and scheduled workflows
- Apply least-privilege IAM permissions
- Build and orchestrate asynchronous data pipelines
- Generate and process CSV reports

---

## High-Level Architecture

### Data Flow

1. Data entries are stored in **DynamoDB**
2. A **scheduled Lambda (cron via EventBridge)** collects data periodically
3. The Lambda generates a **raw CSV report** and uploads it to **S3**
4. The S3 upload event triggers another **Lambda**
5. This Lambda starts a **Step Functions state machine**
6. The Step Function processes the data in multiple steps
7. A **final processed report** is saved to another S3 bucket

---

## System Components

### 1. DynamoDB – Source Data Store

- Table name: `UserEventsTable`
- Partition Key: `pk` (string)
- Sort Key: `createdAt` (string ISO date or timestamp)

**Example item:**

```json
{
  "pk": "USER#123",
  "createdAt": "2025-01-05T10:00:00Z",
  "eventType": "LOGIN",
  "source": "WEB"
}
```

**Tasks:**
- Create the DynamoDB table using CDK
- (Optional) Create a Lambda to seed test data

---

### 2. Scheduled Lambda (EventBridge Cron)

- Triggered by **EventBridge Rule** (e.g., every 10 minutes)
- Reads data from DynamoDB
- Generates a CSV file (`raw-report-YYYY-MM-DD.csv`)
- Uploads the file to an S3 bucket (`reports-raw`)

**Tasks:**
- Define a cron schedule using `Schedule.cron`
- Implement DynamoDB scan/query
- Convert JSON records to CSV
- Upload file to S3
- Apply least-privilege IAM permissions

---

### 3. S3 – Raw Reports Bucket

- Bucket name: `reports-raw`
- Event trigger: `ObjectCreated`
- Optional prefix: `raw/`

**Tasks:**
- Configure S3 → Lambda notification
- Ensure idempotent processing (avoid duplicate executions)

---

### 4. Lambda – Step Function Trigger

- Triggered by S3 object creation
- Validates the uploaded CSV
- Starts the Step Functions execution
- Passes metadata (`bucket`, `key`, timestamp) as input

**Tasks:**
- Call `StartExecution` on Step Functions
- Validate file size and extension
- Implement structured logging

---

### 5. Step Functions – Report Processing Pipeline

#### Suggested State Machine Flow

1. **ReadCSVFromS3** (Lambda)
2. **AggregateData** (Lambda)
3. **GenerateFinalCSV** (Lambda)
4. **SaveToS3** (Lambda)
5. **Success / Failure**

- Final output bucket: `reports-processed`

**Tasks:**
- Define the state machine using CDK
- Use `LambdaInvoke` states
- Configure retries and error handling (`Catch`)
- Set timeouts and failure paths

---

## Project Structure (Suggested)

```text
cdk-reporting-system/
├── bin/
│   └── app.ts
├── lib/
│   ├── dynamo-stack.ts
│   ├── lambda-stack.ts
│   ├── s3-stack.ts
│   ├── step-functions-stack.ts
│   └── main-stack.ts
├── lambdas/
│   ├── writer/
│   ├── cron-collector/
│   ├── s3-trigger/
│   └── step/
├── test/
└── README.md
```

**Tasks:**
- Split infrastructure into logical stacks
- Share resources using stack outputs/props
- Use environment variables for configuration

---

## Mandatory Best Practices

- ❌ Do not use wildcard (`*`) IAM permissions
- ✅ Structured JSON logs
- ✅ Environment variables for configuration
- ✅ Explicit timeouts for Lambdas
- ✅ Predictable and versioned resource naming
- ✅ Clear README documentation

---

## Optional Advanced Challenges

- Enable S3 versioning
- Use AWS SDK v3
- Add Dead Letter Queues (DLQ)
- Emit custom CloudWatch metrics
- Add unit tests for Lambda functions
- Use SSM Parameter Store for configuration

---

## Expected Deliverables

1. Git repository with clean commit history
2. Fully working CDK application
3. README including:
   - Architecture explanation
   - Deployment instructions
   - Manual testing steps
4. Successful `cdk synth`
5. (Optional) Deployment to a sandbox AWS account

---

## Evaluation Criteria

- Correct use of AWS CDK constructs
- Clean and readable code
- Proper IAM permissions
- Clear understanding of event-driven architecture
- Quality of documentation
- Error handling and resilience

---

## Notes

This exercise mirrors real-world serverless pipelines and common production patterns.
