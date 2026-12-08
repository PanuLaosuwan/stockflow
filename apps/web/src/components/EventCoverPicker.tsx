import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';

async function prepareCover(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('เลือกรูป JPG, PNG หรือ WebP');
  if (file.size > 5 * 1024 * 1024) throw new Error('เลือกรูปขนาดไม่เกิน 5 MB');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    let scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    for (let attempt = 0; attempt < 5; attempt++) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('ไม่สามารถเตรียมรูปได้');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', 0.82);
      if (data.startsWith('data:image/jpeg;base64,') && data.length <= 349000) return data;
      scale *= 0.75;
    }
    throw new Error('รูปมีขนาดใหญ่เกินไป กรุณาเลือกรูปอื่น');
  } finally { URL.revokeObjectURL(url); }
}

export function EventCoverPicker({ value, onChange, onBusy }: {
  value: string | null; onChange: (image: string | null) => void; onBusy: (busy: boolean) => void;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  useEffect(() => () => { sequence.current++; }, []);
  return <Stack spacing={1}>
    <Typography variant="subtitle2">รูปปก Event</Typography>
    {value && <Box component="img" src={value} alt="ตัวอย่างรูปปก Event" sx={{ width:'100%', height:180, objectFit:'cover', borderRadius:1 }} />}
    <Stack direction="row" spacing={1}>
      <Button component="label" variant="outlined" disabled={busy}>
        {busy ? 'กำลังเตรียมรูป…' : value ? 'เปลี่ยนรูป' : 'อัปโหลดรูป'}
        <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="เลือกรูปปก Event" style={{position:'absolute',width:1,height:1,overflow:'hidden',clipPath:'inset(50%)'}} onChange={async event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          const request = ++sequence.current;
          setBusy(true); onBusy(true); setError('');
          try {
            const image = await prepareCover(file);
            if (request === sequence.current) onChange(image);
          } catch (error) {
            if (request === sequence.current) setError(error instanceof Error ? error.message : 'อ่านรูปไม่สำเร็จ');
          } finally {
            if (request === sequence.current) { setBusy(false); onBusy(false); }
          }
        }} />
      </Button>
      {value && <Button color="error" disabled={busy} onClick={() => { onChange(null); setError(''); }}>ลบรูป</Button>}
    </Stack>
    <Typography variant="caption" color="text.secondary">JPG, PNG หรือ WebP ไม่เกิน 5 MB · แนะนำรูปแนวนอน · รูปจะถูกบันทึกเมื่อกดบันทึก Event</Typography>
    {error && <Alert severity="error">{error}</Alert>}
  </Stack>;
}
