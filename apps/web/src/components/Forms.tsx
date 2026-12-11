import { useId, useState, type ReactNode, type FormEvent } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Stack,
  TextField,
  useMediaQuery,
  useTheme,
} from "@mui/material";
export function FormDialog({
  title,
  children,
  onClose,
  onSave,
  submit = "บันทึก",
  maxWidth = "sm",
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  onSave: (d: FormData) => Promise<void>;
  submit?: string;
  maxWidth?: "sm" | "md" | "lg";
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const id = useId();
  const mobile = useMediaQuery(useTheme().breakpoints.down("sm"));
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      await onSave(data);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      fullWidth
      maxWidth={maxWidth}
      fullScreen={mobile}
      aria-labelledby={id}
    >
      <form onSubmit={save}
        onInvalidCapture={(event) => {
          const field = event.target as HTMLInputElement;
          setError(field.validationMessage || "กรุณาตรวจสอบช่องที่กรอกไม่ครบหรือจำนวนไม่ถูกต้อง");
        }}
        style={{display:'flex',flexDirection:'column',flex:'1 1 auto',minHeight:0,overflow:'hidden'}}>

        <DialogTitle id={id}>{title}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <fieldset
              disabled={busy}
              style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
            >
              <Stack spacing={2}>{children}</Stack>
            </fieldset>
          </Stack>
        </DialogContent>
        {error && <Box sx={{px:3,pt:1,flexShrink:0,maxHeight:'25vh',overflow:'auto'}}>
          <Alert severity="error" role="alert">{error}</Alert>
        </Box>}
        <DialogActions sx={{ p: 2, flexShrink:0 }}>
          <Button onClick={onClose} disabled={busy}>
            ยกเลิก
          </Button>
          <Button type="submit" variant="contained" disabled={busy}>
            {busy ? "กำลังบันทึก…" : submit}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
export function ConfirmDelete({
  title,
  detail,
  onClose,
  onConfirm,
}: {
  title: string;
  detail: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const id = useId();
  return (
    <Dialog
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      fullWidth
      maxWidth="xs"
      aria-labelledby={id}
    >
      <DialogTitle id={id}>{title}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <div>{detail}</div>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button autoFocus disabled={busy} onClick={onClose}>
          ยกเลิก
        </Button>
        <Button
          color="error"
          variant="contained"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onConfirm();
              onClose();
            } catch (e) {
              setError(e instanceof Error ? e.message : "ลบไม่สำเร็จ");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "กำลังลบ…" : "ยืนยันลบ"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
export function CredentialField({
  name,
  label,
  optional = false,
  defaultValue = "",
}: {
  name: string;
  label: string;
  optional?: boolean;
  defaultValue?: string;
}) {
  return (
    <TextField
      fullWidth
      name={name}
      label={label}
      type={name === "password" ? "password" : "text"}
      defaultValue={defaultValue}
      required={!optional}
      autoComplete={name === "password" ? "new-password" : "off"}
      helperText={
        optional
          ? "เว้นว่างเพื่อใช้รหัสผ่านเดิม · หากเปลี่ยนต้องอย่างน้อย 4 ตัวอักษร"
          : "อย่างน้อย 4 ตัวอักษร"
      }
      slotProps={{ htmlInput: { minLength: 4 } }}
    />
  );
}
