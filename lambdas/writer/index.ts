import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  BatchWriteCommand,
} from "@aws-sdk/lib-dynamodb";

const client = new DynamoDBClient({});
const ddb = DynamoDBDocumentClient.from(client);

const TABLE_NAME = process.env.TABLE_NAME!;

const EVENT_TYPES = ["LOGIN", "LOGOUT", "PURCHASE", "VIEW"];
const SOURCES = ["WEB", "MOBILE", "API"];

const chunk = <T>(arr: T[], size: number): T[][] =>
  arr.reduce<T[][]>((acc, cur) => {
    const last = acc[acc.length - 1];
    if (!last || last.length === size) acc.push([cur]);
    else last.push(cur);
    return acc;
  }, []);

export const handler = async (event: any = {}) => {
  console.log(JSON.stringify({ level: "info", msg: "writer-start", event }));

  if (!TABLE_NAME) {
    console.error(
      JSON.stringify({ level: "error", msg: "missing-env", TABLE_NAME: null })
    );
    throw new Error("Missing TABLE_NAME env var");
  }

  const count = Number(event.count) || 10;
  if (count <= 0) {
    return { created: 0, message: "count must be > 0" };
  }

  const items = Array.from({ length: count }).map(() => {
    const userId = Math.floor(Math.random() * 900) + 100;
    return {
      pk: `USER#${userId}`,
      createdAt: new Date().toISOString(),
      eventType: EVENT_TYPES[Math.floor(Math.random() * EVENT_TYPES.length)],
      source: SOURCES[Math.floor(Math.random() * SOURCES.length)],
    };
  });

  const batches = chunk(items, 25);
  let written = 0;
  for (const b of batches) {
    const RequestItems = {
      [TABLE_NAME]: b.map((it) => ({ PutRequest: { Item: it } })),
    };
    try {
      await ddb.send(new BatchWriteCommand({ RequestItems }));
      written += b.length;
      console.log(
        JSON.stringify({
          level: "info",
          msg: "batch-written",
          batchSize: b.length,
          totalWritten: written,
        })
      );
    } catch (err) {
      console.error(
        JSON.stringify({
          level: "error",
          msg: "batch-write-failed",
          error: String(err),
        })
      );
      throw err;
    }
  }

  console.log(
    JSON.stringify({ level: "info", msg: "writer-complete", created: written })
  );
  return { created: written };
};
