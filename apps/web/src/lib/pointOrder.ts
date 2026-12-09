import type { Point } from './api';

/** Stock followed by its bars; bars without a visible Stock come last. */
export function orderStockAndBars(points: Point[]): Point[] {
  const byName = (a: Point, b: Point) => a.name.localeCompare(b.name, 'th', { numeric: true });
  const stocks = points.filter(point => point.kind === 'STOCK').sort(byName);
  const bars = points.filter(point => point.kind === 'BAR').sort(byName);
  const stockIds = new Set(stocks.map(stock => stock.id));
  return [
    ...stocks.flatMap(stock => [stock, ...bars.filter(bar => bar.primaryStockId === stock.id)]),
    ...bars.filter(bar => !bar.primaryStockId || !stockIds.has(bar.primaryStockId)),
  ];
}
