import { eventSummary } from "../lib/eventDates";
import { useEffect, useState } from "react";
import {
  Alert,
  Autocomplete,
  Button,
  Chip,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  api,
  roleName,
  compareEventMembers,
  managesEvent,
  pointKindName,
  value,
  type Team,
  type User,
  type Point,
  type Member,
  type EventRole,
} from "../lib/api";
import { Records, Heading } from "../components/Records";
import { ConfirmDelete, FormDialog } from "../components/Forms";
function MemberForm({
  member,
  team,
  users,
  onClose,
  onSave,
}: {
  member: Member | null;
  team: Team;
  users: User[];
  onClose: () => void;
  onSave: () => Promise<void>;
}) {
  const [user, setUser] = useState<User | null>(member?.user ?? null),
    [role, setRole] = useState<EventRole>(member?.role ?? "HEAD_BAR");
  const [points, setPoints] = useState<Point[]>(
    team.points.filter((p) =>
      member?.assignments.some((a) => a.pointId === p.id),
    ),
  );
  return (
    <FormDialog
      title={member ? "แก้ไขตำแหน่งและจุดดูแล" : "เพิ่มคนเข้า Event"}
      onClose={onClose}
      onSave={async () => {
        if (!user) throw new Error("กรุณาเลือกผู้ใช้");
        await api(`/events/${team.id}/members`, "PUT", {
          userId: user.id,
          role,
          pointIds: points.map((p) => p.id),
        });
        await onSave();
      }}
    >
      <Autocomplete
        options={users.filter(
          (u) =>
            u.id === member?.userId ||
            !team.memberships.some((m) => m.userId === u.id),
        )}
        value={user}
        disabled={!!member}
        onChange={(_, v) => setUser(v)}
        getOptionLabel={(u) => `${u.nickname} · ${u.fullName} (${u.username})`}
        isOptionEqualToValue={(a, b) => a.id === b.id}
        renderInput={(params) => (
          <TextField {...params} label="ผู้ใช้" required />
        )}
      />
      <TextField
        select
        label="ตำแหน่งใน Event"
        value={role}
        onChange={(e) => {
          const next = e.target.value as EventRole;
          setRole(next);
          if (next === "HEAD_BAR")
            setPoints(points.filter((p) => p.kind === "BAR"));
        }}
      >
        {Object.entries(roleName).map(([v, label]) => (
          <MenuItem key={v} value={v}>
            {label}
          </MenuItem>
        ))}
      </TextField>
      <Autocomplete
        multiple
        options={team.points.filter(
          (p) => role !== "HEAD_BAR" || p.kind === "BAR",
        )}
        value={points}
        onChange={(_, v) => setPoints(v)}
        getOptionLabel={(p) =>
          `${p.name} (${pointKindName[p.kind]})`
        }
        isOptionEqualToValue={(a, b) => a.id === b.id}
        renderInput={(params) => (
          <TextField
            {...params}
            label="จุดที่ดูแล"
            helperText={
              managesEvent(role)
                ? "ไม่จำเป็นต้องเลือก · ตำแหน่งนี้มีสิทธิ์ทุกจุดใน Event เสมอ"
                : "เลือกได้หลายจุด และแต่ละจุดมีผู้ดูแลได้หลายคน"
            }
          />
        )}
      />
      {managesEvent(role) && (
        <Alert severity="info">
          Assistant และ Head Manpower ดูและแก้ไขข้อมูลได้ทั้ง Event รวมถึงจุดที่ไม่ได้เลือกไว้
        </Alert>
      )}
    </FormDialog>
  );
}
export function EventTeam({
  eventId,
  onBack,
}: {
  eventId: string;
  onBack: () => void;
}) {
  const [team, setTeam] = useState<Team | null>(null),
    [users, setUsers] = useState<User[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const [pointKind, setPointKind] = useState<Point["kind"]>("BAR");
  const [point, setPoint] = useState<Point | "new" | null>(null),
    [member, setMember] = useState<Member | "new" | null>(null),
    [remove, setRemove] = useState<{
      kind: "points" | "members";
      id: string;
      name: string;
    } | null>(null);
  async function refresh() {
    setLoading(true);
    try {
      const [t, u] = await Promise.all([
        api<Team>(`/events/${eventId}/team`),
        api<User[]>("/users"),
      ]);
      setTeam(t);
      setUsers(u);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, [eventId]);
  const current = point && point !== "new" ? point : null;
  return (
    <>
      <Button onClick={onBack} sx={{ mb: 2 }}>
        ← Event ทั้งหมด
      </Button>
      <Heading
        title={team?.name ?? "จัดทีม Event"}
        description={
          team ? eventSummary(team) : "จัดจุดทำงานและมอบหมายคนในหน้านี้"
        }
      />
      {error && (
        <Alert
          severity="error"
          action={<Button onClick={() => void refresh()}>ลองใหม่</Button>}
        >
          {error}
        </Alert>
      )}
      <Alert severity="info" sx={{ mb: 3 }}>
        หน้านี้ใช้จัดทีมเท่านั้น Manager ต้องเพิ่มตัวเองเข้า Event
        และเลือกตำแหน่งก่อนเข้าพื้นที่งาน
      </Alert>
      <Stack
        direction="row"
        sx={{
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 1,
          mb: 2,
        }}
      >
        <Typography component="h2" variant="h6">
          จุดทำงาน
        </Typography>
        <Button variant="outlined" onClick={() => { setPointKind("BAR"); setPoint("new"); }}>
          เพิ่มจุดทำงาน
        </Button>
      </Stack>
      <Records onReload={refresh}
        rows={team?.points ?? []}
        loading={loading}
        empty="เพิ่มจุดทำงาน เช่น Stock กลาง หรือ Bar A"
        columns={[
          { field: "name", headerName: "จุดทำงาน", minWidth: 180, flex: 1 },
          {
            field: "kind",
            headerName: "ประเภท",
            width: 130,
            valueFormatter: (v) => pointKindName[v as Point["kind"]],
          },
          { field: "primaryStockId", headerName: "Stock หลัก", width: 170,
            valueGetter: (_, row) => row.kind === "BAR" ? team?.points.find(p => p.id === row.primaryStockId)?.name ?? "ยังไม่ระบุ" : "-" },
          {
            field: "actions",
            headerName: "จัดการ",
            width: 170,
            sortable: false,
            renderCell: ({ row }) => (
              <Stack direction="row">
                <Button onClick={() => { setPointKind(row.kind); setPoint(row); }}>แก้ไข</Button>
                <Button
                  color="error"
                  onClick={() =>
                    setRemove({ kind: "points", id: row.id, name: row.name })
                  }
                >
                  ลบ
                </Button>
              </Stack>
            ),
          },
        ]}
      />
      <Stack
        direction="row"
        sx={{
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 1,
          mt: 4,
          mb: 2,
        }}
      >
        <Typography component="h2" variant="h6">
          ทีมและตำแหน่ง
        </Typography>
        <Button
          variant="contained"
          disabled={!team}
          onClick={() => setMember("new")}
        >
          เพิ่มคนเข้า Event
        </Button>
      </Stack>
      <Records onReload={refresh}
        rows={[...(team?.memberships ?? [])].sort(compareEventMembers)}
        loading={loading}
        empty="ยังไม่ได้มอบหมายผู้ใช้เข้า Event นี้"
        columns={[
          {
            field: "name",
            headerName: "ผู้ใช้",
            minWidth: 200,
            flex: 1,
            valueGetter: (_, r) => `${r.user.nickname} · ${r.user.fullName}`,
          },
          {
            field: "role",
            headerName: "ตำแหน่งใน Event",
            width: 150,
            valueFormatter: (v) => roleName[v as EventRole],
          },
          {
            field: "points",
            headerName: "สิทธิ์ดูแล",
            minWidth: 240,
            flex: 1,
            valueGetter: (_, r) =>
              managesEvent(r.role)
                ? "ทุกจุดใน Event"
                : r.assignments
                    .map(
                      (a) => team?.points.find((p) => p.id === a.pointId)?.name,
                    )
                    .join(", ") || "ยังไม่ได้เลือกจุด",
          },
          {
            field: "actions",
            headerName: "จัดการ",
            width: 170,
            sortable: false,
            renderCell: ({ row }) => (
              <Stack direction="row">
                <Button onClick={() => setMember(row)}>แก้ไข</Button>
                <Button
                  color="error"
                  onClick={() =>
                    setRemove({
                      kind: "members",
                      id: row.id,
                      name: row.user.nickname,
                    })
                  }
                >
                  นำออก
                </Button>
              </Stack>
            ),
          },
        ]}
      />
      {point && (
        <FormDialog
          title={current ? "แก้ไขจุดทำงาน" : "เพิ่มจุดทำงาน"}
          onClose={() => setPoint(null)}
          onSave={async (d) => {
            await api(
              `/events/${eventId}/points${current ? "/" + current.id : ""}`,
              current ? "PUT" : "POST",
              { name: value(d, "name"), kind: pointKind, primaryStockId: pointKind === "BAR" ? String(d.get("primaryStockId") || "") || null : null },
            );
            await refresh();
          }}
        >
          <TextField
            name="name"
            label="ชื่อจุดทำงาน"
            defaultValue={current?.name ?? ""}
            required
          />
          <TextField
            select
            name="kind"
            label="ประเภท"
            value={pointKind}
            onChange={e => setPointKind(e.target.value as Point["kind"])}
          >
            <MenuItem value="BAR">Bar</MenuItem>
            <MenuItem value="STOCK">Stock</MenuItem>
            <MenuItem value="CONTROL_CENTER">Control Center</MenuItem>
          </TextField>
          {pointKind === "BAR" && <TextField select label="Stock หลัก" name="primaryStockId" defaultValue={current?.primaryStockId ?? ""}>
            <MenuItem value="">ยังไม่ระบุ</MenuItem>
            {team?.points.filter(p => p.kind === "STOCK" && p.id !== current?.id).map(p => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
          </TextField>}
        </FormDialog>
      )}
      {member && team && (
        <MemberForm
          member={member === "new" ? null : member}
          team={team}
          users={users}
          onClose={() => setMember(null)}
          onSave={refresh}
        />
      )}
      {remove && (
        <ConfirmDelete
          title={
            remove.kind === "members" ? "นำผู้ใช้ออกจาก Event?" : "ลบจุดทำงาน?"
          }
          detail={`${remove.name} - ${remove.kind === "members" ? "ยกเลิกสิทธิ์ใน Event นี้ โดยยังเก็บบัญชีผู้ใช้ไว้" : "ลบจุดนี้และการมอบหมายคนที่ผูกกับจุดนี้"}`}
          onClose={() => setRemove(null)}
          onConfirm={async () => {
            await api(
              `/events/${eventId}/${remove.kind}/${remove.id}`,
              "DELETE",
            );
            await refresh();
          }}
        />
      )}
    </>
  );
}
