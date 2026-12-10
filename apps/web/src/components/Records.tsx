import { createContext, useContext, useRef, useState } from "react";
import { GridToolbar } from "@mui/x-data-grid/internals";
import { Box, Typography, Tooltip, Alert, SvgIcon } from "@mui/material";
import {
  DataGrid, useGridRootProps, ColumnsPanelTrigger, FilterPanelTrigger, ToolbarButton,
  type GridColDef,
  type DataGridProps,
  type GridValidRowModel,
} from "@mui/x-data-grid";
const ReloadContext = createContext<{ reload?: () => void; busy: boolean; flip?: () => void; flipped?: boolean }>({ busy: false });
function RecordsToolbar() {
  const { slots } = useGridRootProps();
  const { reload, busy, flip, flipped } = useContext(ReloadContext);
  return <GridToolbar mainControls={<>
    {reload && <Tooltip title="โหลดข้อมูลล่าสุด"><span><ToolbarButton aria-label="โหลดข้อมูลล่าสุด" disabled={busy} onClick={reload}><SvgIcon fontSize="small"><path d="M17.65 6.35A7.95 7.95 0 0 0 12 4a8 8 0 1 0 7.75 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4z" /></SvgIcon></ToolbarButton></span></Tooltip>}
    {flip && <Tooltip title="สลับแกนตาราง"><ToolbarButton aria-label="สลับแกนตาราง" aria-pressed={flipped} onClick={flip}><SvgIcon fontSize="small"><path d="M4 4h6v6H4zm10 10h6v6h-6zM14 4h6v6h-2V7.4l-5.3 5.3-1.4-1.4L16.6 6H14zM4 14h2v2.6l5.3-5.3 1.4 1.4L7.4 18H10v2H4z" /></SvgIcon></ToolbarButton></Tooltip>}
    <Tooltip title="คอลัมน์"><ColumnsPanelTrigger render={<ToolbarButton aria-label="คอลัมน์" />}><slots.columnSelectorIcon fontSize="small" /></ColumnsPanelTrigger></Tooltip>
    <Tooltip title="ตัวกรอง"><FilterPanelTrigger render={<ToolbarButton aria-label="ตัวกรอง" />}><slots.openFilterButtonIcon fontSize="small" /></FilterPanelTrigger></Tooltip>
  </>} />;
}
export function Records<T extends GridValidRowModel>({
  rows,
  columns,
  loading = false,
  empty = "ยังไม่มีข้อมูล",
  compact = false,
  rowHeight,
  getRowClassName,
  onReload,
  onFlip,
  flipped,
}: {
  onFlip?: () => void;
  flipped?: boolean;
  onReload?: () => Promise<unknown> | void;
  rows: T[];
  columns: GridColDef<T>[];
  loading?: boolean;
  empty?: string;
  compact?: boolean;
  rowHeight?: number;
  getRowClassName?: DataGridProps<T>["getRowClassName"];
}) {
  const [reloading, setReloading] = useState(false);
  const [reloadError, setReloadError] = useState("");
  const busyRef = useRef(false);
  async function reload() {
    if (!onReload || busyRef.current || loading) return;
    busyRef.current = true;
    setReloading(true); setReloadError("");
    try { await onReload(); }
    catch (error) { setReloadError(error instanceof Error ? error.message : "โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่"); }
    finally { busyRef.current = false; setReloading(false); }
  }
  return (
    <ReloadContext.Provider value={{ reload: onReload ? reload : undefined, busy: loading || reloading, flip: onFlip, flipped }}>
    {reloadError && <Alert severity="error">{reloadError}</Alert>}

    <Box
      sx={{
        height: compact ? 760 : 960,
        width: "100%",
        minWidth: 0,
        bgcolor: "background.paper",
      }}
    >
      <DataGrid
        rowHeight={rowHeight ?? (compact ? 36 : 52)}
        columnHeaderHeight={compact ? 36 : 56}
        rows={rows}
        getRowClassName={getRowClassName}
        columns={columns}
        loading={loading || reloading}
        slots={{ toolbar: RecordsToolbar }}
        disableRowSelectionOnClick
        showToolbar
        pageSizeOptions={[50, 100]}
        initialState={{
          pagination: { paginationModel: { pageSize: 50, page: 0 } },
        }}
        localeText={{
          toolbarQuickFilterPlaceholder: "ค้นหา…",
          toolbarQuickFilterLabel: "ค้นหา",
          toolbarColumns: "คอลัมน์",
          toolbarFilters: "ตัวกรอง",
          toolbarDensity: "ความหนาแน่น",
          toolbarExport: "ส่งออก",
          noResultsOverlayLabel: "ไม่พบข้อมูล",
          noRowsLabel: empty,
          paginationRowsPerPage: "แถวต่อหน้า:",
          paginationDisplayedRows: ({from,to,count}) => `${from}–${to} จาก ${count}`,
          paginationItemAriaLabel: type => ({first:"หน้าแรก",last:"หน้าสุดท้าย",previous:"หน้าก่อน",next:"หน้าถัดไป"})[type],
        }}
        sx={{
          borderColor: "divider",
          "& .matrix-total-cell": { bgcolor: "action.selected", fontWeight: 700 },
          "& .stock-group-total, & .stock-group-total:hover": { bgcolor: "action.selected" },
          "& .stock-group-total .MuiDataGrid-cell": { fontWeight: 700 },
          "& .MuiDataGrid-cell": { display: "flex", alignItems: "center" },
        }}
      />
    </Box>
    </ReloadContext.Provider>
  );
}
export function Heading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <Box
      sx={{
        display: "flex",
        gap: 2,
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        mb: 3,
      }}
    >
      <Box>
        <Typography variant="h5" component="h1" sx={{ fontWeight: 600 }}>
          {title}
        </Typography>
        {description && (
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {description}
          </Typography>
        )}
      </Box>
      {action}
    </Box>
  );
}
