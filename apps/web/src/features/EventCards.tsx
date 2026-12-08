import { useState } from "react";
import { Box, Button, Card, Chip, IconButton, Menu, MenuItem, Skeleton, Stack, SvgIcon, Tab, Tabs, TextField, Typography } from "@mui/material";
import { roleName, type EventInfo } from "../lib/api";
import { formatEventDate } from "../lib/eventDates";

export type EventShortcut = "counts" | "pending" | "movements" | "receipts";

interface Props {
  events: EventInfo[];
  loading: boolean;
  manager: boolean;
  onTeam: (event: EventInfo) => void;
  onEnter: (event: EventInfo, shortcut?: EventShortcut) => void;
  onEdit: (event: EventInfo) => void;
  onDelete: (event: EventInfo) => void;
}
function EventCard({ event, manager, onTeam, onEnter, onEdit, onDelete }: Omit<Props, "events" | "loading"> & { event: EventInfo }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const membership = event.memberships[0];
  return (
    <Card variant="outlined" component="article" sx={{ display: "flex", flexDirection: "column", minWidth: 0, borderRadius: 2, transition: "border-color 150ms", "&:hover": { borderColor: "primary.main" } }}>
      <Box sx={{ p: 2, flex: 1 }}>
        <Box sx={{ display: "flex", gap: 2, alignItems: "center" }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography component="h2" variant="h6" sx={{ fontWeight: 650, lineHeight: 1.4, overflowWrap: "anywhere", mb: 1 }}>{event.name}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere", mb: 1 }}>{event.venue || "ยังไม่ระบุสถานที่"}</Typography>
        <Typography variant="caption" color="text.secondary">วันที่จัดงาน</Typography>
        <Typography variant="body2" sx={{ fontWeight: 500, mt: 0.5 }}>{event.startDate && event.endDate ? `${formatEventDate(event.startDate)} – ${formatEventDate(event.endDate)}` : "ยังไม่ระบุวันที่"}</Typography>
        <Box sx={{ mt: 1 }}><Chip sx={{ maxWidth: "100%" }} size="small" color={membership ? "primary" : "default"} variant="outlined" label={membership ? roleName[membership.role] : "คุณยังไม่ได้เข้าร่วม"} /></Box>
        </Box>
        {event.coverImage && <Box component="img" src={event.coverImage} alt={`รูปปก ${event.name}`} loading="lazy"
          sx={{ width: "32%", maxWidth: 160, aspectRatio: "1 / 1", objectFit: "cover", borderRadius: 1, flexShrink: 0 }} />}
        </Box>
      <Stack direction="row" sx={{ mt: 1.5, gap: 1, flexWrap: "wrap", alignItems: "center" }}>
        {manager && <Button variant={membership ? "outlined" : "contained"} disableElevation onClick={() => onTeam(event)} sx={{ minHeight: 44 }}>จัดทีม</Button>}
        <Button variant={membership ? "contained" : "outlined"} disableElevation disabled={!membership} onClick={() => onEnter(event)}>
          {membership?.role === "HEAD_BAR" ? "นับยอด" : membership?.role === "HEAD_STOCK" ? "รับของ/ลงของ" : "เข้าพื้นที่งาน"}
        </Button>
        {membership?.role === "HEAD_STOCK" && <Button onClick={() => onEnter(event, "movements")}>โยกของ</Button>}
        {membership && event.pendingReceipts > 0 && <Button variant="outlined" onClick={() => onEnter(event, "pending")}>รอยืนยันรับ ({event.pendingReceipts})</Button>}
        {manager && <IconButton aria-label={`จัดการ ${event.name}`} aria-haspopup="menu" aria-expanded={Boolean(anchor)} onClick={e => setAnchor(e.currentTarget)} sx={{ width: 44, height: 44, ml: "auto" }}><SvgIcon><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></SvgIcon></IconButton>}
      </Stack>
      </Box>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        <MenuItem onClick={() => { setAnchor(null); onEdit(event); }}>แก้ไข Event</MenuItem>
        <MenuItem sx={{ color: "error.main" }} onClick={() => { setAnchor(null); onDelete(event); }}>ลบ Event</MenuItem>
      </Menu>
    </Card>
  );
}
export function EventCards({ events, loading, ...actions }: Props) {
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [query, setQuery] = useState("");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const isPast = (event: EventInfo) => Boolean(event.endDate && event.endDate < today);
  const upcoming = events.filter(e => !isPast(e));
  const past = events.filter(isPast);
  const visible = (tab === "past" ? past : upcoming).filter(e => `${e.name} ${e.venue}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).sort((a, b) => tab === "past" ? (b.endDate || "").localeCompare(a.endDate || "") : (a.startDate || "9999").localeCompare(b.startDate || "9999"));
  return <>
    <Tabs value={tab} onChange={(_, value) => setTab(value)} aria-label="ช่วงเวลาของ Event" sx={{ borderBottom: 1, borderColor: "divider", mb: 2.5 }}>
      <Tab id="events-upcoming-tab" aria-controls="events-panel" value="upcoming" label={`กำลังมาถึง${loading ? "" : ` (${upcoming.length})`}`} />
      <Tab id="events-past-tab" aria-controls="events-panel" value="past" label={`ผ่านไปแล้ว${loading ? "" : ` (${past.length})`}`} />
    </Tabs>
    <Box role="tabpanel" id="events-panel" aria-labelledby={`events-${tab}-tab`} aria-busy={loading}>
      <TextField label="ค้นหาชื่อ Event หรือสถานที่" value={query} onChange={e => setQuery(e.target.value)} size="small" sx={{ mb: 2.5, width: { xs: "100%", sm: 360 } }} />
      {loading ? <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", xl: "repeat(3, minmax(0, 1fr))" }, gap: 2 }}>
        {[0,1,2].map(n => <Skeleton key={n} variant="rounded" height={330} />)}
      </Box> : visible.length ? <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", xl: "repeat(3, minmax(0, 1fr))" }, gap: 2 }}>
        {visible.map(event => <EventCard key={event.id} event={event} {...actions} />)}
      </Box> : <Box sx={{ border: 1, borderColor: "divider", borderStyle: "dashed", borderRadius: 2, py: 7, px: 2, textAlign: "center" }}>
        <Typography sx={{ fontWeight: 600 }}>{query.trim() ? "ไม่พบ Event ที่ค้นหา" : tab === "past" ? "ยังไม่มี Event ที่ผ่านไปแล้ว" : "ยังไม่มี Event ที่กำลังมาถึง"}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{query.trim() ? "ลองค้นหาด้วยชื่อหรือสถานที่อื่น" : actions.manager ? "สร้าง Event ได้จากปุ่มด้านบน" : "Event จะปรากฏเมื่อคุณได้รับมอบหมาย"}</Typography>
      </Box>}
    </Box>
  </>;
}
