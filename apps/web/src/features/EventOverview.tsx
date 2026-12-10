import { Box, Chip, Stack, Typography } from "@mui/material";
import { roleName, compareEventMembers, pointKindName, type Point, type Workspace } from "../lib/api";
import { Records } from "../components/Records";

export function EventOverview({ workspace, onReload }: { workspace: Workspace; onReload: () => Promise<void> }) {
  const points = [...workspace.overviewPoints].sort((a,b)=>({CONTROL_CENTER:0,STOCK:1,BAR:2}[a.kind]-{CONTROL_CENTER:0,STOCK:1,BAR:2}[b.kind])||a.name.localeCompare(b.name,'th',{numeric:true}));
  const members=[...workspace.overviewMembers].sort(compareEventMembers);
  const groups=[{id:'unassigned',name:'ยังไม่ได้ลงจุด',kind:'',members:members.filter(m=>m.assignments.length===0)},...points.map(p=>({...p,members:members.filter(m=>m.assignments.some(a=>a.pointId===p.id))}))];
  const rows=groups.flatMap(g=>g.members.length?g.members.map(m=>({id:`${g.id}-${m.id}`,point:g.name,kind:g.kind,nickname:m.user.nickname,fullName:m.user.fullName,role:roleName[m.role]})):g.id==='unassigned'?[]:[{id:g.id,point:g.name,kind:g.kind,nickname:'ยังไม่มีผู้ดูแล',fullName:'',role:'-'}]);
  return <Stack spacing={2}>
    <Box component="section" aria-label="ภาพรวมทีม" sx={{minWidth:0}}>
      <Stack direction="row" sx={{gap:1,flexWrap:'wrap',mb:1,alignItems:'center'}}>
        <Typography component="h2" variant="subtitle1" sx={{fontWeight:600}}>ทีมและจุดทำงาน</Typography>
        <Chip size="small" label={`${points.filter(p=>p.kind==='BAR').length} บาร์`}/>
        <Chip size="small" label={`${points.filter(p=>p.kind==='STOCK').length} Stock`}/>
        <Chip size="small" label={`${points.filter(p=>p.kind==='CONTROL_CENTER').length} Control Center`}/>
        <Chip size="small" label={`ทีม ${members.length} คน`}/>
      </Stack>
      <Records onReload={onReload} compact rows={rows} empty="ยังไม่มีจุดทำงานหรือสมาชิก" columns={[
        {field:'point',headerName:'จุดทำงาน',minWidth:160,flex:1,sortable:false},
        {field:'kind',headerName:'ประเภทจุด',width:150,sortable:false,valueFormatter:v=>pointKindName[v as Point['kind']]??'-'},
        {field:'nickname',headerName:'ผู้ดูแล',minWidth:160,flex:1,sortable:false},
        {field:'role',headerName:'ตำแหน่ง',width:150,sortable:false},
        {field:'fullName',headerName:'ชื่อ–นามสกุล',minWidth:180,flex:1,sortable:false,valueFormatter:v=>v||'-'},
      ]}/>
      <Typography variant="caption" color="text.secondary" sx={{display:'block',mt:0.5}}>เรียง: ยังไม่ได้ลงจุด → Control Center → Stock → Bar · Assistant และ Head Manpower ดูแลทั้ง Event แม้ไม่ได้ลงจุด</Typography>
    </Box>

  </Stack>;
}
