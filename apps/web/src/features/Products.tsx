import type { GridColDef } from "@mui/x-data-grid";
import { ProductCategoryChip } from "../components/ProductCategoryChip";
import { useEffect, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  IconButton,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { api } from "../lib/api";
import { Heading, Records } from "../components/Records";
import { FormDialog, ConfirmDelete } from "../components/Forms";
export interface Product {
  id: string;
  code: number;
  name: string;
  category: string;
  primaryUnit: string;
  secondaryUnit: string;
  unitsPerPrimary: number;
  volumeMl: number | null;
  _count?: { events: number };
}
interface EventProduct {
  productId: string;
  position: number;
  product: Product;
}
const categories = [
  "เบียร์",
  "เหล้า",
  "มิกเซอร์",
  "น้ำเปล่า",
  "บรรจุภัณฑ์",
  "ของแจก",
  "merchandise",
      "ไซรัป",
      "อื่นๆ",
];
const primaryUnits = ["ถาด", "แพค", "ขวด", "ชิ้น", "ลัง", "กล่อง", "ถุง"];
const secondaryUnits = ["กระป๋อง", "ขวด", "ชิ้น"];
const code = (p: Product) => `SKU-${String(p.code).padStart(6, "0")}`;
const units = (p: Product) =>
  p.secondaryUnit ? `1 ${p.primaryUnit} = ${p.unitsPerPrimary} ${p.secondaryUnit}` : p.primaryUnit;
export function ProductForm({
  product,
  eventId,
  impact,
  onClose,
  onSaved,
}: {
  product?: Product;
  eventId?: string;
  impact?: string[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [secondaryUnit, setSecondaryUnit] = useState(product?.secondaryUnit ?? "");
  return (
    <FormDialog
      title={
        product
          ? "แก้ไขสินค้า"
          : eventId
            ? "สร้างสินค้าใหม่เข้า Event"
            : "เพิ่มสินค้ากลาง"
      }
      onClose={onClose}
      onSave={async (d) => {
        await api(
          product
            ? `/products/${product.id}`
            : eventId
              ? `/events/${eventId}/products/new`
              : "/products",
          product ? "PUT" : "POST",
          {
            name: d.get("name"),
            category: d.get("category"),
            primaryUnit: d.get("primaryUnit"),
            secondaryUnit,
            unitsPerPrimary: secondaryUnit ? Number(d.get("unitsPerPrimary")) : 1,
            volumeMl: d.get("volumeMl") ? Number(d.get("volumeMl")) : null,
          },
        );
        await onSaved();
      }}
    >
      {product ? (
        <Alert severity="warning">
          การแก้ไขจะเปลี่ยนข้อมูลในทุก Event ที่ใช้สินค้านี้ (
          {impact?.length ?? 0} งาน)
          {impact?.length ? `: ${impact.join(", ")}` : ""}{" "}
          รวมถึงหน่วยและปริมาตรที่ใช้คำนวณ
        </Alert>
      ) : (
        <Alert severity="info">
          รหัสสินค้าออกอัตโนมัติ
          {eventId
            ? " · สินค้าจะถูกสร้างในรายการกลางและเพิ่มเข้า Event นี้"
            : ""}
        </Alert>
      )}
      <TextField
        label="ชื่อสินค้า"
        name="name"
        required
        defaultValue={product?.name ?? ""}
      />
      {(
        [
          { name: "category", label: "ประเภทสินค้า", items: categories },
          { name: "primaryUnit", label: "หน่วยหลัก", items: primaryUnits },

        ] as const
      ).map((field) => (
        <TextField
          key={field.name}
          label={field.label}
          name={field.name}
          select
          required
          defaultValue={product?.[field.name] ?? ""}
          slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
        >
          <option value="" disabled>
            เลือก{field.label}
          </option>
          {field.items.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </TextField>
      ))}
      <TextField select label="หน่วยรอง (ไม่บังคับ)" name="secondaryUnit" value={secondaryUnit} onChange={event => setSecondaryUnit(event.target.value)} slotProps={{select:{native:true},inputLabel:{shrink:true}}}>
        <option value="">ไม่มีหน่วยรอง</option>
        {secondaryUnits.map(unit => <option key={unit} value={unit}>{unit}</option>)}
      </TextField>
      {secondaryUnit && <TextField
        label="จำนวนหน่วยรองต่อ 1 หน่วยหลัก"
        name="unitsPerPrimary"
        type="number"
        required
        defaultValue={product?.unitsPerPrimary ?? ""}
        helperText="เช่น 1 ถาด มี 12 กระป๋อง"
        slotProps={{ htmlInput: { min: 1, max: 2147483647, step: 1 } }}
      />}
      <TextField
        label={secondaryUnit ? "ปริมาตรต่อหน่วยรอง (ml)" : "ปริมาตรต่อหน่วยหลัก (ml)"}
        name="volumeMl"
        type="number"
        defaultValue={product?.volumeMl ?? ""}
        helperText="ไม่บังคับ · เป็นข้อมูลประกอบ"
        slotProps={{ htmlInput: { min: 0.001, step: "any" } }}
      />
    </FormDialog>
  );
}
export function Products() {
  const [rows, setRows] = useState<Product[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [edit, setEdit] = useState<Product | "new" | null>(null),
    [remove, setRemove] = useState<Product | null>(null),
    [impact, setImpact] = useState<string[]>([]),
    [pending, setPending] = useState(false);
  async function refresh() {
    setLoading(true);
    try {
      setRows(await api<Product[]>("/products"));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  async function inspect(p: Product, action: "edit" | "delete") {
    setPending(true);
    try {
      const data = await api<{ event: { name: string } }[]>(
        `/products/${p.id}/impact`,
      );
      setImpact(data.map((x) => x.event.name));
      if (action === "edit") setEdit(p);
      else setRemove(p);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <Heading
        title="สินค้ากลาง"
        description="รายการสินค้าที่ใช้ร่วมกันทุก Event · แต่ละสเปคเป็นสินค้าคนละรายการ"
        action={
          <Button variant="contained" onClick={() => setEdit("new")}>
            เพิ่มสินค้า
          </Button>
        }
      />
      {error && (
        <Alert
          severity="error"
          action={<Button onClick={() => void refresh()}>ลองใหม่</Button>}
          sx={{ mb: 2 }}
        >
          {error}
        </Alert>
      )}
      <Records onReload={refresh}
        rows={rows}
        loading={loading}
        empty="ยังไม่มีสินค้า · เริ่มจากปุ่มเพิ่มสินค้า"
        columns={[
          {
            field: "code",
            headerName: "รหัส",
            width: 140,
            valueFormatter: (v) => `SKU-${String(v).padStart(6, "0")}`,
          },
          { field: "name", headerName: "ชื่อสินค้า", minWidth: 200, flex: 1 },
          {
            field: "category",
            headerName: "ประเภท",
            width: 150,
            renderCell: ({ row }) => (
              <ProductCategoryChip category={row.category} />
            ),
          },
          {
            field: "units",
            headerName: "หน่วยนับ",
            width: 220,
            valueGetter: (_, p) => units(p),
          },
          {
            field: "volumeMl",
            headerName: "ml / หน่วยรอง",
            width: 140,
            valueFormatter: (v) => v ?? "-",
          },
          {
            field: "actions",
            headerName: "จัดการ",
            width: 160,
            sortable: false,
            filterable: false,
            renderCell: ({ row }) => (
              <>
                <Button
                  disabled={pending}
                  onClick={() => void inspect(row, "edit")}
                >
                  แก้ไข
                </Button>
                <Button
                  color="error"
                  disabled={pending}
                  onClick={() => void inspect(row, "delete")}
                >
                  ลบ
                </Button>
              </>
            ),
          },
        ]}
      />
      {edit && (
        <ProductForm
          product={edit === "new" ? undefined : edit}
          impact={impact}
          onClose={() => setEdit(null)}
          onSaved={refresh}
        />
      )}
      {remove && (
        <ConfirmDelete
          title="ลบสินค้าจากรายการกลาง?"
          detail={`ลบ ${code(remove)} · ${remove.name} ออกจากระบบ รวมรายการของสินค้านี้ในใบรับ ประวัติเคลื่อนไหว และยอดนับ และทุก Event ที่ใช้ (${impact.length} งาน)${impact.length ? ": " + impact.join(", ") : ""} การดำเนินการนี้กู้คืนไม่ได้`}
          onClose={() => setRemove(null)}
          onConfirm={async () => {
            await api(`/products/${remove.id}`, "DELETE");
            await refresh();
          }}
        />
      )}
    </>
  );
}
export function EventProducts({
  eventId,
  assistant,
}: {
  eventId: string;
  assistant: boolean;
}) {
  const [rows, setRows] = useState<EventProduct[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [catalog, setCatalog] = useState<Product[]>([]),
    [pick, setPick] = useState(false),
    [selected, setSelected] = useState<Product[]>([]),
    [create, setCreate] = useState(false),
    [remove, setRemove] = useState<Product | null>(null),
    [drag, setDrag] = useState<string | null>(null);
  async function refresh() {
    setLoading(true);
    try {
      setRows(await api<EventProduct[]>(`/events/${eventId}/products`));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, [eventId]);
  async function openPicker() {
    setBusy(true);
    try {
      setCatalog(await api<Product[]>(`/events/${eventId}/product-catalog`));
      setSelected([]);
      setPick(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function move(id: string, target: number) {
    if (busy || loading) return;
    const index = rows.findIndex((x) => x.productId === id);
    if (index < 0 || target < 0 || target >= rows.length || target === index)
      return;
    const next = [...rows];
    const moved = next.splice(index, 1)[0];
    if (!moved) return;
    next.splice(target, 0, moved);
    setBusy(true);
    try {
      await api(`/events/${eventId}/products/order`, "PUT", {
        productIds: next.map((x) => x.productId),
      });
      setRows(next);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const columns: GridColDef<Product & {order:number}>[] = [
    {field:'order',headerName:'ลำดับ',width:assistant?105:65,sortable:false,renderCell:({row})=><Box onDragOver={e=>{if(assistant&&!busy)e.preventDefault();}} onDrop={e=>{e.preventDefault();if(assistant&&drag)void move(drag,row.order-1);setDrag(null);}} sx={{display:'flex',alignItems:'center',width:'100%',height:'100%'}}>
      {assistant&&<IconButton aria-label={`ลากเรียง ${row.name}`} draggable={!busy&&!loading} disabled={busy||loading} onDragStart={e=>{setDrag(row.id);e.dataTransfer.setData('text/plain',row.id);}} onDragEnd={()=>setDrag(null)} sx={{width:44,height:44,cursor:'grab'}}>↕</IconButton>}{row.order}
    </Box>},
    {field:'name',headerName:'สินค้า',flex:1,minWidth:200,sortable:false},
    {field:'category',headerName:'ประเภท',width:130,sortable:false,renderCell:({row})=><ProductCategoryChip category={row.category}/>},
    {field:'code',headerName:'รหัส',width:130,sortable:false,valueFormatter:v=>`SKU-${String(v).padStart(6,'0')}`},
    {field:'units',headerName:'หน่วยนับ',width:190,sortable:false,valueGetter:(_,p)=>units(p)},
    {field:'volumeMl',headerName:'ml / หน่วยรอง',width:130,sortable:false,valueFormatter:v=>v??'-'},
  ];
  if(assistant) columns.splice(1,0,{field:'actions',headerName:'จัดลำดับ / นำออก',width:185,sortable:false,filterable:false,renderCell:({row})=><Stack direction="row">
    <IconButton aria-label={`เลื่อน ${row.name} ขึ้น`} disabled={busy||loading||row.order===1} onClick={()=>void move(row.id,row.order-2)} sx={{width:44,height:44}}>↑</IconButton>
    <IconButton aria-label={`เลื่อน ${row.name} ลง`} disabled={busy||loading||row.order===rows.length} onClick={()=>void move(row.id,row.order)} sx={{width:44,height:44}}>↓</IconButton>
    <Button color="error" disabled={busy||loading} onClick={()=>setRemove(row)}>นำออก</Button>
  </Stack>});
  return (
    <>
      <Heading
        title="สินค้าใน Event"
        description="ลำดับนี้ใช้ร่วมกันทั้งทีมและเป็นลำดับสินค้าในรายงาน"
        action={
          assistant && (
            <Stack direction="row" spacing={1}>
              <Button
                disabled={busy || loading}
                variant="outlined"
                onClick={() => setCreate(true)}
              >
                สร้างสินค้าใหม่
              </Button>
              <Button
                disabled={busy || loading}
                variant="contained"
                onClick={() => void openPicker()}
              >
                เลือกจากรายการกลาง
              </Button>
            </Stack>
          )
        }
      />
      {error && (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          action={<Button onClick={() => void refresh()}>โหลดใหม่</Button>}
        >
          {error}
        </Alert>
      )}
      {assistant && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          ลากปุ่ม ↕ ไปวางที่ช่องลำดับปลายทาง หรือกดขึ้น–ลงเพื่อเรียงลำดับ · นำออกจาก Event
          ไม่ลบสินค้ากลาง
        </Typography>
      )}
      <Records onReload={refresh} compact rowHeight={assistant?44:36} loading={loading} rows={rows.map((r,index)=>({...r.product,order:index+1}))} columns={columns} empty="ยังไม่มีสินค้าใน Event" />
      {pick && (
        <FormDialog
          title="เลือกสินค้าเข้า Event"
          onClose={() => setPick(false)}
          onSave={async () => {
            if (!selected.length)
              throw new Error("กรุณาเลือกอย่างน้อย 1 รายการ");
            await api(`/events/${eventId}/products`, "POST", {
              productIds: selected.map((x) => x.id),
            });
            await refresh();
          }}
        >
          <Autocomplete
            multiple
            options={catalog.filter(
              (p) => !rows.some((r) => r.productId === p.id),
            )}
            value={selected}
            onChange={(_, v) => setSelected(v)}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            getOptionLabel={(p) => `${code(p)} · ${p.name} · ${units(p)}`}
            renderInput={(params) => (
              <TextField
                {...params}
                label="สินค้า"
                helperText="เลือกได้หลายรายการ · สินค้าที่เพิ่มใหม่จะต่อท้าย"
              />
            )}
          />
        </FormDialog>
      )}
      {create && (
        <ProductForm
          eventId={eventId}
          onClose={() => setCreate(false)}
          onSaved={refresh}
        />
      )}
      {remove && (
        <ConfirmDelete
          title="นำสินค้าออกจาก Event?"
          detail={`นำ ${remove.name} ออกจาก Event นี้เท่านั้น สินค้าในรายการกลางและ Event อื่นยังคงอยู่`}
          onClose={() => setRemove(null)}
          onConfirm={async () => {
            await api(`/events/${eventId}/products/${remove.id}`, "DELETE");
            await refresh();
          }}
        />
      )}
    </>
  );
}
