import { CountRemainderText } from "../components/CountRemainderText";
import { Box, Typography } from "@mui/material";
import type { GridColDef } from "@mui/x-data-grid";
import { formatCountRemainder, formatProductQuantity } from "../lib/quantities";
import { Records } from "../components/Records";
import type { Point } from "../lib/api";
import type { Count } from "./Counts";
import type { Product } from "./Products";

type SummaryRow = Point | { id: string; kind: "TOTAL"; name: string; members: string[] };

function orderPoints(points: Point[], usage: boolean): SummaryRow[] {
  const bars = points.filter(point => point.kind === "BAR");
  const stocks = points.filter(point => point.kind === "STOCK");
  if (!bars.some(bar => bar.primaryStockId)) return usage ? bars : [...bars, ...stocks];

  // A Head Bar may see bars from several Stocks without seeing those Stock rows.
  const groups = new Map<string, Point[]>();
  for (const bar of bars) {
    const key = bar.primaryStockId ?? "";
    const group = groups.get(key) ?? [];
    group.push(bar);
    groups.set(key, group);
  }
  const rows: SummaryRow[] = [];
  for (const stock of stocks) {
    const groupBars = groups.get(stock.id) ?? [];
    rows.push(...groupBars);
    if (!usage) rows.push(stock);
    if (groupBars.length) {
      rows.push({
        id: "total:" + stock.id,
        kind: "TOTAL",
        name: `รวม ${stock.name} ทั้งหมด`,
        members: [...groupBars.map(bar => bar.id), ...(usage ? [] : [stock.id])],
      });
    }
    groups.delete(stock.id);
  }
  const unassigned = groups.get("") ?? [];
  groups.delete("");
  return [...rows, ...Array.from(groups.values()).flat(), ...unassigned];
}

export function CountSummary({ points, products, counts, period, usage = false, total = false }: {
  points: Point[]; products: Product[]; counts: Count[]; period: string; usage?: boolean; total?: boolean;
}) {
  const byCell = new Map<string, Count>();
  for (const count of counts) {
    const key = count.pointId + ":" + count.productId;
    const previous = byCell.get(key);
    if (total && previous) {
      byCell.set(key, { ...count, usageUnits: previous.usageUnits == null || count.usageUnits == null
        ? null : previous.usageUnits + count.usageUnits });
    } else byCell.set(key, count);
  }
  function label(row: SummaryRow, product: Product) {
    const ids = row.kind === "TOTAL" ? row.members : [row.id];
    let units = 0;
    let dryUnits = 0;
    let wetUnits = 0;
    let ml = 0;
    let reported = 0;
    for (const id of ids) {
      const count = byCell.get(id + ":" + product.id);
      if (!count || (usage && count.usageUnits == null)) continue;
      reported++;
      units += usage ? count.usageUnits! : count.dryUnits + count.wetUnits;
      if (!usage) {
        dryUnits += count.dryUnits;
        wetUnits += count.wetUnits;
        ml += count.wetMl;
      }
    }
    if (!reported) {
      if (usage && row.kind !== "TOTAL" && !byCell.has(row.id + ":" + product.id)) return "ยังไม่มียอดปิด";
      return "-";
    }
    const value = usage
      ? `${units < 0 ? "-" : ""}${formatProductQuantity(Math.abs(units), product)}`
      : formatCountRemainder({ dryUnits, wetUnits, wetMl: ml }, product);
    return reported < ids.length ? `${value} (${reported}/${ids.length} จุด)` : value;
  }
  const columns: GridColDef<SummaryRow>[] = [
    { field: "name", headerName: "บาร์ / Stock", width: 190, sortable: false,
      renderCell: ({row}) => <Box component="span" sx={{ color: row.kind === "STOCK" ? "#7b1fa2" : "inherit" }}>{row.name}</Box> },
    ...products.map(product => ({
      field: product.id, headerName: product.name, width: usage ? 230 : 300, sortable: false,
      description: usage ? `${product.primaryUnit} / เศษ${product.secondaryUnit}` : `แห้ง (${product.primaryUnit}) / เปียก (${product.primaryUnit}) / เปียก (${product.secondaryUnit})`,
      align: "right" as const, headerAlign: "right" as const,
      valueGetter: (_: unknown, row: SummaryRow) => label(row,product),
      renderCell: ({row}: {row:SummaryRow}) => <Box component="span" sx={{ color: usage && label(row,product).startsWith("-") && label(row,product) !== "-" ? "error.main" : row.kind === "STOCK" ? "#7b1fa2" : "inherit", fontVariantNumeric: "tabular-nums" }}>{usage ? label(row,product) : <CountRemainderText value={label(row,product)} />}</Box>,
    })),
  ];
  return <Box component="section" aria-labelledby="count-summary-title" sx={{mt:3}}>
    <Typography id="count-summary-title" component="h2" variant="h6">{total ? "ยอดใช้รวม" : usage ? "ยอดใช้รายวัน" : "สรุปการนับยอด"} · {period}</Typography>
    <Typography variant="body2" color="text.secondary" sx={{mb:1}}>{total ? "รวมยอดใช้รายวันเฉพาะวันที่มีนับรอบปิดของแต่ละสินค้า · ไม่รวมวันที่ยังไม่ปิดยอด · หน่วยหลักและเศษหน่วยรอง · ค่าติดลบแสดงสีแดง" : usage ? "ยอดใช้สิ้นวัน จากรับเข้า/โอนสุทธิเฉพาะวันที่เลือก หักเบิก/เสียหาย/สูญหายและยอดนับรอบปิด · หน่วยหลักและเศษหน่วยรอง · - ข้อมูลไม่ครบ · ค่าติดลบแสดงสีแดง" : "แห้งหน่วยหลัก/เปียกหน่วยหลัก/เปียกหน่วยรอง · - ในช่องหมายถึงศูนย์ · - ทั้งช่องหมายถึงยังไม่รายงาน"}</Typography>
    <Records compact getRowClassName={({row}) => row.kind === "TOTAL" ? "stock-group-total" : ""} rows={orderPoints(points, usage)} columns={columns} empty="ยังไม่มีจุดในความดูแล" />
  </Box>;
}
