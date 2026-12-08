import { useEffect, useState, lazy, Suspense, type FormEvent } from "react";
import {
  Alert,
  Button,
  Container,
  LinearProgress,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { AppShell, type AppPage } from "./AppShell";
import { api, type User } from "../lib/api";
const Users = lazy(() =>
  import("../features/Users").then((m) => ({ default: m.Users })),
);
const Events = lazy(() =>
  import("../features/Events").then((m) => ({ default: m.Events })),
);
const Products = lazy(() =>
  import("../features/Products").then((m) => ({ default: m.Products })),
);
export function App() {
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true),
    [page, setPage] = useState<AppPage>("events"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function me() {
    try {
      setUser(await api<User>("/auth/me"));
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void me();
    const expired = () => {
      setUser(null);
      setPage("events");
    };
    window.addEventListener("session-expired", expired);
    return () => window.removeEventListener("session-expired", expired);
  }, []);
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      setUser(
        await api<User>("/auth/login", "POST", {
          username: d.get("username"),
          password: d.get("password"),
        }),
      );
      setPage("events");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <LinearProgress aria-label="กำลังโหลด" />;
  if (!user)
    return (
      <Container maxWidth="xs" sx={{ py: { xs: 5, sm: 10 } }}>
        <Paper variant="outlined" sx={{ p: 3 }}>
          <Typography
            component="h1"
            variant="h5"
            sx={{ fontWeight: 600, mb: 1 }}
          >
            StockFlow
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 3 }}>
            เข้าสู่ระบบเพื่อจัดการทีมและ Event
          </Typography>
          <form onSubmit={login}>
            <Stack spacing={2}>
              {error && <Alert severity="error">{error}</Alert>}
              <TextField
                name="username"
                label="Username"
                autoComplete="username"
                required
                disabled={busy}
                slotProps={{ htmlInput: { minLength: 4 } }}
              />
              <TextField
                name="password"
                label="Password"
                type="password"
                autoComplete="current-password"
                required
                disabled={busy}
                slotProps={{ htmlInput: { minLength: 4 } }}
              />
              <Button variant="contained" type="submit" disabled={busy}>
                {busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
              </Button>
            </Stack>
          </form>
        </Paper>
      </Container>
    );
  return (
    <AppShell
      user={user}
      page={user.role === "HEAD" ? "events" : page}
      onPageChange={setPage}
      busy={busy}
      onLogout={async () => {
        setBusy(true);
        try {
          await api("/auth/logout", "POST");
          setUser(null);
          setPage("events");
          setError("");
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {error && (
        <Alert severity="error" onClose={() => setError("")} sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      <Suspense fallback={<LinearProgress aria-label="กำลังโหลดหน้า" />}>
        {page === "products" && user.role === "MANAGER" ? (
          <Products />
        ) : page === "users" && user.role === "MANAGER" ? (
          <Users onSelfChange={me} />
        ) : (
          <Events user={user} />
        )}
      </Suspense>
    </AppShell>
  );
}
