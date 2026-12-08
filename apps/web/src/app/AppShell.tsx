import { useState, type ReactNode } from "react";
import {
  Avatar,
  Box,
  Button,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  SvgIcon,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import type { User } from "../lib/api";

export type AppPage = "events" | "users" | "products";
const paths = {
  products: "M3 7l9-4 9 4-9 4-9-4m0 0v10l9 4 9-4V7M12 11v10",
  logout: "M9 3H4v18h5m6-14 5 5-5 5M8 12h12",
  menu: "M3 6h18M3 12h18M3 18h18",
  collapse: "m14 6-6 6 6 6",
  events: "M5 5h14v16H5zM8 3v4m8-4v4M5 10h14",
  users:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
};
function NavIcon({ name }: { name: keyof typeof paths }) {
  return (
    <SvgIcon>
      <path
        d={paths[name]}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </SvgIcon>
  );
}
interface Props {
  user: User;
  page: AppPage;
  onPageChange: (page: AppPage) => void;
  onLogout: () => void;
  busy: boolean;
  children: ReactNode;
}
export function AppShell({
  user,
  page,
  onPageChange,
  onLogout,
  busy,
  children,
}: Props) {
  const desktop = useMediaQuery(useTheme().breakpoints.up("md"));
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const compact = desktop && collapsed;
  const width = compact ? 72 : 224;
  const navItems: { page: AppPage; label: string }[] = [
    { page: "events", label: "Event" },
    ...(user.role === "MANAGER"
      ? [
          { page: "users" as const, label: "ผู้ใช้" },
          { page: "products" as const, label: "สินค้ากลาง" },
        ]
      : []),
  ];
  return (
    <Box sx={{ display: "flex", minHeight: "100dvh" }}>
      <Drawer
        variant={desktop ? "permanent" : "temporary"}
        open={desktop || mobileOpen}
        onClose={() => setMobileOpen(false)}
        sx={{
          width: desktop ? width : 0,
          flexShrink: 0,
          "& .MuiDrawer-paper": { width, boxSizing: "border-box" },
        }}
      >
        <Toolbar
          sx={{
            px: "16px !important",
            justifyContent: compact ? "center" : "space-between",
            gap: 1,
          }}
        >
          {!compact && (
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              StockFlow
            </Typography>
          )}
          <Tooltip
            title={desktop ? (compact ? "ขยายเมนู" : "ย่อเมนู") : "ปิดเมนู"}
          >
            <IconButton
              aria-label={
                desktop ? (compact ? "ขยายเมนู" : "ย่อเมนู") : "ปิดเมนู"
              }
              onClick={() =>
                desktop ? setCollapsed(!collapsed) : setMobileOpen(false)
              }
              sx={{ width: 44, height: 44 }}
            >
              <NavIcon name={compact ? "menu" : "collapse"} />
            </IconButton>
          </Tooltip>
        </Toolbar>
        <Divider />
        <Box component="nav" aria-label="เมนูหลัก" sx={{ p: 1, flex: 1 }}>
          <List disablePadding>
            {navItems.map((item) => (
              <Tooltip
                key={item.page}
                title={compact ? item.label : ""}
                placement="right"
              >
                <ListItemButton
                  selected={page === item.page}
                  aria-current={page === item.page ? "page" : undefined}
                  aria-label={item.label}
                  onClick={() => {
                    onPageChange(item.page);
                    setMobileOpen(false);
                  }}
                  sx={{
                    minHeight: 48,
                    borderRadius: 1,
                    mb: 0.5,
                    px: 2,
                    "&.Mui-selected": { color: "primary.main" },
                  }}
                >
                  <ListItemIcon
                    sx={{ minWidth: compact ? 0 : 36, color: "inherit" }}
                  >
                    <NavIcon name={item.page} />
                  </ListItemIcon>
                  {!compact && <ListItemText primary={item.label} />}
                </ListItemButton>
              </Tooltip>
            ))}
          </List>
        </Box>
        <Divider />
        <Stack
          component="footer"
          spacing={1}
          sx={{
            p: compact ? 1 : 2,
            flexShrink: 0,
            pb: "max(16px, env(safe-area-inset-bottom))",
          }}
        >
          {compact ? (
            <Tooltip
              title={`${user.nickname} · ${user.role === "MANAGER" ? "Manager" : "Head"}`}
              placement="right"
            >
              <Avatar
                aria-label={`${user.nickname} · ${user.role === "MANAGER" ? "Manager" : "Head"}`}
                sx={{
                  width: 40,
                  height: 40,
                  alignSelf: "center",
                  bgcolor: "action.selected",
                  color: "text.primary",
                }}
              >
                {Array.from(user.nickname)[0]}
              </Avatar>
            </Tooltip>
          ) : (
            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="body2"
                noWrap
                title={user.nickname}
                sx={{ fontWeight: 600 }}
              >
                {user.nickname}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {user.role === "MANAGER" ? "Manager" : "Head"}
              </Typography>
            </Box>
          )}
          {compact ? (
            <Tooltip title="ออกจากระบบ" placement="right">
              <span>
                <IconButton
                  aria-label="ออกจากระบบ"
                  onClick={onLogout}
                  disabled={busy}
                  sx={{ width: "100%", height: 44 }}
                >
                  <NavIcon name="logout" />
                </IconButton>
              </span>
            </Tooltip>
          ) : (
            <Button
              onClick={onLogout}
              disabled={busy}
              startIcon={<NavIcon name="logout" />}
              sx={{ justifyContent: "flex-start" }}
            >
              ออกจากระบบ
            </Button>
          )}
        </Stack>
      </Drawer>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Box
          component="header"
          sx={{
            borderBottom: 1,
            borderColor: "divider",
            bgcolor: "background.paper",
          }}
        >
          <Toolbar sx={{ gap: 1, px: { xs: 2, md: 3 } }}>
            {!desktop && (
              <IconButton
                aria-label="เปิดเมนู"
                aria-expanded={mobileOpen}
                onClick={() => setMobileOpen(true)}
                sx={{ width: 44, height: 44 }}
              >
                <NavIcon name="menu" />
              </IconButton>
            )}
            <Typography sx={{ fontWeight: 600, flex: 1 }}>
              {page === "products"
                ? "สินค้ากลาง"
                : page === "users"
                  ? "ผู้ใช้"
                  : "Event"}
            </Typography>
          </Toolbar>
        </Box>
        <Box component="main" sx={{ p: { xs: 2, md: 3 }, pb: 5, minWidth: 0 }}>
          {children}
        </Box>
      </Box>
    </Box>
  );
}
