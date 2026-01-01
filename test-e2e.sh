
set -euo pipefail

: "${AWS_REGION:=us-east-1}"
export AWS_REGION
export AWS_DEFAULT_REGION="$AWS_REGION"


MAX_WAIT_SECONDS=100
INTERVAL_SECONDS=5

OUT_WRITER="out-writer.json"
OUT_CRON="out-cron.json"
TMP_RAW="$(mktemp /tmp/raw.XXXX.csv)"
DL_DIR="./downloads"
DOWNLOAD_FILE="${DL_DIR}/processed-latest.csv"

mkdir -p "$DL_DIR"


STACK_S3="S3Stack"
STACK_SF="StepFunctionsStack"


WRITER=$(aws cloudformation describe-stacks --stack-name LambdaStack --region $AWS_REGION --query "Stacks[0].Outputs[?OutputKey=='WriterFunctionName'].OutputValue" --output text 2>/dev/null || true)
CRON=$(aws cloudformation describe-stacks --stack-name LambdaStack --region $AWS_REGION --query "Stacks[0].Outputs[?OutputKey=='CronFunctionName'].OutputValue" --output text 2>/dev/null || true)

if [ -z "$WRITER" ] || [ "$WRITER" = "None" ]; then
  WRITER=$(aws lambda list-functions --region $AWS_REGION --query "Functions[?contains(FunctionName,'Writer')]|[0].FunctionName" --output text)
fi
if [ -z "$CRON" ] || [ "$CRON" = "None" ]; then
  CRON=$(aws lambda list-functions --region $AWS_REGION --query "Functions[?contains(FunctionName,'Cron')]|[0].FunctionName" --output text)
fi

RAW_BUCKET=$(aws cloudformation describe-stacks --stack-name $STACK_S3 --region $AWS_REGION --query "Stacks[0].Outputs[?OutputKey=='RawBucketName'].OutputValue" --output text 2>/dev/null || true)
PROCESSED_BUCKET=$(aws cloudformation describe-stacks --stack-name $STACK_S3 --region $AWS_REGION --query "Stacks[0].Outputs[?OutputKey=='ProcessedBucketName'].OutputValue" --output text 2>/dev/null || true)
SM_ARN=$(aws cloudformation describe-stacks --stack-name $STACK_SF --region $AWS_REGION --query "Stacks[0].Outputs[?OutputKey=='StateMachineArn'].OutputValue" --output text 2>/dev/null || true)


if [ -z "$RAW_BUCKET" ] || [ "$RAW_BUCKET" = "None" ]; then
  RAW_BUCKET=$(aws s3api list-buckets --region $AWS_REGION --query "Buckets[?contains(Name,'reportsraw') || contains(Name,'reports-raw') || contains(Name,'raw')]|[0].Name" --output text)
fi
if [ -z "$PROCESSED_BUCKET" ] || [ "$PROCESSED_BUCKET" = "None" ]; then
  PROCESSED_BUCKET=$(aws s3api list-buckets --region $AWS_REGION --query "Buckets[?contains(Name,'reportsprocessed') || contains(Name,'reports-processed') || contains(Name,'processed')]|[0].Name" --output text)
fi
if [ -z "$SM_ARN" ] || [ "$SM_ARN" = "None" ]; then
  SM_ARN=$(aws stepfunctions list-state-machines --region $AWS_REGION --query "stateMachines[?contains(name,'ReportProcessingStateMachine')]|[0].stateMachineArn" --output text)
fi

echo "Using:"
echo "  AWS_REGION=$AWS_REGION"
echo "  WRITER=$WRITER"
echo "  CRON=$CRON"
echo "  RAW_BUCKET=$RAW_BUCKET"
echo "  PROCESSED_BUCKET=$PROCESSED_BUCKET"
echo "  SM_ARN=$SM_ARN"
echo


aws lambda get-function --function-name "$WRITER" --region $AWS_REGION >/dev/null 2>&1 || { echo "Writer function not found: $WRITER"; exit 1; }
aws lambda get-function --function-name "$CRON" --region $AWS_REGION >/dev/null 2>&1 || { echo "Cron function not found: $CRON"; exit 1; }

echo "1) Invoke writer (30 events)"
aws lambda invoke --cli-binary-format raw-in-base64-out --function-name "$WRITER" --payload '{"count":30}' "$OUT_WRITER" --region $AWS_REGION
echo "Writer response:" && cat "$OUT_WRITER" || true

echo
echo "2) Invoke cron (generates CSV into raw/)"
aws lambda invoke --cli-binary-format raw-in-base64-out --function-name "$CRON" --payload '{}' "$OUT_CRON" --region $AWS_REGION
echo "Cron response:" && cat "$OUT_CRON" || true

echo
echo "3) List raw files:"
aws s3 ls "s3://$RAW_BUCKET/raw/" --region $AWS_REGION || true

echo
echo "4) Record start time and re-upload a raw file to trigger the pipeline"
START_ISO=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
echo "Trigger start timestamp (UTC): $START_ISO"

RAW_KEY=$(aws s3api list-objects-v2 --bucket "$RAW_BUCKET" --prefix "raw/" --query 'Contents | sort_by(@, &LastModified) | [-1].Key' --output text 2>/dev/null || true)
if [ -z "$RAW_KEY" ] || [ "$RAW_KEY" = "None" ]; then
  echo "No raw file found to re-upload. Exiting."
  exit 0
fi

echo "Selected raw key: $RAW_KEY"
aws s3 cp "s3://$RAW_BUCKET/$RAW_KEY" "$TMP_RAW" --region $AWS_REGION
aws s3 cp "$TMP_RAW" "s3://$RAW_BUCKET/raw/test-upload.csv" --region $AWS_REGION
echo "Re-upload done: $RAW_KEY -> raw/test-upload.csv"


echo "5) Show processed files in bucket:"
aws s3 ls "s3://$PROCESSED_BUCKET/processed/" --region $AWS_REGION || true

echo
echo "6) Download the processed CSV if found:"
if [ -z "${PROCESSED_KEY:-}" ] || [ "$PROCESSED_KEY" = "None" ]; then
  PROCESSED_KEY=$(aws s3api list-objects-v2 --bucket "$PROCESSED_BUCKET" --prefix "processed/" --query 'Contents | sort_by(@, &LastModified) | [-1].Key' --output text 2>/dev/null || true)
fi

if [ -n "$PROCESSED_KEY" ] && [ "$PROCESSED_KEY" != "None" ]; then
  aws s3 cp "s3://$PROCESSED_BUCKET/$PROCESSED_KEY" "$DOWNLOAD_FILE" --region $AWS_REGION
  echo "Downloaded: $DOWNLOAD_FILE"
  ls -lh "$DOWNLOAD_FILE" || true
else
  echo "No processed file to download."
fi

echo
echo "Script finished."