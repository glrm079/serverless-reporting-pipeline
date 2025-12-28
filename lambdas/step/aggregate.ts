export const handler = async (event: any) => {
  console.log(JSON.stringify({ level: "info", msg: "aggregate-start" }));
  const items: any[] = event.items ?? [];


  
  const counts = items.reduce((acc: Record<string, number>, it) => {
    const k = it.eventType ?? "UNKNOWN";
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});

  const aggregated = Object.entries(counts).map(([eventType, count]) => ({ eventType, count }));

  console.log(JSON.stringify({ level: "info", msg: "aggregate-complete", aggregated }));
  return { aggregated };
};