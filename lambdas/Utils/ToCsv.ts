export function toCsv(rows: Record<string, any>[]) {
  if (!rows.length) return "";
  const columns = Array.from(new Set(rows.flatMap(r => Object.keys(r))));
  const header = columns.join(",");
  const lines = rows.map(r =>
    columns
      .map((c) => {
        const v = r[c] ?? "";
        const s = String(v).replace(/"/g, '""');
        return `"${s}"`;
      })
      .join(",")
  );
  return [header, ...lines].join("\n");
}