import { Box, Typography } from "@mui/material";
import {
  DataGrid,
  type GridColDef,
  type DataGridProps,
  type GridValidRowModel,
} from "@mui/x-data-grid";
export function Records<T extends GridValidRowModel>({
  rows,
  columns,
  loading = false,
  empty = "ยังไม่มีข้อมูล",
  compact = false,
  rowHeight,
  getRowClassName,
}: {
  rows: T[];
  columns: GridColDef<T>[];
  loading?: boolean;
  empty?: string;
  compact?: boolean;
  rowHeight?: number;
  getRowClassName?: DataGridProps<T>["getRowClassName"];
}) {
  return (
    <Box
      sx={{
        height: compact ? 380 : 480,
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
        loading={loading}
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
          "& .stock-group-total, & .stock-group-total:hover": { bgcolor: "action.selected" },
          "& .stock-group-total .MuiDataGrid-cell": { fontWeight: 700 },
          "& .MuiDataGrid-cell": { display: "flex", alignItems: "center" },
        }}
      />
    </Box>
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
