import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { Readable } from "stream";

const s3 = new S3Client({});

const streamToString = async (stream: Readable): Promise<string> => {
  return await new Promise((resolve, reject) => {
    const chunks: any[] = [];
    stream.on("data", (chunk) => chunks.push(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")));
  });
};

export const handler = async (event: any) => {
  console.log(JSON.stringify({ level: "info", msg: "read-csv-start", event }));
  const { bucket, key } = event;

  if (!bucket || !key) throw new Error("Missing bucket/key in input");

  const resp = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const body = resp.Body as Readable;
  const content = await streamToString(body);

  
  const [headerLine, ...rows] = content.split(/\r?\n/).filter(Boolean);
  const headers = headerLine.split(",");

  const items = rows.map(row => {
    const cols = row.split(",");
    const obj: any = {};
    headers.forEach((h, i) => {
   
      obj[h] = cols[i] ? cols[i].replace(/^"|"$/g, "").replace(/""/g, '"') : "";
    });
    return obj;
  });

  console.log(JSON.stringify({ level: "info", msg: "read-csv-complete", count: items.length }));
  return { items };
};