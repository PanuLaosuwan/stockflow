import { createUuid } from "../lib/uuid";
import { formatProductQuantity as receiptQuantity } from "../lib/quantities";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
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
import type { DateTimeValidationError, DateValidationError } from "@mui/x-date-pickers/models";
import dayjs, { type Dayjs } from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import { api } from "../lib/api";
import { Heading, Records } from "../components/Records";
import { FormDialog, ConfirmDelete } from "../components/Forms";
import { ProductCategoryChip } from "../components/ProductCategoryChip";
import type { Product } from "./Products";
dayjs.extend(utc);
dayjs.extend(timezone);
const zone = "Asia/Bangkok";
const code = (n: number) => `RCV-${String(n).padStart(6, "0")}`;
const dateTime = (iso: string) =>
  dayjs(iso).tz(zone).format("DD/MM/YYYY HH:mm");
interface Stock {
  id: string;
  name: string;
}
interface Receipt {
  id: string;
  code: number;
  stockPointId: string;
  stock: Stock;
  receivedAt: string;
  receivedDay: string;
  note: string;
  createdAt: string;
  updatedAt: string;
  createdBy: { nickname: string } | null;
  updatedBy: { nickname: string } | null;
  version: number;
  lines: { productId: string; quantity: number; product: Product }[];
}
interface ReceiptData {
  stocks: Stock[];
  products: Product[];
  receipts: Receipt[];
  summary: {
    id: string;
    product: Product;
    quantity: number;
    receiptCount: number;
  }[];
}
interface FormLine {
  key: string;
  product: Product | null;
  primary: string;
  secondary: string;
}
function ReceiptForm({
  eventId,
  receipt,
  data,
  onClose,
  onSaved,
}: {
  eventId: string;
  receipt: Receipt | null;
  data: ReceiptData;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [stockId, setStockId] = useState(
    receipt?.stockPointId ??
      (data.stocks.length === 1 ? data.stocks[0]!.id : ""),
  );
  const [receivedAt, setReceivedAt] = useState<Dayjs | null>(
    receipt ? dayjs(receipt.receivedAt).tz(zone) : dayjs().tz(zone),
  );
  const [dateError, setDateError] = useState<DateTimeValidationError>(null);
  const [requestId] = useState(() => createUuid());
  const [lines, setLines] = useState<FormLine[]>(() =>
    receipt?.lines.length
      ? receipt.lines.map((l) => ({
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
      [...data.products, ...(receipt?.lines.map((l) => l.product) ?? [])].map(
        (p) => [p.id, p],
      ),
    ).values(),
  ];
  function change(key: string, update: Partial<FormLine>) {
    setLines((old) =>
      old.map((l) => (l.key === key ? { ...l, ...update } : l)),
    );
  }
  return (
    <FormDialog
      title={receipt ? `แก้ไข ${code(receipt.code)}` : "รับสินค้าเข้า Stock"}
      onClose={onClose}
      onSave={async (d) => {
        if (!receivedAt?.isValid() || dateError)
          throw new Error("กรุณาระบุวันที่และเวลารับจริงให้ถูกต้อง");
        if (!stockId) throw new Error("กรุณาเลือก Stock");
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
            throw new Error(
              "จำนวนรับแต่ละรายการต้องเป็นจำนวนเต็ม และมากกว่า 0",
            );
          return {
            productId: l.product.id,
            primaryQuantity,
            secondaryQuantity,
            unitsPerPrimary: l.product.unitsPerPrimary,
          };
        });
        if (new Set(items.map((l) => l.productId)).size !== items.length)
          throw new Error("สินค้าในใบรับต้องไม่ซ้ำกัน");
        await api(
          `/events/${eventId}/receipts${receipt ? "/" + receipt.id : ""}`,
          receipt ? "PUT" : "POST",
          {
            stockPointId: stockId,
            receivedAt: receivedAt.toISOString(),
            note: String(d.get("note") ?? ""),
            lines: items,
            ...(receipt ? { version: receipt.version } : { requestId }),
          },
        );
        await onSaved();
      }}
    >
      <Alert severity="info">
        บันทึกแล้วมีผลทันที · รับของก่อนวันงานได้ · เวลาไทย
      </Alert>
      <TextField
        select
        label="Stock ที่รับสินค้า"
        required
        value={stockId}
        onChange={(e) => setStockId(e.target.value)}
      >
        {data.stocks.map((s) => (
          <MenuItem key={s.id} value={s.id}>
            {s.name}
          </MenuItem>
        ))}
      </TextField>
      <DateTimePicker
        label="วันที่–เวลารับจริง"
        value={receivedAt}
        onChange={setReceivedAt}
        onError={setDateError}
        timezone={zone}
        format="DD/MM/YYYY HH:mm"
        ampm={false}
        slotProps={{
          textField: {
            required: true,
            fullWidth: true,
            helperText: dateError
              ? "วันที่หรือเวลาไม่ถูกต้อง"
              : "วัน/เดือน/ปี ค.ศ. · เวลาไทย (24 ชั่วโมง)",
          },
        }}
      />
      {lines.map((line, index) => (
        <Paper key={line.key} variant="outlined" sx={{ p: 1.5 }}>
          <Stack spacing={1.5}>
            <Stack
              direction="row"
              sx={{ alignItems: "center", justifyContent: "space-between" }}
            >
              <Typography variant="subtitle2">รายการ {index + 1}</Typography>
              <Button
                color="error"
                disabled={lines.length === 1}
                onClick={() =>
                  setLines((old) => old.filter((l) => l.key !== line.key))
                }
                aria-label={`ลบรายการ ${index + 1}`}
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
              onChange={(_, p) => change(line.key, { product: p })}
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
                label={`จำนวน${line.product?.primaryUnit ?? "หน่วยหลัก"}`}
                type="number"
                value={line.primary}
                onChange={(e) => change(line.key, { primary: e.target.value })}
                slotProps={{ htmlInput: { min: 0, max: 2147483647, step: 1 } }}
                fullWidth
              />
              {line.product?.secondaryUnit && <TextField
                label={`เศษ${line.product?.secondaryUnit ?? "หน่วยรอง"}`}
                type="number"
                value={line.secondary}
                onChange={(e) =>
                  change(line.key, { secondary: e.target.value })
                }
                slotProps={{ htmlInput: { min: 0, max: 2147483647, step: 1 } }}
                fullWidth
              />}
            </Stack>
            {line.product?.secondaryUnit && (
              <Typography variant="caption" color="text.secondary">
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
          ยังไม่มีสินค้าใน Event ให้ Assistant หรือ Head Manpower
          เพิ่มสินค้าเข้า Event ก่อน
        </Alert>
      )}
      <TextField
        name="note"
        label="หมายเหตุ"
        multiline
        minRows={2}
        defaultValue={receipt?.note ?? ""}
        slotProps={{ htmlInput: { maxLength: 4000 } }}
      />
    </FormDialog>
  );
}
export function Receipts({ eventId }: { eventId: string }) {
  const [data, setData] = useState<ReceiptData>({
    stocks: [],
    products: [],
    receipts: [],
    summary: [],
  });
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [tab, setTab] = useState("history");
  const [stockId, setStockId] = useState(""),
    [day, setDay] = useState<Dayjs | null>(null),
    [product, setProduct] = useState<Product | null>(null);
  const [edit, setEdit] = useState<Receipt | "new" | null>(null),
    [remove, setRemove] = useState<Receipt | null>(null),
    [detail, setDetail] = useState<Receipt | null>(null);
  const [filterDateError, setFilterDateError] = useState<DateValidationError>(null);
  const invalidDate = Boolean(day && (!day.isValid() || filterDateError));
  const requestSequence = useRef(0);
  const dateKey = day?.isValid() ? day.format("YYYY-MM-DD") : "";
  async function refresh() {
    const sequence = ++requestSequence.current;
    if (invalidDate) { setLoading(false); return; }
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (stockId) q.set("stockPointId", stockId);
      if (dateKey) q.set("day", dateKey);
      const result = await api<ReceiptData>(`/events/${eventId}/receipts?${q}`);
      if (sequence === requestSequence.current) {
        setData(result);
        setDetail(current => current ? result.receipts.find(receipt => receipt.id === current.id) ?? null : null);
        setError("");
      }
    } catch (e) {
      if (sequence === requestSequence.current) setError((e as Error).message);
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
    return () => {
      requestSequence.current++;
    };
  }, [eventId, stockId, dateKey, invalidDate]);
  const visibleReceipts = data.receipts.filter(
    (r) => !product || r.lines.some((l) => l.productId === product.id),
  );
  const productOptions = [
    ...new Map(
      [
        ...data.products,
        ...data.receipts.flatMap((r) => r.lines.map((l) => l.product)),
      ].map((p) => [p.id, p]),
    ).values(),
  ];
  return (
    <>
      <Heading
        title="รับสินค้าเข้าสต็อก"
        description="บันทึกแต่ละรอบที่มาส่ง · วันที่รับจริงแยกจากวันที่จัดงาน"
        action={
          <Button
            variant="contained"
            disabled={loading || !data.stocks.length}
            onClick={() => setEdit("new")}
          >
            รับสินค้าเข้า
          </Button>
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
          sx={{ mb: 2 }}
          action={<Button onClick={() => void refresh()}>โหลดใหม่</Button>}
        >
          {error}
        </Alert>
      )}
      {!loading && !error && !data.stocks.length && (
        <Alert severity="info" sx={{ mb: 2 }}>
          ยังไม่มี Stock ที่คุณมีสิทธิ์รับสินค้า กรุณาให้ Manager สร้างจุด Stock
          หรือมอบหมายจุดให้คุณ
        </Alert>
      )}
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={1.5}
        sx={{ mb: 2, flexWrap: "wrap", rowGap: 1.5 }}
      >
        <TextField
          select
          label="จุด Stock"
          slotProps={{select:{displayEmpty:true},inputLabel:{shrink:true}}}
          value={stockId}
          onChange={(e) => setStockId(e.target.value)}
          size="small"
          sx={{ minWidth: 180 }}
        >
          <MenuItem value="">ทุก Stock ที่ดูแล</MenuItem>
          {data.stocks.map((s) => (
            <MenuItem key={s.id} value={s.id}>
              {s.name}
            </MenuItem>
          ))}
        </TextField>
        <DatePicker
          label="วันที่รับ (ว่าง = ทั้ง Event)"
          value={day}
          onChange={setDay}
          onError={setFilterDateError}
          format="DD/MM/YYYY"
          slotProps={{ textField: { size: "small" } }}
        />
        <Autocomplete
          value={product}
          onChange={(_, p) => setProduct(p)}
          options={productOptions}
          isOptionEqualToValue={(a, b) => a.id === b.id}
          getOptionLabel={(p) => p.name}
          sx={{ minWidth: 220, flex: 1 }}
          renderInput={(params) => (
            <TextField {...params} label="สินค้า (ทั้งหมด)" size="small" />
          )}
        />
        <Button
          onClick={() => {
            setStockId("");
            setDay(null);
            setProduct(null);
          }}
        >
          ล้างตัวกรอง
        </Button>
      </Stack>
      {!invalidDate && !error && <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        {dateKey
          ? `ยอดรับวันที่ ${day!.format("DD/MM/YYYY")}`
          : "ยอดรับรวมทั้ง Event"}{" "}
        · {visibleReceipts.length} ใบรับ · แบ่งวันตามเวลาไทย
      </Typography>}
      <Tabs
        value={tab}
        onChange={(_, v) => setTab(v)}
        aria-label="ข้อมูลรับสินค้า"
        sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}
      >
        <Tab value="history" label="ประวัติรับเข้า" />
        <Tab value="summary" label="สรุปยอดรับ" />
      </Tabs>
      {invalidDate ? <Alert severity="warning">กรุณาระบุวันที่ให้ถูกต้อง หรือล้างวันที่เพื่อดูทั้ง Event</Alert> : error ? <Alert severity="info">ยังไม่แสดงยอดจนกว่าจะโหลดข้อมูลสำเร็จ</Alert> : tab === "history" ? (
        <Records onReload={refresh}
          compact
          rowHeight={44}
          loading={loading}
          rows={visibleReceipts}
          empty="ไม่พบใบรับตามตัวกรอง"
          columns={[
            {
              field: "code",
              headerName: "เลขที่ใบรับ",
              width: 145,
              valueFormatter: (v) => code(v),
            },
            {
              field: "receivedAt",
              headerName: "วันที่–เวลารับจริง",
              width: 175,
              valueFormatter: (v) => dateTime(v),
            },
            {
              field: "stock",
              headerName: "Stock",
              width: 150,
              valueGetter: (_, r) => r.stock.name,
            },
            {
              field: "lines",
              headerName: "รายการ",
              width: 95,
              valueGetter: (_, r) => r.lines.length,
            },
            { field: "note", headerName: "หมายเหตุ", minWidth: 160, flex: 1 },
            {
              field: "createdBy",
              headerName: "ผู้บันทึก",
              width: 140,
              valueGetter: (_, r) => r.createdBy?.nickname ?? "บัญชีถูกลบ",
            },
            {
              field: "actions",
              headerName: "จัดการ",
              width: 210,
              sortable: false,
              filterable: false,
              renderCell: ({ row }) => (
                <>
                  <Button onClick={() => setDetail(row)}>ดู</Button>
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
              ),
            },
          ]}
        />
      ) : (
        <Records onReload={refresh}
          compact
          rowHeight={44}
          loading={loading}
          rows={data.summary.filter((r) => !product || r.id === product.id)}
          empty="ยังไม่มียอดรับตามตัวกรอง"
          columns={[
            {
              field: "name",
              headerName: "สินค้า",
              minWidth: 200,
              flex: 1,
              valueGetter: (_, r) => r.product.name,
            },
            {
              field: "category",
              headerName: "ประเภท",
              width: 130,
              valueGetter: (_, r) => r.product.category,
              renderCell: ({ row }) => (
                <ProductCategoryChip category={row.product.category} />
              ),
            },
            {
              field: "quantity",
              headerName: "ยอดรับรวม",
              width: 210,
              valueFormatter: (_, row) => receiptQuantity(row.quantity, row.product),
            },
            { field: "receiptCount", headerName: "จำนวนรอบ", width: 100 },
            {
              field: "actions",
              headerName: "ประวัติ",
              width: 120,
              sortable: false,
              filterable: false,
              renderCell: ({ row }) => (
                <Button
                  onClick={() => {
                    setProduct(row.product);
                    setTab("history");
                  }}
                >
                  ดูใบรับ
                </Button>
              ),
            },
          ]}
        />
      )}
      {edit && (
        <ReceiptForm
          eventId={eventId}
          receipt={edit === "new" ? null : edit}
          data={data}
          onClose={() => setEdit(null)}
          onSaved={async () => {
            await refresh();
            setSuccess(
              "บันทึกใบรับแล้ว · ประวัติและยอดสรุปแสดงตามตัวกรองที่เลือก",
            );
          }}
        />
      )}
      {remove && (
        <ConfirmDelete
          title={`ลบ ${code(remove.code)}?`}
          detail="ลบใบรับและทุกรายการในใบนี้ ยอดรับรายวันและยอดรวม Event จะลดลงทันที การดำเนินการนี้กู้คืนไม่ได้"
          onClose={() => setRemove(null)}
          onConfirm={async () => {
            await api(`/events/${eventId}/receipts/${remove.id}`, "DELETE", {
              version: remove.version,
            });
            await refresh();
          }}
        />
      )}
      {detail && (
        <Dialog open onClose={() => setDetail(null)} fullWidth maxWidth="md">
          <DialogTitle>
            {code(detail.code)} · {detail.stock.name}
          </DialogTitle>
          <DialogContent>
            <Stack spacing={1.5}>
              <Typography>
                รับจริง {dateTime(detail.receivedAt)} (เวลาไทย)
              </Typography>
              <Typography variant="body2" color="text.secondary">
                บันทึกโดย {detail.createdBy?.nickname ?? "บัญชีถูกลบ"} ·{" "}
                {dateTime(detail.createdAt)}
                <br />
                แก้ไขล่าสุดโดย {detail.updatedBy?.nickname ??
                  "บัญชีถูกลบ"} · {dateTime(detail.updatedAt)}
              </Typography>
              {detail.note && (
                <Typography
                  sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                >
                  หมายเหตุ: {detail.note}
                </Typography>
              )}
              <Records onReload={refresh} loading={loading}
                compact
                rows={detail.lines.map((l) => ({ ...l, id: l.productId }))}
                empty="สินค้าของใบรับนี้ถูกลบจากรายการกลางแล้ว"
                columns={[
                  {
                    field: "name",
                    headerName: "สินค้า",
                    minWidth: 180,
                    flex: 1,
                    valueGetter: (_, r) => r.product.name,
                  },
                  {
                    field: "quantity",
                    headerName: "จำนวนรับ",
                    width: 200,
                    renderCell: ({ row }) =>
                      receiptQuantity(row.quantity, row.product),
                  },
                ]}
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDetail(null)}>ปิด</Button>
          </DialogActions>
        </Dialog>
      )}
    </>
  );
}
