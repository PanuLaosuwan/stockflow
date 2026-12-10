import { MatrixRecords } from "../components/MatrixRecords";
import { orderStockAndBars } from "../lib/pointOrder";
import { createUuid } from "../lib/uuid";
import { EventDayTabs } from "../components/EventDayTabs";
import type { EventDetails } from "../lib/api";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { DateTimePicker } from "@mui/x-date-pickers/DateTimePicker";
import type {
  DateTimeValidationError,
  DateValidationError,
} from "@mui/x-date-pickers/models";
import type { GridColDef } from "@mui/x-data-grid";
import dayjs, { type Dayjs } from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import { api, type Point } from "../lib/api";
import { formatEventDate } from "../lib/eventDates";
import { formatAllocationQuantity, formatProductQuantity } from "../lib/quantities";
import { Heading, Records } from "../components/Records";
import { FormDialog, ConfirmDelete } from "../components/Forms";
import { ProductCategoryChip } from "../components/ProductCategoryChip";
import type { Product } from "./Products";
dayjs.extend(utc);
dayjs.extend(timezone);
const zone = "Asia/Bangkok";
type Kind = "TRANSFER" | "ISSUE" | "DAMAGE" | "LOSS";
const names: Record<Kind, string> = {
  TRANSFER: "โอนสินค้า",
  ISSUE: "เบิก",
  DAMAGE: "เสียหาย",
  LOSS: "สูญหาย",
};
const code = (n: number) => `MOV-${String(n).padStart(6, "0")}`;
const time = (s: string) => dayjs(s).tz(zone).format("DD/MM/YYYY HH:mm");
const quantity = (n: number, p: Product) =>
  (n < 0 ? "−" : "") + formatProductQuantity(Math.abs(n), p);
interface Movement {
  id: string;
  code: number;
  kind: Kind;
  status: "PENDING" | "CONFIRMED";
  sourceId: string;
  destinationId: string | null;
  source: Point;
  destination: Point | null;
  businessDate: string;
  occurredAt: string;
  reason: string;
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
  createdBy: { nickname: string } | null;
  updatedBy: { nickname: string } | null;
  confirmedBy: { nickname: string } | null;
  version: number;
  canEdit: boolean;
  canConfirm: boolean;
  lines: { productId: string; quantity: number; product: Product }[];
}
interface Allocation {
  id: string;
  name: string;
  quantities: Record<string, number>;
  isStock?: boolean;
  groupMembers?: Allocation[];
  carryIn?: Record<string, number>;
  missingVolume?: Record<string, boolean>;
}
interface Data {
  receivedProductIds: Record<string,string[]>;
  available: Record<string,Record<string,number | null>>;
  sameStockBarsOnly: boolean;
  points: Point[];
  managedPointIds: string[];
  allPoints: boolean;
  products: Product[];
  catalog: Product[];
  history: Movement[];
  allocations: Allocation[];
  stockBalances: Allocation[];
  depletion: {
    id: string;
    point: Point;
    product: Product;
    issue: number;
    damage: number;
    loss: number;
  }[];
}
interface FormLine {
  key: string;
  product: Product | null;
  primary: string;
  secondary: string;
}
function MovementForm({
  eventId,
  kind: initialKind,
  movement,
  data,
  onClose,
  onSaved,
}: {
  eventId: string;
  kind: Kind;
  movement: Movement | null;
  data: Data;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [kind, setKind] = useState(movement?.kind ?? initialKind),
    [sourceId, setSourceId] = useState(
      movement?.sourceId ??
        (data.managedPointIds.length === 1 ? data.managedPointIds[0]! : ""),
    ),
    [destinationId, setDestinationId] = useState(movement?.destinationId ?? "");
  const destinationAllowed = (point: Point, selectedSource = sourceId) => {
    if (point.id === selectedSource) return false;
    if (!data.sameStockBarsOnly) return true;
    const source = data.points.find(p => p.id === selectedSource);
    return point.kind === "BAR" && Boolean(source?.primaryStockId) && point.primaryStockId === source?.primaryStockId;
  };
  const destinations = orderStockAndBars(data.points).filter(p => destinationAllowed(p));
  const [date, setDate] = useState<Dayjs | null>(
    movement ? dayjs(movement.businessDate) : dayjs().tz(zone),
  );
  const [occurredAt, setOccurredAt] = useState<Dayjs | null>(
    movement
      ? dayjs(movement.occurredAt).tz(zone)
      : dayjs().tz(zone).startOf("minute"),
  );
  const [dateError, setDateError] = useState<DateValidationError>(null),
    [timeError, setTimeError] = useState<DateTimeValidationError>(null);
  const [requestId] = useState(() => createUuid());
  const [lines, setLines] = useState<FormLine[]>(() =>
    movement?.lines.length
      ? movement.lines.map((l) => ({
          key: createUuid(),
          product: l.product,
          primary: String(Math.floor(l.quantity / l.product.unitsPerPrimary)),
          secondary: String(l.quantity % l.product.unitsPerPrimary),
        }))
      : [
          {
            key: createUuid(),
            product: null,
            primary: "0",
            secondary: "0",
          },
        ],
  );
  const options = [
    ...new Map(
      [...data.catalog, ...(movement?.lines.map((l) => l.product) ?? [])].map(
        (p) => [p.id, p],
      ),
    ).values(),
  ].filter(product => data.receivedProductIds[sourceId]?.includes(product.id));
  function change(key: string, update: Partial<FormLine>) {
    setLines((old) =>
      old.map((l) => (l.key === key ? { ...l, ...update } : l)),
    );
  }
  return (
    <FormDialog
      title={`${movement ? "แก้ไข " + code(movement.code) : "บันทึก"} · ${names[kind]}`}
      onClose={onClose}
      onSave={async (form) => {
        if (
          !date?.isValid() ||
          !occurredAt?.isValid() ||
          dateError ||
          timeError
        )
          throw new Error("กรุณาระบุวันที่ลงยอดและเวลาเกิดรายการให้ถูกต้อง");
        if (
          !sourceId ||
          (kind === "TRANSFER" &&
            (!destinations.some(p => p.id === destinationId)))
        )
          throw new Error("กรุณาเลือกจุดให้ถูกต้อง");
        const items = lines.map((l) => {
          if (!l.product) throw new Error("กรุณาเลือกสินค้าให้ครบ");
          const primaryQuantity = Number(l.primary),
            secondaryQuantity = l.product.secondaryUnit ? Number(l.secondary) : 0;
          if (
            !Number.isInteger(primaryQuantity) ||
            !Number.isInteger(secondaryQuantity) ||
            primaryQuantity < 0 ||
            secondaryQuantity < 0 ||
            primaryQuantity + secondaryQuantity === 0
          )
            throw new Error("จำนวนต้องเป็นจำนวนเต็มมากกว่า 0");
          return {
            productId: l.product.id,
            primaryQuantity,
            secondaryQuantity,
            unitsPerPrimary: l.product.unitsPerPrimary,
          };
        });
        await api(
          `/events/${eventId}/movements${movement ? "/" + movement.id : ""}`,
          movement ? "PUT" : "POST",
          {
            kind,
            sourceId,
            destinationId: kind === "TRANSFER" ? destinationId : null,
            businessDate: date.format("YYYY-MM-DD"),
            occurredAt: occurredAt.toISOString(),
            reason: String(form.get("reason") ?? ""),
            lines: items,
            ...(movement ? { version: movement.version } : { requestId }),
          },
        );
        await onSaved();
      }}
    >
      <Alert
        severity={
          movement?.status === "CONFIRMED" && kind === "TRANSFER"
            ? "warning"
            : "info"
        }
      >
        {kind === "TRANSFER"
          ? movement?.status === "CONFIRMED"
            ? "แก้ไขแล้วจะถอนยอดเดิมและกลับเป็นรอยืนยัน ต้องให้ปลายทางยืนยันใหม่"
            : "ต้นทางบันทึก → ปลายทางยืนยัน จึงมีผลต่อยอดลงบาร์"
          : "บันทึกแล้วหักจากจุดนี้ทันที · เบิกคือให้บุคคลภายนอกบริโภคฟรี ไม่ใช่การโอน"}
      </Alert>
      {initialKind !== "TRANSFER" && (
        <TextField
          select
          label="ประเภท"
          value={kind}
          disabled={Boolean(movement)}
          onChange={(e) => setKind(e.target.value as Kind)}
        >
          {(["ISSUE", "DAMAGE", "LOSS"] as const).map((k) => (
            <MenuItem key={k} value={k}>
              {names[k]}
            </MenuItem>
          ))}
        </TextField>
      )}
      <TextField
        select
        label={kind === "TRANSFER" ? "ต้นทาง" : "จุดที่เกิดรายการ"}
        required
        value={sourceId}
        onChange={(e) => {
          setSourceId(e.target.value);
          setLines(previous => previous.map(line => line.product && !data.receivedProductIds[e.target.value]?.includes(line.product.id) ? {...line,product:null,primary:"0",secondary:"0"} : line));
          if (!data.points.some(p => p.id === destinationId && destinationAllowed(p, e.target.value))) setDestinationId("");
        }}
      >
        {data.points
          .filter((p) => data.managedPointIds.includes(p.id))
          .map((p) => (
            <MenuItem key={p.id} value={p.id}>
              {p.name} ({p.kind === "STOCK" ? "Stock" : "Bar"})
            </MenuItem>
          ))}
      </TextField>
      {kind === "TRANSFER" && (
        <TextField
          select
          label="ปลายทาง"
          required
          value={destinations.some(p => p.id === destinationId) ? destinationId : ""}
          helperText={data.sameStockBarsOnly ? "เลือกได้เฉพาะบาร์ภายใต้ Stock เดียวกับต้นทาง" : undefined}
          sx={{ '& .MuiSelect-select': { color: data.points.find(p => p.id === destinationId)?.kind === 'STOCK' ? 'primary.main' : 'text.primary' } }}
          onChange={(e) => setDestinationId(e.target.value)}
        >
          {destinations
            .map((p) => (
              <MenuItem key={p.id} value={p.id} sx={{ color: p.kind === 'STOCK' ? 'primary.main' : 'text.primary', pl: p.kind === 'BAR' && p.primaryStockId ? 4 : 2 }}>
                {p.name} ({p.kind === "STOCK" ? "Stock" : "Bar"})
              </MenuItem>
            ))}
        </TextField>
      )}
      <DatePicker
        label="วันที่ลงยอด"
        value={date}
        onChange={setDate}
        onError={setDateError}
        format="DD/MM/YYYY"
        slotProps={{
          textField: {
            required: true,
            helperText: "เลือกวันงานที่ต้องการลงยอด แม้บันทึกหลังเที่ยงคืน",
          },
        }}
      />
      <DateTimePicker
        label="วันที่–เวลาเกิดรายการ"
        value={occurredAt}
        onChange={setOccurredAt}
        onError={setTimeError}
        timezone={zone}
        format="DD/MM/YYYY HH:mm"
        ampm={false}
        slotProps={{
          textField: { required: true, helperText: "ปี ค.ศ. · เวลาไทย" },
        }}
      />
      {lines.map((line, i) => (
        <Paper key={line.key} variant="outlined" sx={{ p: 1.5 }}>
          <Stack spacing={1.5}>
            <Stack
              direction="row"
              sx={{ justifyContent: "space-between", alignItems: "center" }}
            >
              <Typography variant="subtitle2">รายการ {i + 1}</Typography>
              <Button
                color="error"
                disabled={lines.length === 1}
                onClick={() =>
                  setLines((old) => old.filter((l) => l.key !== line.key))
                }
              >
                นำออก
              </Button>
            </Stack>
            <Autocomplete
              value={line.product}
              options={options.filter(
                (p) =>
                  p.id === line.product?.id ||
                  !lines.some((l) => l.product?.id === p.id),
              )}
              onChange={(_, p) => change(line.key, { product: p, ...(kind === "TRANSFER" ? { secondary: "0" } : {}) })}
              isOptionEqualToValue={(a, b) => a.id === b.id}
              getOptionLabel={(p) =>
                `SKU-${String(p.code).padStart(6, "0")} · ${p.name}`
              }
              renderInput={(params) => (
                <TextField {...params} label="สินค้า" required />
              )}
            />
            <Stack direction="row" spacing={1}>
              <TextField
                fullWidth
                label={`จำนวน${line.product?.primaryUnit ?? "หน่วยหลัก"}`}
                type="number"
                value={line.primary}
                onChange={(e) => change(line.key, { primary: e.target.value, ...(kind === "TRANSFER" ? { secondary: "0" } : {}) })}
                slotProps={{ htmlInput: { min: 0, max: 2147483647, step: 1 } }}
              />
              {kind !== "TRANSFER" && line.product?.secondaryUnit && (<TextField
                fullWidth
                label={`เศษ${line.product?.secondaryUnit ?? "หน่วยรอง"}`}
                type="number"
                value={line.secondary}
                onChange={(e) =>
                  change(line.key, { secondary: e.target.value })
                }
                slotProps={{ htmlInput: { min: 0, max: 2147483647, step: 1 } }}
              />)}
            </Stack>
            {kind === "TRANSFER" && Number(line.secondary) > 0 && (
              <Alert severity="info">รายการเดิมมีเศษ {line.secondary} {line.product?.secondaryUnit} ระบบคงยอดเดิมไว้ หากแก้จำนวนจะใช้เฉพาะจำนวนเต็มหน่วยหลัก</Alert>
            )}
            {line.product?.secondaryUnit && (
              <Typography variant="caption">
                1 {line.product.primaryUnit} = {line.product.unitsPerPrimary}{" "}
                {line.product.secondaryUnit}
              </Typography>
            )}
          </Stack>
        </Paper>
      ))}
      <Button
        variant="outlined"
        disabled={lines.length >= 500}
        onClick={() =>
          setLines((old) => [
            ...old,
            {
              key: createUuid(),
              product: null,
              primary: "0",
              secondary: "0",
            },
          ])
        }
      >
        เพิ่มรายการสินค้า
      </Button>
      {!options.length && (
        <Alert severity="warning">
          ยังไม่มีสินค้าที่รับเข้าในจุดต้นทางนี้
        </Alert>
      )}
      <TextField
        name="reason"
        label="เหตุผล / หมายเหตุ (ไม่บังคับ)"
        multiline
        minRows={2}
        defaultValue={movement?.reason ?? ""}
        slotProps={{ htmlInput: { maxLength: 4000 } }}
      />
    </FormDialog>
  );
}
function Detail({ movement: m, onReload, loading }: { movement: Movement; onReload?: () => Promise<void>; loading?: boolean }) {
  return (
    <Stack spacing={1.5}>
      <Typography>
        {names[m.kind]} · {m.source.name}
        {m.destination ? ` → ${m.destination.name}` : ""}
      </Typography>
      <Typography>
        วันที่ลงยอด {formatEventDate(m.businessDate)} · เกิดรายการ{" "}
        {time(m.occurredAt)}
      </Typography>
      <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
        เหตุผล: {m.reason || "-"}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        ผู้บันทึก {m.createdBy?.nickname ?? "บัญชีถูกลบ"} · {time(m.createdAt)}
        <br />
        แก้ไขล่าสุด {m.updatedBy?.nickname ?? "บัญชีถูกลบ"} ·{" "}
        {time(m.updatedAt)}
        {m.confirmedAt && (
          <>
            <br />
            ยืนยันรับโดย {m.confirmedBy?.nickname ?? "บัญชีถูกลบ"} ·{" "}
            {time(m.confirmedAt)}
          </>
        )}
      </Typography>
      <Records onReload={onReload} loading={loading}
        compact
        rows={m.lines.map((l) => ({ ...l, id: l.productId }))}
        empty="สินค้าถูกลบจากรายการกลางแล้ว"
        columns={[
          {
            field: "name",
            headerName: "สินค้า",
            flex: 1,
            minWidth: 180,
            valueGetter: (_, r) => r.product.name,
          },
          {
            field: "quantity",
            headerName: "จำนวน",
            width: 180,
            valueFormatter: (_, r) => quantity(r.quantity, r.product),
          },
        ]}
      />
    </Stack>
  );
}
export function Movements({ eventId, event, pendingReceipts = false }: { event: EventDetails; eventId: string; pendingReceipts?: boolean }) {
  const [data, setData] = useState<Data>({
    receivedProductIds: {}, available: {},
    sameStockBarsOnly: false,
    points: [],
    managedPointIds: [],
    allPoints: false,
    products: [],
    catalog: [],
    history: [],
    allocations: [],
    stockBalances: [],
    depletion: [],
  });
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [tab, setTab] = useState("transfers");
  const [day, setDay] = useState<Dayjs | null>(null),
    [pendingOnly, setPendingOnly] = useState<false | "all" | "mine">(pendingReceipts ? "mine" : false);
  const [edit, setEdit] = useState<Movement | null>(null),
    [newKind, setNewKind] = useState<Kind | null>(null),
    [detail, setDetail] = useState<Movement | null>(null),
    [confirm, setConfirm] = useState<Movement | null>(null),
    [remove, setRemove] = useState<Movement | null>(null);
  const [focus, setFocus] = useState<{
    pointId: string;
    productId: string;
  } | null>(null);
  const invalidDate = Boolean(day && !day.isValid());
  const dateKey = day?.isValid() ? day.format("YYYY-MM-DD") : "";
  const sequence = useRef(0);
  async function refresh() {
    const seq = ++sequence.current;
    if (invalidDate) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const d = await api<Data>(
        `/events/${eventId}/movements${dateKey ? "?day=" + dateKey : ""}`,
      );
      if (seq === sequence.current) {
        setData(d);
        setDetail(current => current ? d.history.find(movement => movement.id === current.id) ?? null : null);
        setError("");
      }
    } catch (e) {
      if (seq === sequence.current) setError((e as Error).message);
    } finally {
      if (seq === sequence.current) setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
    return () => {
      sequence.current++;
    };
  }, [eventId, dateKey, invalidDate]);
  async function saved() {
    await refresh();
    setSuccess("บันทึกแล้ว · ยอดแสดงตามวันที่ลงยอดที่เลือก");
  }
  const history = data.history.filter(
    (m) =>
      (tab === "transfers" ? m.kind === "TRANSFER" : m.kind !== "TRANSFER") &&
      (!pendingOnly || tab !== "transfers" || (m.status === "PENDING" && (pendingOnly !== "mine" || (m.canConfirm && m.lines.length > 0)))) &&
      (!focus ||
        (m.status === "CONFIRMED" &&
          (!focus.pointId ||
            m.sourceId === focus.pointId ||
            m.destinationId === focus.pointId) &&
          m.lines.some((l) => l.productId === focus.productId))),
  );
  const stockRows = data.stockBalances.map(row => ({ ...row, name: `${row.name} (คงเหลือคำนวณ)`, isStock: true }));
  const primaryStock = new Map(data.points.map(point => [point.id, point.primaryStockId]));
  const hasGroups = data.allocations.some(bar => primaryStock.get(bar.id));
  const allocationRows = hasGroups ? [
    ...data.points.filter(p => p.kind === "STOCK").flatMap(stock => {
      const bars = data.allocations.filter(bar => primaryStock.get(bar.id) === stock.id);
      const balance = stockRows.find(row => row.id === stock.id);
      if (!balance) return bars;
      if (!bars.length) return [balance];
      const members = [...bars, balance];
      const quantities: Record<string, number> = {};
      for (const member of members) {
        for (const [sku, amount] of Object.entries(member.quantities)) {
          if (data.receivedProductIds[member.id]?.includes(sku)) quantities[sku] = (quantities[sku] ?? 0) + amount;
        }
      }
      return [...members, { id: "total:" + stock.id, name: `รวม ${stock.name} ทั้งหมด`, quantities, groupMembers: members }];
    }),
    ...data.allocations.filter(bar => !primaryStock.get(bar.id)),
  ] : [...data.allocations, ...stockRows];
  function hasReceived(row: Allocation, productId: string): boolean {
    return row.groupMembers ? row.groupMembers.some(member => hasReceived(member, productId)) : Boolean(data.receivedProductIds[row.id]?.includes(productId));
  }
  function allocationLabel(row: Allocation, product: Product) {
    if (!hasReceived(row, product.id)) return "";
    const value = formatAllocationQuantity(row.quantities[product.id] ?? 0, product);
    if (!dateKey || row.isStock) return value;
    if (row.groupMembers) {
      if (row.groupMembers.some(member => member.missingVolume?.[product.id])) return "ขาดปริมาตรต่อขวด";
      return value;
    }
    if (row.missingVolume?.[product.id]) return "ขาดปริมาตรต่อขวด";
    return value;
  }
  const allocationProducts = data.products.filter(product => allocationRows.some(row => hasReceived(row,product.id)));
  const allocationMap = new Map(allocationRows.map(row => [row.id,row]));
  const productMap = new Map(allocationProducts.map(product => [product.id,product]));
  const allocationText = (pointId: string, productId: string) => allocationLabel(allocationMap.get(pointId)!,productMap.get(productId)!);
  function allocationCell(pointId: string, productId: string) {
    const row = allocationMap.get(pointId)!;
    if (!hasReceived(row,productId)) return null;
    const text = allocationText(pointId,productId);
    if (row.groupMembers || row.isStock) return <Typography component="span" sx={{fontSize:'inherit',fontWeight:'inherit',color:(row.quantities[productId] ?? 0) < 0 ? 'error.main' : 'inherit'}}>{text}</Typography>;
    return <Button size="small" sx={{minWidth:0,px:0,fontSize:'inherit'}} onClick={() => {
      setFocus({pointId,productId}); setPendingOnly(false); setTab('transfers');
    }}>{text}</Button>;
  }
  return (
    <>
      <Heading
        title="เคลื่อนไหวสินค้า"
        description="โอนระหว่างจุด และบันทึกเบิก/เสียหาย/สูญหายแยกจากยอดลงบาร์"
        action={
          <Stack direction="row" spacing={1}>
            <Button
              variant="outlined"
              disabled={loading || !data.managedPointIds.length}
              onClick={() => setNewKind("ISSUE")}
            >
              เบิก / เสียหาย / สูญหาย
            </Button>
            <Button
              variant="contained"
              disabled={loading || !data.managedPointIds.length}
              onClick={() => setNewKind("TRANSFER")}
            >
              โอนสินค้า
            </Button>
          </Stack>
        }
      />
      {success && (
        <Alert severity="success" onClose={() => setSuccess("")} sx={{ mb: 2 }}>
          {success}
        </Alert>
      )}
      {error && (
        <Alert
          severity="error"
          action={<Button onClick={() => void refresh()}>โหลดใหม่</Button>}
          sx={{ mb: 2 }}
        >
          {error}
        </Alert>
      )}
      <Stack
        direction="row"
        sx={{ gap: 1, flexWrap: "wrap", alignItems: "center", mb: 2 }}
      >
        <EventDayTabs event={event} value={dateKey} onChange={value => setDay(value ? dayjs(value) : null)} />
        <Button
          onClick={() => {
            setDay(null);
            setFocus(null);
            setPendingOnly(false);
          }}
        >
          ล้างตัวกรอง
        </Button>
        <Typography variant="body2" color="text.secondary">
          {data.allPoints ? "ทุกจุดใน Event" : "เฉพาะ Stock และบาร์ในความดูแล"}
        </Typography>
        {focus && (
          <Chip label="กรองจากยอดลงบาร์" onDelete={() => setFocus(null)} />
        )}
      </Stack>
      <Tabs
        value={tab}
        onChange={(_, v) => {
          setTab(v);
          setFocus(null);
        }}
        variant="scrollable"
        scrollButtons="auto"
        aria-label="การเคลื่อนไหว"
        sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}
      >
        <Tab value="transfers" label="โอนสินค้า" />
        <Tab value="depletion" label="เบิก / เสียหาย / สูญหาย" />
        <Tab value="allocations" label="ยอดลงบาร์" />
      </Tabs>
      {invalidDate ? (
        <Alert severity="warning">กรุณาเลือกวันที่ให้ถูกต้อง</Alert>
      ) : error ? (
        <Alert severity="info">ยังไม่แสดงยอดจนกว่าจะโหลดสำเร็จ</Alert>
      ) : tab === "allocations" ? (
        <>
          <Alert severity="info" sx={{ mb: 1 }}>
            {dateKey
              ? "ยอดลงบาร์รายวัน = ยอดนับสุดท้ายของสินค้านั้นในวันงานก่อนหน้า (แห้ง + เปียก) + รับโอนเข้า − โอนออก/คืน Stock ของวันนี้"
              : "ยอดลงบาร์สุทธิทั้ง Event = รับโอนเข้า − โอนออก/คืน Stock"}
            {" · เฉพาะรายการโอนที่ยืนยันแล้ว"}
            · ไม่หักเบิก/เสียหาย/สูญหาย ·
            ยอดติดลบได้เมื่อโอนออกมากกว่ารับเข้าในช่วงที่เลือก
          </Alert>
          <MatrixRecords onReload={refresh} loading={loading}
            points={allocationRows.map(row => ({id:row.id,name:row.name,stock:row.isStock,total:Boolean(row.groupMembers),
              groupName: !row.isStock && !row.groupMembers ? data.points.find(p => p.id === primaryStock.get(row.id))?.name : undefined}))}
            products={allocationProducts} value={allocationText} renderValue={allocationCell}
            empty="ยังไม่มีสินค้าที่รับเข้าในจุดที่ดูแล" />
          {data.stockBalances.length > 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              Stock คงเหลือคำนวณ = รับของสะสม + โอนเข้า − โอนออก − เบิก/เสียหาย/สูญหาย
              {dateKey ? " · สะสมถึงสิ้นวันที่เลือก" : " · รวมทั้ง Event"}
              {" · เฉพาะโอนที่ยืนยันแล้ว ไม่ใช่ยอดนับจริง"}
            </Typography>
          )}

        </>
      ) : (
        <>
          {tab === "transfers" && (
            <Stack direction="row" sx={{ gap: 1, mb: 1, alignItems: "center" }}>
              <Button
                variant={pendingOnly ? "contained" : "outlined"}
                onClick={() => setPendingOnly(pendingOnly ? false : "all")}
              >
                {pendingOnly === "mine" ? "รอฉันยืนยันรับ" : "รอยืนยัน"} ({data.history.filter(m => m.status === "PENDING" && (pendingOnly !== "mine" || (m.canConfirm && m.lines.length > 0))).length})
              </Button>
              <Typography variant="caption">
                ต้นทางแก้ไข/ลบ · ปลายทางยืนยัน · Assistant และ Head Manpower
                ทำแทนได้ทุกจุด
              </Typography>
            </Stack>
          )}
          <Records onReload={refresh}
            compact
            rowHeight={44}
            loading={loading}
            rows={history}
            empty="ไม่พบรายการตามตัวกรอง"
            columns={[
              {
                field: "code",
                headerName: "เลขที่",
                width: 140,
                valueFormatter: (v) => code(v),
              },
              {
                field: "businessDate",
                headerName: "วันที่ลงยอด",
                width: 135,
                valueFormatter: (v) => formatEventDate(v),
              },
              {
                field: "kind",
                headerName: "ประเภท",
                width: 100,
                valueFormatter: (v) => names[v as Kind],
              },
              {
                field: "source",
                headerName: "ต้นทาง / จุด",
                width: 150,
                valueGetter: (_, m) => m.source.name,
              },
              {
                field: "destination",
                headerName: "ปลายทาง",
                width: 150,
                valueGetter: (_, m) => m.destination?.name ?? "-",
              },
              {
                field: "status",
                headerName: "สถานะ",
                width: 130,
                renderCell: ({ row }) => (
                  <Chip
                    size="small"
                    color={row.status === "PENDING" ? "warning" : "success"}
                    label={
                      row.status === "PENDING"
                        ? "รอยืนยัน"
                        : row.kind === "TRANSFER"
                          ? "ยืนยันแล้ว"
                          : "มีผลแล้ว"
                    }
                  />
                ),
              },
              {
                field: "occurredAt",
                headerName: "เวลาเกิดรายการ",
                width: 175,
                valueFormatter: (v) => time(v),
              },
              { field: "reason", headerName: "เหตุผล", width: 180 },
              {
                field: "actions",
                headerName: "จัดการ",
                width: 300,
                sortable: false,
                filterable: false,
                renderCell: ({ row }) => (
                  <>
                    <Button onClick={() => setDetail(row)}>ดู</Button>
                    {row.canConfirm && (
                      <Button
                        disabled={loading}
                        onClick={() => setConfirm(row)}
                      >
                        ยืนยันรับ
                      </Button>
                    )}
                    {row.canEdit && (
                      <>
                        <Button disabled={loading} onClick={() => setEdit(row)}>
                          แก้ไข
                        </Button>
                        <Button
                          color="error"
                          disabled={loading}
                          onClick={() => setRemove(row)}
                        >
                          ลบ
                        </Button>
                      </>
                    )}
                  </>
                ),
              },
            ]}
          />
          {tab === "depletion" && (
            <Box component="section" sx={{ mt: 3 }} aria-labelledby="depletion-summary-heading">
              <Typography id="depletion-summary-heading" component="h2" variant="h6" sx={{ mb: 1 }}>
                สรุปเบิก / เสียหาย / สูญหาย
              </Typography>
              <Records onReload={refresh}
                compact
                loading={loading}
                rows={data.depletion}
                empty="ยังไม่มียอดเบิก/เสียหาย/สูญหาย"
                columns={[
                  {
                    field: "point",
                    headerName: "จุด",
                    width: 150,
                    valueGetter: (_, r) => r.point.name,
                  },
                  {
                    field: "product",
                    headerName: "สินค้า",
                    minWidth: 200,
                    flex: 1,
                    valueGetter: (_, r) => r.product.name,
                  },
                  {
                    field: "issue",
                    headerName: "เบิก",
                    width: 170,
                    valueFormatter: (_, r) => quantity(r.issue, r.product),
                  },
                  {
                    field: "damage",
                    headerName: "เสียหาย",
                    width: 170,
                    valueFormatter: (_, r) => quantity(r.damage, r.product),
                  },
                  {
                    field: "loss",
                    headerName: "สูญหาย",
                    width: 170,
                    valueFormatter: (_, r) => quantity(r.loss, r.product),
                  },
                ]}
              />
            </Box>
          )}
        </>
      )}
      {(newKind || edit) && (
        <MovementForm
          eventId={eventId}
          kind={edit?.kind ?? newKind!}
          movement={edit}
          data={data}
          onClose={() => {
            setEdit(null);
            setNewKind(null);
          }}
          onSaved={saved}
        />
      )}
      {confirm && (
        <FormDialog
          title={`ยืนยันรับ ${code(confirm.code)}?`}
          submit="ยืนยันรับสินค้า"
          onClose={() => setConfirm(null)}
          onSave={async () => {
            await api(
              `/events/${eventId}/movements/${confirm.id}/confirm`,
              "POST",
              { version: confirm.version },
            );
            await refresh();
            setSuccess("ยืนยันรับแล้ว ยอดต้นทางและปลายทางอัปเดตแล้ว");
          }}
        >
          <Detail movement={confirm} />
        </FormDialog>
      )}
      {remove && (
        <ConfirmDelete
          title={`ลบ ${code(remove.code)}?`}
          detail={
            remove.status === "PENDING"
              ? "ลบรายการรอยืนยันนี้ ยังไม่มียอดโอนที่ต้องถอน"
              : remove.kind === "TRANSFER"
                ? "ลบใบโอนที่ยืนยันแล้ว ยอดลงบาร์ของทั้งต้นทางและปลายทางจะคำนวณใหม่ทันที"
                : "ลบรายการนี้ ยอดเบิก/เสียหาย/สูญหายจะคำนวณใหม่ทันที"
          }
          onClose={() => setRemove(null)}
          onConfirm={async () => {
            await api(`/events/${eventId}/movements/${remove.id}`, "DELETE", {
              version: remove.version,
            });
            await refresh();
            setSuccess("ลบรายการและปรับยอดแล้ว");
          }}
        />
      )}
      {detail && (
        <Dialog open fullWidth maxWidth="md" onClose={() => setDetail(null)}>
          <DialogTitle>
            {code(detail.code)} ·{" "}
            {detail.status === "PENDING" ? "รอยืนยัน" : "มีผลแล้ว"}
          </DialogTitle>
          <DialogContent>
            <Detail movement={detail} onReload={refresh} loading={loading} />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDetail(null)}>ปิด</Button>
          </DialogActions>
        </Dialog>
      )}
    </>
  );
}
