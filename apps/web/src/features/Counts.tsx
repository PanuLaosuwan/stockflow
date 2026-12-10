import { ConfirmDelete } from "../components/Forms";
import { EventDayTabs } from "../components/EventDayTabs";
import type { EventDetails } from "../lib/api";
import { CountRemainderText } from "../components/CountRemainderText";
import { CountSummary } from "./CountSummary";
import { BulkCountForm, type LatestCount } from "./BulkCountForm";
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Chip, MenuItem, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { TimePicker } from '@mui/x-date-pickers/TimePicker';
import dayjs, { type Dayjs } from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { api, type Point } from '../lib/api';
import { Heading, Records } from '../components/Records';
import { ProductCategoryChip } from '../components/ProductCategoryChip';
import { formatCountRemainder, formatProductQuantity } from '../lib/quantities';
import type { Product } from './Products';
dayjs.extend(utc); dayjs.extend(timezone);
const zone = 'Asia/Bangkok';
export interface Count { businessDate: string; usageUnits?: number | null; usageIssue?: string | null; id: string; pointId: string; round: string; productId: string; dryUnits: number; wetUnits: number; wetMl: number; version: number; updatedAt: string; countedAt: string; actor: { nickname: string } | null }
interface Data { receivedProductIds: Record<string, string[]>; catalogIds: string[]; points: Point[]; products: Product[]; counts: Count[] }
export function Counts({ eventId, event }: { eventId: string; event: EventDetails }) {
  const [data,setData] = useState<Data>({receivedProductIds:{},points:[],products:[],counts:[],catalogIds:[]});
  const [tab, setTab] = useState<'entry' | 'summary' | 'usage' | 'total'>('entry');
  const [pointId,setPointId] = useState('');
  const [date,setDate] = useState<Dayjs | null>(dayjs().tz(zone));
  const [time,setTime] = useState<Dayjs | null>(dayjs().tz(zone).startOf('hour'));
  const [reportDay, setReportDay] = useState('');
  const [summaryRound, setSummaryRound] = useState('ALL');
  const [mode,setMode] = useState('H');
  const [manualTime, setManualTime] = useState(false);
  const [error,setError] = useState(''), [success,setSuccess] = useState(''), [loading,setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [bulk,setBulk] = useState(false);
  const [cancelRound, setCancelRound] = useState<null | {
    pointId: string; businessDate: string; round: string; detail: string;
    counts: { id: string; version: number }[];
  }>(null);
  useEffect(() => {
    if (manualTime || bulk || cancelRound || mode !== 'H') return;
    const syncHour = () => {
      const now = dayjs().tz(zone).startOf('hour');
      setTime(previous => previous?.isSame(now) ? previous : now);
    };
    syncHour();
    const timer = window.setInterval(syncHour, 1000);
    return () => window.clearInterval(timer);
  }, [bulk, manualTime, mode, cancelRound]);
  const sequence = useRef(0);
  const valid = tab !== 'entry' || Boolean(date?.isValid() && (mode !== 'H' || time?.isValid()));
  const businessDate = date?.isValid() ? date.format('YYYY-MM-DD') : '';
  const round = mode === 'H' ? `H${time?.isValid() ? time.format('HH') : '00'}` : mode;
  const countedAt = valid && tab === 'entry' && mode === 'H' ? dayjs.tz(`${businessDate} ${time!.format('HH')}:00`,zone).toISOString() : undefined;
  const queryRound = tab === 'entry' ? round : undefined;
  const point = data.points.find(p => p.id === pointId);
  async function refresh(keepTables = false) {
    const seq = ++sequence.current;
    if (!valid) { setLoading(false); return; }
    setRefreshing(keepTables);
    setLoading(true); setError('');
    try {
      const q = new URLSearchParams();
      if (tab === 'entry') { q.set('businessDate', businessDate); q.set('round', round); }
      else if (tab !== 'total' && reportDay) q.set('businessDate', reportDay);
      if (tab === 'usage') q.set('usage', reportDay ? 'true' : 'total');
      if (tab === 'total') q.set('usage', 'total');

      const result = await api<Data>(`/events/${eventId}/counts?${q}`);
      if (seq !== sequence.current) return;
      setData(result);
      setPointId(current => result.points.some(p => p.id === current) ? current : result.points[0]?.id ?? '');
    } catch(e) { if(seq === sequence.current) setError((e as Error).message); }
    finally { if(seq === sequence.current) { setLoading(false); setRefreshing(false); } }
  }
  useEffect(() => { void refresh(); return () => { sequence.current++; }; },[eventId,businessDate,queryRound,valid,tab,reportDay]);
  const pointCounts = data.counts.filter(count => count.pointId === pointId && (tab !== 'entry' || (count.businessDate === businessDate && (count.round.startsWith('H') ? count.round.slice(0,3) : count.round) === round)));
  const byProduct = new Map(pointCounts.map(count => [count.productId, count]));
  const catalog = new Set(data.catalogIds);
  const pointProducts = data.products.filter(product => data.receivedProductIds[pointId]?.includes(product.id) && (catalog.has(product.id) || byProduct.has(product.id)));
  const rows = pointProducts.map(p => ({...p,count:byProduct.get(p.id)}));
  const roundLabel = mode === 'OPEN' ? 'รอบเปิด' : mode === 'CLOSE' ? 'รอบปิด' : `รอบ ${time?.format('HH')}:00`;
  const byRound = new Map<string,Count[]>();
  for (const count of data.counts) {
    const key = count.round.startsWith('H') ? count.round.slice(0,3) : count.round;
    const list = byRound.get(key) ?? [];
    list.push(count);
    byRound.set(key,list);
  }
  const summaryLabel = (key: string) => key === 'OPEN' ? 'รอบเปิด' : key === 'CLOSE' ? 'รอบปิด' : `รอบ ${key.slice(1)}:00`;
  const selectedSummary = byRound.has(summaryRound) ? summaryRound : 'ALL';
  const reportedRounds = Array.from(byRound.keys()).sort((a,b) => {
    const order = (key: string) => key === 'OPEN' ? -1 : key === 'CLOSE' ? 24 : (Number(key.slice(1,3)) + 16) % 24;
    return order(a) - order(b);
  });
  const reportDays = reportDay ? [reportDay] : [...new Set(data.counts.map(count => count.businessDate))].sort();
  return <>
    <Heading title="นับยอด" description="เลือกจุดและรอบ แล้วรายงานเฉพาะสินค้าที่นับได้ สินค้าที่ไม่ได้รายงานจะไม่เป็นศูนย์" />
    <Tabs value={tab} onChange={(_, value) => setTab(value)} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile aria-label="เมนูย่อยนับยอด" sx={{ mb: 2, borderBottom: 1, borderColor: 'divider' }}>
      <Tab value="entry" label="กรอกยอดเหลือ" />
      <Tab value="summary" label="สรุปการนับยอด" />
      <Tab value="usage" label="ยอดใช้รายวัน" />
      <Tab value="total" label="ยอดใช้รวม" />
    </Tabs>
    {error && <Alert severity="error" sx={{mb:2}} action={<Button onClick={() => void refresh()}>โหลดใหม่</Button>}>{error}</Alert>}
    {success && <Alert severity="success" sx={{mb:2}} onClose={() => setSuccess('')}>{success}</Alert>}
    <Stack direction={{xs:'column',md:'row'}} sx={{gap:2,mb:2,flexWrap:'wrap'}}>
      {tab === 'entry' && <TextField select label="จุดที่นับ" value={pointId} onChange={e => setPointId(e.target.value)} sx={{minWidth:180}}>{data.points.map(p => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}</TextField>}
      {tab === 'entry' && <DatePicker label="วันงาน" value={date} onChange={setDate} format="DD/MM/YYYY" />}
      {(tab === 'summary' || tab === 'usage') && <EventDayTabs event={event} value={reportDay} onChange={setReportDay} />}
      {tab === 'entry' && <TextField select label="รอบนับ" value={mode} onChange={e => setMode(e.target.value)} sx={{minWidth:200}}>
        <MenuItem value="OPEN">นับยอดเปิด{point?.kind === 'STOCK' ? ' Stock' : 'บาร์'}</MenuItem>
        <MenuItem value="H">ช่วงเวลา</MenuItem>
        <MenuItem value="CLOSE">นับยอดปิด{point?.kind === 'STOCK' ? ' Stock' : 'บาร์'}</MenuItem>
      </TextField>}
      <Stack direction="row" spacing={1} sx={{ alignItems:'center', minWidth:0 }}>
        {tab === 'entry' && mode === 'H' && <TimePicker label="รอบชั่วโมง" value={time} onChange={value => { setManualTime(true); setTime(value); }} views={['hours']} format="HH:00" ampm={false} sx={{minWidth:0,flex:1}} />}
        {tab === 'entry' && <Button variant="contained" sx={{flexShrink:0}} disabled={loading || !valid || !!error || !pointId || !pointProducts.length} onClick={() => setBulk(true)}>บันทึกยอด</Button>}
      </Stack>
      {tab === 'entry' && <Button color="error" disabled={loading || !valid || !!error || !pointCounts.length} onClick={() => setCancelRound({
        pointId, businessDate, round, counts: pointCounts.map(count => ({ id: count.id, version: count.version })),
        detail: `${point?.name} · ${date?.format('DD/MM/YYYY')} · ${roundLabel} · ${pointCounts.length} สินค้า จะลบยอดนับทั้งหมดของรอบนี้และกลับเป็นยังไม่รายงาน รายงานที่เกี่ยวข้องจะคำนวณใหม่`,
      })}>ยกเลิกยอดนับรอบนี้</Button>}
    </Stack>
    {cancelRound && <ConfirmDelete title="ยกเลิกยอดนับรอบนี้?" detail={cancelRound.detail} onClose={() => setCancelRound(null)} onConfirm={async () => {
      const { detail: _detail, ...payload } = cancelRound;
      await api(`/events/${eventId}/counts/round`, 'DELETE', payload);
      await refresh(); setSuccess('ยกเลิกยอดนับรอบนี้แล้ว กลับเป็นยังไม่รายงาน');
    }} />}
    {tab === 'entry' && <>
    {bulk && <BulkCountForm onLatest={() => api<LatestCount[]>(`/events/${eventId}/counts/latest?${new URLSearchParams({pointId,businessDate,round})}`)} products={pointProducts} counts={pointCounts} context={`${point?.name} · วันงาน ${date?.format('DD/MM/YYYY')} · ${roundLabel}`} onClose={() => setBulk(false)} onSave={async lines => {
      await api(`/events/${eventId}/counts/batch`, 'PUT', {pointId,businessDate,round,countedAt,lines});
      await refresh(); setSuccess(`บันทึกยอด ${lines.length} สินค้าแล้ว`);
    }} />}
    {!loading && !data.points.length && <Alert severity="info">ยังไม่มีจุดที่คุณมีสิทธิ์นับยอด</Alert>}
    {valid && !error && pointId && <Records onReload={refresh} compact loading={loading} rows={rows} empty="ยังไม่มีสินค้าใน Event" columns={[
      {field:'name',headerName:'สินค้า',minWidth:220,flex:1},
      {field:'category',headerName:'ประเภท',width:110,renderCell:({row}) => <ProductCategoryChip category={row.category} />},
      {field:'status',headerName:'สถานะรอบนี้',width:150,renderCell:({row}) => <Chip size="small" color={row.count ? 'success' : 'default'} label={row.count ? 'รายงานแล้ว' : 'ยังไม่รายงาน'} />},
      {field:'dry',headerName:'ยอดแห้ง',width:150,valueGetter:(_,row) => row.count ? formatProductQuantity(row.count.dryUnits,row) : '-'},
      {field:'wet',headerName:'ยอดเปียก',width:200,valueGetter:(_,row) => row.count ? `${formatProductQuantity(row.count.wetUnits,row)}${row.count.wetMl ? ` + ${row.count.wetMl} ml` : ''}` : '-'},
      {field:'remaining',headerName:'ยอดเหลือ',description:'แห้งหน่วยหลัก/เปียกหน่วยหลัก/เปียกหน่วยรอง',width:300,valueGetter:(_,row) => row.count ? formatCountRemainder(row.count,row) : '-',renderCell:({row}) => <CountRemainderText value={row.count ? formatCountRemainder(row.count,row) : '-'} />},
      {field:'actor',headerName:'ผู้รายงาน',width:130,valueGetter:(_,row) => row.count ? row.count.actor?.nickname ?? 'ผู้ใช้ถูกลบ' : '-'},
      {field:'updated',headerName:'บันทึกล่าสุด',width:180,valueGetter:(_,row) => row.count ? dayjs(row.count.updatedAt).tz(zone).format('DD/MM/YYYY HH:mm') : '-'},
    ]} />}

    </>}
    {tab !== 'entry' && loading && <Typography role="status">กำลังโหลดสรุปยอด…</Typography>}
    {tab === 'total' && !error && (!loading || refreshing) && <CountSummary receivedProductIds={data.receivedProductIds} loading={loading} onReload={() => refresh(true)} usage total points={data.points} products={data.products} counts={data.counts} period="ทั้ง Event" />}
    {tab === 'usage' && valid && !error && (!loading || refreshing) && <>
      {!reportDays.length && <Alert severity="info">ยังไม่มียอดปิดสำหรับคำนวณยอดใช้</Alert>}
      {reportDays.map(day => <CountSummary receivedProductIds={data.receivedProductIds} loading={loading} onReload={() => refresh(true)} key={day} usage points={data.points} products={data.products}
        counts={data.counts.filter(count => count.businessDate === day && count.round === 'CLOSE')}
        period={dayjs(day).format('DD/MM/YYYY')} />)}
    </>}
    {tab === 'summary' && valid && !error && (!loading || refreshing) && <>
      {reportedRounds.length > 0 && (
        <Tabs
          aria-label="รอบที่รายงาน"
          value={selectedSummary}
          onChange={(_, value: string) => setSummaryRound(value)}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          sx={{ maxWidth: '100%', borderBottom: 1, borderColor: 'divider' }}
        >
          <Tab value="ALL" label="ทุกรอบ" />
          {reportedRounds.map(key => <Tab key={key} value={key} label={summaryLabel(key)} />)}
        </Tabs>
      )}
      {!reportedRounds.length && <Alert severity="info">ยังไม่มีรายงานในวันงานที่เลือก</Alert>}
      {reportDays.flatMap(day => reportedRounds.filter(key => selectedSummary === 'ALL' || key === selectedSummary).map(key => {
        const counts = byRound.get(key)!.filter(count => count.businessDate === day);
        return counts.length ? <CountSummary receivedProductIds={data.receivedProductIds} loading={loading} onReload={() => refresh(true)} key={`${day}:${key}`} points={data.points} products={data.products} counts={counts}
          period={`${dayjs(day).format('DD/MM/YYYY')} · ${summaryLabel(key)}`} /> : null;
      }))}

    </>}
  </>;
}
