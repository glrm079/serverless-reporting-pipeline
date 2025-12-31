export const dedupeByPk = <T extends { pk: string }>(items: T[]): T[] => {
  const map = new Map<string, T>();
  for (const it of items) {
    map.set(it.pk, it);
  }
  return Array.from(map.values());
};