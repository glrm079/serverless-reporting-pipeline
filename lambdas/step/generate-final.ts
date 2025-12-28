export const handler = async (event: any) => {
  console.log(JSON.stringify({ level: "info", msg: "generate-final-start" }));
  const aggregated: any[] = event.aggregated ?? [];


  
  const lines = ["eventType,count", ...aggregated.map(a => `${a.eventType},${a.count}`)];
  const csv = lines.join("\n");

  console.log(JSON.stringify({ level: "info", msg: "generate-final-complete", length: csv.length }));
  return { csv };
};