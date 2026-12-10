import { Counts } from "./Counts";
import { Movements } from "./Movements";
import { Receipts } from "./Receipts";
import { EventOverview } from "./EventOverview";
import { EventProducts } from "./Products";
import { EventCards, type EventShortcut } from "./EventCards";
import { EventForm } from "./EventForm";
import { eventSummary } from "../lib/eventDates";
import { useEffect, useState } from "react";
import { Alert, Box, Button, Menu, MenuItem, Tabs, Tab } from "@mui/material";
import {
  api,
  roleName,
  managesEvent,
  type EventInfo,
  type User,
  type Workspace,
} from "../lib/api";
import { Heading } from "../components/Records";
import { ConfirmDelete } from "../components/Forms";
import { EventTeam } from "./EventTeam";
export function Events({ user }: { user: User }) {
  const [rows, setRows] = useState<EventInfo[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [edit, setEdit] = useState<EventInfo | "new" | null>(null),
    [remove, setRemove] = useState<EventInfo | null>(null),
    [team, setTeam] = useState<string | null>(null),
    [workspace, setWorkspace] = useState<Workspace | null>(null);
  async function refresh() {
    setLoading(true);
    try {
      setRows(await api<EventInfo[]>("/events"));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  const [workspaceTab, setWorkspaceTab] = useState("movements");
  const [infoAnchor, setInfoAnchor] = useState<HTMLElement | null>(null);
  const [pendingReceipts, setPendingReceipts] = useState(false);
  function selectTab(tab: string) {
    setWorkspaceTab(tab);
    setPendingReceipts(false);
    setInfoAnchor(null);
  }
  async function enter(event: EventInfo, shortcut?: EventShortcut) {
    try {
      const next = await api<Workspace>(`/events/${event.id}/workspace`);
      const home = next.role === "HEAD_BAR" ? "counts" : next.role === "HEAD_STOCK" ? "receipts" : "movements";
      selectTab(shortcut === "pending" ? "movements" : shortcut ?? home);
      setPendingReceipts(shortcut === "pending");
      setWorkspace(next);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const manager = user.role === "MANAGER",
    current = edit && edit !== "new" ? edit : null;
  if (team)
    return (
      <EventTeam
        eventId={team}
        onBack={() => {
          setTeam(null);
          void refresh();
        }}
      />
    );
  if (workspace)
    return (
      <Box sx={{ pb: { xs: "calc(64px + env(safe-area-inset-bottom))", md: 0 } }}> 
        <Button
          onClick={() => {
            setWorkspace(null);
            void refresh();
          }}
          sx={{ mb: 2 }}
        >
          ← Event ทั้งหมด
        </Button>
        <Heading
          title={workspace.event.name}
          description={`${eventSummary(workspace.event)} · ตำแหน่งของคุณ: ${roleName[workspace.role]}`}
          action={<Button aria-haspopup="menu" aria-expanded={Boolean(infoAnchor)} variant="outlined" onClick={e => setInfoAnchor(e.currentTarget)}>ข้อมูล Event ▾</Button>}
        />
        <Menu anchorEl={infoAnchor} open={Boolean(infoAnchor)} onClose={() => setInfoAnchor(null)}>
          <MenuItem selected={workspaceTab === "overview"} onClick={() => selectTab("overview")}>ตำแหน่งและทีม</MenuItem>
          <MenuItem selected={workspaceTab === "products"} onClick={() => selectTab("products")}>รายการของ</MenuItem>
        </Menu>
        <Tabs
          value={["overview", "products"].includes(workspaceTab) ? false : workspaceTab}
          onChange={(_, v) => selectTab(v)}
          variant="fullWidth"
          aria-label="งานภายใน Event"
          sx={{
            position: { xs: "fixed", md: "static" }, bottom: 0, left: 0, right: 0,
            pb: { xs: "env(safe-area-inset-bottom)", md: 0 }, mb: { md: 3 },
            bgcolor: "background.paper", zIndex: theme => theme.zIndex.appBar,
            borderTop: { xs: 1, md: 0 }, borderBottom: { md: 1 }, borderColor: "divider",
          }}
        >
          {(managesEvent(workspace.role) ||
            workspace.role === "HEAD_STOCK") && (
            <Tab value="receipts" label="รับของ/ลงของ" />
          )}
          <Tab value="movements" label="โยกของ" />
          <Tab value="counts" label="นับยอด" />
        </Tabs>
        {workspaceTab === "counts" ? (
          <Counts event={workspace.event} eventId={workspace.event.id} />
        ) : workspaceTab === "movements" ? (
          <Movements event={workspace.event} eventId={workspace.event.id} pendingReceipts={pendingReceipts} />
        ) : workspaceTab === "receipts" &&
          (managesEvent(workspace.role) || workspace.role === "HEAD_STOCK") ? (
          <Receipts eventId={workspace.event.id} />
        ) : workspaceTab === "products" ? (
          <EventProducts
            eventId={workspace.event.id}
            assistant={managesEvent(workspace.role)}
          />
        ) : (
          <EventOverview workspace={workspace} onReload={async () => { setWorkspace(await api<Workspace>(`/events/${workspace.event.id}/workspace`)); }} />
        )}
      </Box>
    );
  return (
    <>
      <Heading
        title="Event"
        description={
          manager
            ? "สร้างงาน จัดจุดทำงาน และมอบหมายทีม"
            : "Event ที่คุณได้รับมอบหมาย"
        }
        action={
          manager && (
            <Button variant="contained" onClick={() => setEdit("new")}>
              สร้าง Event
            </Button>
          )
        }
      />
      {error && (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          action={<Button onClick={() => void refresh()}>ลองใหม่</Button>}
        >
          {error}
        </Alert>
      )}
      <EventCards
        events={rows}
        loading={loading}
        manager={manager}
        onTeam={(event) => setTeam(event.id)}
        onEdit={setEdit}
        onDelete={setRemove}
        onEnter={enter}
      />
      {edit && (
        <EventForm
          event={current}
          onClose={() => setEdit(null)}
          onSaved={refresh}
        />
      )}
      {remove && (
        <ConfirmDelete
          title="ลบ Event?"
          detail={`ลบ ${remove.name} รวมจุดทำงานและการมอบหมายทั้งหมดในงานนี้ โดยเก็บบัญชีผู้ใช้ส่วนกลางไว้`}
          onClose={() => setRemove(null)}
          onConfirm={async () => {
            await api("/events/" + remove.id, "DELETE");
            await refresh();
          }}
        />
      )}
    </>
  );
}
