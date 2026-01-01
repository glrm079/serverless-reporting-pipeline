import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  BatchWriteCommand,
} from "@aws-sdk/lib-dynamodb";

const client = new DynamoDBClient({});
const ddb = DynamoDBDocumentClient.from(client);
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));

export const batchWriteWithRetry = async (requestItems: Record<string, any>) => {
  let toProcess = requestItems;
  let totalWritten = 0;
  let attempt = 0;

  while (toProcess && Object.keys(toProcess).length > 0 && attempt < 6) {
    const resp: any = await ddb.send(
      new BatchWriteCommand({ RequestItems: toProcess })
    );

    const attempted = Object.values(toProcess).reduce(
      (sum: number, arr: any[]) => sum + arr.length,
      0
    );

    toProcess =
      resp.UnprocessedItems && Object.keys(resp.UnprocessedItems).length > 0
        ? resp.UnprocessedItems
        : {};
    const unprocessedCount = toProcess
      ? Object.values(toProcess).reduce(
          (sum: number, arr: any[]) => sum + arr.length,
          0
        )
      : 0;
    totalWritten += attempted - unprocessedCount;

    if (Object.keys(toProcess).length > 0) {
      attempt++;

      await wait(100 * attempt);
    } else {
      break;
    }
  }

  if (toProcess && Object.keys(toProcess).length > 0) {
    throw new Error("Some items remain unprocessed after retries");
  }

  return totalWritten;
};
