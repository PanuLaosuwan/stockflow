import { Tab, Tabs } from '@mui/material';
import dayjs from 'dayjs';
import type { EventDetails } from '../lib/api';

export function EventDayTabs({ event, value, onChange }: {
  event: Pick<EventDetails, 'startDate' | 'endDate'>;
  value: string;
  onChange: (day: string) => void;
}) {
  const days: string[] = [];
  if (event.startDate && event.endDate) {
    const end = dayjs(event.endDate);
    for (let day = dayjs(event.startDate); day.isValid() && !day.isAfter(end, 'day'); day = day.add(1, 'day')) {
      days.push(day.format('YYYY-MM-DD'));
    }
  }
  return <Tabs value={value} onChange={(_, day: string) => onChange(day)}
    variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile
    aria-label="วันที่รายงาน" sx={{ maxWidth: '100%', minWidth: 0 }}>
    <Tab value="" label="ทั้งหมด" />
    {days.map(day => <Tab key={day} value={day} label={dayjs(day).format('DD/MM')} title={dayjs(day).format('DD/MM/YYYY')} />)}
  </Tabs>;
}
