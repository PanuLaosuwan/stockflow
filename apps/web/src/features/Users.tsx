import { useEffect, useState } from "react";
import { Alert, Button, MenuItem, Stack, TextField } from "@mui/material";
import { api, value, type User } from "../lib/api";
import { Records, Heading } from "../components/Records";
import {
  ConfirmDelete,
  CredentialField,
  FormDialog,
} from "../components/Forms";
export function Users({ onSelfChange }: { onSelfChange: () => Promise<void> }) {
  const [rows, setRows] = useState<User[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [edit, setEdit] = useState<User | "new" | null>(null),
    [remove, setRemove] = useState<User | null>(null);
  async function refresh() {
    setLoading(true);
    try {
      setRows(await api<User[]>("/users"));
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
  const current = edit && edit !== "new" ? edit : null;
  return (
    <>
      <Heading
        title="ผู้ใช้"
        description="รายชื่อส่วนกลาง ใช้มอบหมายได้หลาย Event"
        action={
          <Button variant="contained" onClick={() => setEdit("new")}>
            เพิ่มผู้ใช้
          </Button>
        }
      />
      {error && (
        <Alert
          severity="error"
          action={<Button onClick={() => void refresh()}>ลองใหม่</Button>}
          sx={{ mb: 2 }}
        >
          {error}
        </Alert>
      )}
      <Records onReload={refresh}
        rows={rows}
        loading={loading}
        empty="ยังไม่มีผู้ใช้"
        columns={[
          { field: "nickname", headerName: "ชื่อเล่น", width: 140 },
          {
            field: "fullName",
            headerName: "ชื่อ–นามสกุล",
            minWidth: 190,
            flex: 1,
          },
          { field: "username", headerName: "Username", width: 160 },
          {
            field: "role",
            headerName: "สิทธิ์ระบบ",
            width: 130,
            valueFormatter: (v) => (v === "MANAGER" ? "Manager" : "Head"),
          },
          { field: "phone", headerName: "เบอร์โทร", width: 145 },
          { field: "line", headerName: "Line", width: 140 },
          {
            field: "actions",
            headerName: "จัดการ",
            width: 160,
            sortable: false,
            filterable: false,
            renderCell: ({ row }) => (
              <Stack direction="row">
                <Button onClick={() => setEdit(row)}>แก้ไข</Button>
                <Button color="error" onClick={() => setRemove(row)}>
                  ลบ
                </Button>
              </Stack>
            ),
          },
        ]}
      />
      {edit && (
        <FormDialog
          title={current ? "แก้ไขผู้ใช้" : "เพิ่มผู้ใช้"}
          onClose={() => setEdit(null)}
          onSave={async (d) => {
            await api(
              "/users" + (current ? "/" + current.id : ""),
              current ? "PUT" : "POST",
              {
                nickname: value(d, "nickname"),
                fullName: value(d, "fullName"),
                phone: value(d, "phone"),
                line: value(d, "line"),
                username: value(d, "username"),
                role: value(d, "role"),
                ...(value(d, "password")
                  ? { password: value(d, "password") }
                  : {}),
              },
            );
            await refresh();
            await onSelfChange();
          }}
        >
          <TextField
            name="nickname"
            label="ชื่อเล่น"
            required
            defaultValue={current?.nickname ?? ""}
          />
          <TextField
            name="fullName"
            label="ชื่อ–นามสกุล"
            helperText="ไม่บังคับ"
            defaultValue={current?.fullName ?? ""}
          />
          <TextField
            name="phone"
            label="เบอร์โทร"
            defaultValue={current?.phone ?? ""}
            slotProps={{ htmlInput: { inputMode: "tel" } }}
          />
          <TextField
            name="line"
            label="Line"
            defaultValue={current?.line ?? ""}
          />
          <CredentialField
            name="username"
            label="Username"
            defaultValue={current?.username}
          />
          <CredentialField
            name="password"
            label="Password"
            optional={!!current}
          />
          <TextField
            select
            name="role"
            label="สิทธิ์ในระบบ"
            defaultValue={current?.role ?? "HEAD"}
          >
            <MenuItem value="MANAGER">Manager</MenuItem>
            <MenuItem value="HEAD">Head</MenuItem>
          </TextField>
          <Alert severity="info">
            สิทธิ์ระบบไม่ใช่สิทธิ์ใน Event ต้องมอบหมายตำแหน่งในแต่ละงานอีกครั้ง
          </Alert>
        </FormDialog>
      )}
      {remove && (
        <ConfirmDelete
          title="ลบผู้ใช้?"
          detail={`ลบ ${remove.nickname} (${remove.username}) พร้อมการมอบหมายในทุก Event และออกจากระบบทุกอุปกรณ์`}
          onClose={() => setRemove(null)}
          onConfirm={async () => {
            await api("/users/" + remove.id, "DELETE");
            await refresh();
            await onSelfChange();
          }}
        />
      )}
    </>
  );
}
