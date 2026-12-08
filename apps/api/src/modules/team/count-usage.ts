type Observation = {
  businessDate?: Date; pointId: string; productId: string; round: string; dryUnits: number;
  wetUnits: number; wetMl: unknown; updatedAt: Date;
};
type Flow = { businessDate?: Date; pointId: string; productId: string; quantity: number; at: Date };

export function calculateCountUsage(
  current: Observation[], flows: Flow[],
  volumes: Map<string, number | null>,
) {
  const key = (row: { pointId: string; productId: string; businessDate?: Date }) =>
    `${row.pointId}:${row.productId}:${row.businessDate?.toISOString().slice(0,10) ?? ""}`;
  const remaining = (row: Observation) => {
    const ml = Number(row.wetMl);
    const volume = volumes.get(row.productId);
    return ml && !volume ? null : row.dryUnits + row.wetUnits + (ml && volume ? ml / volume : 0);
  };
  const byCell = new Map<string, Flow[]>();
  for (const flow of flows) {
    const list = byCell.get(key(flow)) ?? [];
    list.push(flow);
    byCell.set(key(flow), list);
  }
  return current.map(row => {
    if (row.round !== 'CLOSE') return { usageUnits: null, usageIssue: 'ยังไม่มียอดปิด' };
    const end = remaining(row);
    const net = (byCell.get(key(row)) ?? []).reduce((sum, flow) =>
      sum + flow.quantity, 0);
    return { usageUnits: end === null ? null : net - end,
      usageIssue: end === null ? 'ขาดปริมาตรสินค้า' : null };
  });
}
