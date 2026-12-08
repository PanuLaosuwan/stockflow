import { EventCoverPicker } from "../components/EventCoverPicker";
import { useState } from 'react';
import { TextField } from '@mui/material';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import type { DateValidationError } from '@mui/x-date-pickers/models';
import dayjs, { type Dayjs } from 'dayjs';
import { FormDialog } from '../components/Forms';
import { api, value, type EventInfo } from '../lib/api';
import { eventDayCount } from '../lib/eventDates';
export function EventForm({event,onClose,onSaved}:{event:EventInfo|null;onClose:()=>void;onSaved:()=>Promise<void>}) {
  const [coverImage,setCoverImage]=useState<string|null>(event?.coverImage ?? null);
  const [imageBusy,setImageBusy]=useState(false);
  const [start,setStart]=useState<Dayjs|null>(event?.startDate ? dayjs(event.startDate) : null);
  const [end,setEnd]=useState<Dayjs|null>(event?.endDate ? dayjs(event.endDate) : null);
  const [startError,setStartError]=useState<DateValidationError>(null);
  const [endError,setEndError]=useState<DateValidationError>(null);
  const count = startError || endError ? null : eventDayCount(start?.format('DD/MM/YYYY')??'',end?.format('DD/MM/YYYY')??'');
  return <FormDialog title={event?'แก้ไข Event':'สร้าง Event'} onClose={onClose} onSave={async d=>{
    if(imageBusy)throw new Error('กรุณารอให้เตรียมรูปเสร็จก่อน');
    if(!start?.isValid()||!end?.isValid()||startError||endError)throw new Error('กรุณาเลือกวันที่เริ่มและวันที่สิ้นสุดให้ถูกต้อง');
    const startDate=start.format('YYYY-MM-DD'),endDate=end.format('YYYY-MM-DD');
    if(endDate<startDate)throw new Error('วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม');
    await api('/events'+(event?'/'+event.id:''),event?'PUT':'POST',{name:value(d,'name'),venue:value(d,'venue'),startDate,endDate,coverImage});
    await onSaved();
  }}>
    <EventCoverPicker value={coverImage} onChange={setCoverImage} onBusy={setImageBusy} />
    <TextField name="name" label="ชื่อ Event" required defaultValue={event?.name??''}/>
    <TextField name="venue" label="สถานที่" required defaultValue={event?.venue??''}/>
    <DatePicker label="วันที่เริ่ม" value={start} onChange={setStart} onError={setStartError} format="DD/MM/YYYY" views={['year','month','day']} slotProps={{textField:{required:true,fullWidth:true,helperText:startError?'กรุณาเลือกวันที่ที่ถูกต้อง':'วัน/เดือน/ปี ค.ศ. (dd/mm/yyyy)'},openPickerButton:{'aria-label':'เลือกวันที่เริ่ม'}}}/>
    <DatePicker label="วันที่สิ้นสุด" value={end} onChange={setEnd} onError={setEndError} minDate={start?.isValid()?start:undefined} format="DD/MM/YYYY" views={['year','month','day']} slotProps={{textField:{required:true,fullWidth:true,helperText:endError?'วันที่สิ้นสุดต้องถูกต้องและไม่ก่อนวันที่เริ่ม':'วัน/เดือน/ปี ค.ศ. (dd/mm/yyyy)'},openPickerButton:{'aria-label':'เลือกวันที่สิ้นสุด'}}}/>
    <TextField label="จำนวนวัน" value={count==null?'-':`${count} วัน`} slotProps={{input:{readOnly:true}}} helperText="คำนวณอัตโนมัติ นับรวมวันเริ่มและวันสิ้นสุด"/>
  </FormDialog>;
}
