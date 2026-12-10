import { useState, type ReactNode } from 'react';
import { Box } from '@mui/material';
import type { GridColDef } from '@mui/x-data-grid';
import { Records } from './Records';

export interface MatrixAxis { id: string; name: string; stock?: boolean; total?: boolean; groupName?: string }
export function MatrixRecords({ points, products, value, renderValue, onReload, loading, empty }: {
  points: MatrixAxis[]; products: MatrixAxis[];
  value: (pointId: string, productId: string) => string;
  renderValue?: (pointId: string, productId: string) => ReactNode;
  onReload?: () => Promise<unknown> | void; loading?: boolean; empty?: string;
}) {
  const [flipped, setFlipped] = useState(false);
  const rows = flipped ? products : points;
  const axes = flipped ? points : products;
  const columns: GridColDef<MatrixAxis>[] = [
    { field: 'name', headerName: flipped ? 'สินค้า' : 'บาร์ / Stock', width: 240, sortable: false,
      renderCell: ({row}) => <Box sx={{ color: row.stock ? '#7b1fa2' : 'inherit', fontWeight: row.total ? 700 : 'inherit' }}>{row.name}</Box> },
    ...(!flipped && points.some(point => point.groupName) ? [{field:'groupName',headerName:'Stock หลัก',width:150,sortable:false}] : []),
    ...axes.map(axis => ({ field: 'axis:' + axis.id, headerName: axis.name, width: 300, sortable: false,
      align: 'right' as const, headerAlign: 'right' as const,
      cellClassName: flipped && axis.total ? 'matrix-total-cell' : '',
      headerClassName: flipped && axis.total ? 'matrix-total-cell' : '',
      valueGetter: (_: unknown, row: MatrixAxis) => value(flipped ? axis.id : row.id, flipped ? row.id : axis.id),
      renderCell: ({row}: {row: MatrixAxis}) => {
        const point = flipped ? axis : row;
        const pointId = point.id, productId = flipped ? row.id : axis.id;
        return <Box component="span" sx={{ color: point.stock ? '#7b1fa2' : 'inherit', fontWeight: point.total ? 700 : 'inherit', fontVariantNumeric: 'tabular-nums' }}>
          {renderValue ? renderValue(pointId, productId) : value(pointId, productId)}
        </Box>;
      },
    })),
  ];
  return <Records compact rows={rows} columns={columns} loading={loading} onReload={onReload}
    onFlip={() => setFlipped(previous => !previous)} flipped={flipped}
    getRowClassName={({row}) => row.total ? 'stock-group-total' : ''} empty={empty} />;
}
