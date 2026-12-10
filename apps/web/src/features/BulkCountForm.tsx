import { useRef, useState } from 'react';
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import { FormDialog } from '../components/Forms';
import type { Product } from './Products';
import type { Count } from './Counts';
const fields = ['dryPrimary', 'wetPrimary', 'wetSecondary', 'wetMl'] as const;
export interface CountLine { productId: string; version: number; unitsPerPrimary: number; dryPrimary: number; wetPrimary: number; wetSecondary: number; wetMl: number }
export type LatestCount = Pick<Count, 'productId' | 'dryUnits' | 'wetUnits' | 'wetMl' | 'round'> & {businessDate: string};
function original(product: Product, count?: Pick<Count, 'dryUnits' | 'wetUnits' | 'wetMl'>) {
  return count ? [count.dryUnits / product.unitsPerPrimary, Math.floor(count.wetUnits / product.unitsPerPrimary), count.wetUnits % product.unitsPerPrimary, count.wetMl] : ['', '', '', ''];
}
export function BulkCountForm({ products, counts, context, onLatest, onClose, onSave }: {
  onLatest: () => Promise<LatestCount[]>; products: Product[]; counts: Count[]; context: string; onClose: () => void; onSave: (lines: CountLine[]) => Promise<void>;
}) {
  const [prefills, setPrefills] = useState(new Map<string, LatestCount>());
  const [fetching, setFetching] = useState(false);
  const [feedback, setFeedback] = useState('');
  const edited = useRef(new Set<string>());
  async function fillLatest() {
    setFetching(true);
    try {
      const prior = await onLatest();
      const eligible = new Set(products.map(product => product.id));
      for (const count of counts) eligible.delete(count.productId);
      const additions = prior.filter(count => eligible.has(count.productId) && !edited.current.has(count.productId) && !prefills.has(count.productId));
      setPrefills(new Map([...prefills, ...additions.map(count => [count.productId, count] as const)]));
      setFeedback(additions.length ? `เติมยอดล่าสุด ${additions.length} สินค้าแล้ว` : 'ไม่มีสินค้าให้เติมยอดล่าสุด');
    } catch (error) {
      setFeedback((error as Error).message);
    } finally {
      setFetching(false);
    }
  }
  return <FormDialog title="บันทึกยอด" maxWidth="lg" submit="บันทึกยอด" onClose={onClose} onSave={async form => {
    if (fetching) throw new Error('กรุณารอให้โหลดตัวเลขเสร็จก่อนบันทึก');
    const lines: CountLine[] = [];
    for (const p of products) {
      const count = counts.find(c => c.productId === p.id);
      const raw = fields.map(f => String(form.get(`${p.id}:${f}`) ?? '').trim());
      if (raw.every(v => v === '')) continue;
      const values = raw.map(v => Number(v || 0));
      if (values.some((v,i) => !Number.isFinite(v) || v < 0 || (i < 3 && !Number.isInteger(v)))) throw new Error(`${p.name}: จำนวนต้องเป็นจำนวนเต็มไม่ติดลบ ยกเว้น ml ใส่ทศนิยมได้`);
      if (count && values.every((v,i) => v === original(p,count)[i])) continue;
      lines.push({ productId:p.id,version:count?.version ?? 0,unitsPerPrimary:p.unitsPerPrimary,dryPrimary:values[0]!,wetPrimary:values[1]!,wetSecondary:values[2]!,wetMl:values[3]! });
    }
    if (!lines.length) throw new Error('กรอกอย่างน้อยหนึ่งสินค้า หรือแก้ยอดก่อนบันทึก');
    await onSave(lines);
  }}>
    <Stack direction="row" sx={{alignItems:'center', justifyContent:'space-between', gap:1}}>
      <Typography variant="subtitle2">{context}</Typography>
      <Button type="button" variant="outlined" disabled={fetching} onClick={() => void fillLatest()}>{fetching ? 'กำลังดึงยอด…' : 'ยอดล่าสุด'}</Button>
    </Stack>
    {feedback && <Typography role="status" variant="body2">{feedback}</Typography>}
    <Alert severity="info">กรอกได้ทุกสินค้าแล้วบันทึกครั้งเดียว แถวที่ว่างทั้งหมดจะข้ามไปและไม่ลบยอดเดิม กรอก 0 เมื่อนับแล้วไม่มีของ ช่องอื่นที่เว้นว่างในแถวที่กรอกจะคิดเป็น 0</Alert>
    {products.map(p => {
      const count = counts.find(c => c.productId === p.id);
      const prior = prefills.get(p.id);
      const values = original(p,count ?? prior);
      return <Box key={p.id + (prior ? '-filled' : '')} onChange={() => edited.current.add(p.id)} sx={{borderBottom:1,borderColor:'divider',pb:2}}>
        <Typography variant="subtitle2" sx={{mb:1}}>{p.name} {count ? '· มียอดเดิม' : ''}</Typography>
        {prior && <Typography variant="caption">ยอดจาก {prior.businessDate.split('-').reverse().join('/')} · {prior.round === 'OPEN' ? 'รอบเปิด' : prior.round === 'CLOSE' ? 'รอบปิด' : prior.round.slice(1,3) + ':00'}</Typography>}
        <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr 1fr',md:'repeat(4, 1fr)'},gap:1}}>
          {fields.map((f,i) => (i === 3 && p.category !== 'เหล้า') || (i === 2 && !p.secondaryUnit) ? null : <TextField key={f} size="small" type="number"
            name={`${p.id}:${f}`} label={[`แห้ง (${p.primaryUnit})`,`เปียก (${p.primaryUnit})`,`เปียกเศษ (${p.secondaryUnit})`,'เหล้าเหลือ (ml)'][i]}
            defaultValue={values[i]} disabled={i === 3 && !p.volumeMl}
            slotProps={{htmlInput:{min:0,step:i === 3 ? 0.001 : 1,'aria-label':`${p.name} ${['ยอดแห้ง','ยอดเปียกหน่วยหลัก','ยอดเปียกหน่วยรอง','เหล้าเหลือ ml'][i]}`}}} />)}
        </Box>
        <Stack sx={{mt:0.5}}><Typography variant="caption" color="text.secondary">{p.secondaryUnit ? `1 ${p.primaryUnit} = ${p.unitsPerPrimary} ${p.secondaryUnit}` : p.primaryUnit}</Typography>
          {p.category === 'เหล้า' && <Typography variant="caption" color="text.secondary">{p.volumeMl ? 'ขวดเต็มที่เปิดแล้วลงยอดเปียก ส่วนขวดที่ใช้บางส่วนลง ml เท่านั้น ไม่ให้นับซ้ำ' : 'ยังไม่ระบุปริมาตรต่อขวด จึงยังลง ml ไม่ได้'}</Typography>}
        </Stack>
      </Box>;
    })}
  </FormDialog>;
}
