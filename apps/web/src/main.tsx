import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { thTH } from "@mui/x-date-pickers/locales";
import "dayjs/locale/th";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import { App } from "./app/App";
import { theme } from "./app/theme";

const root = document.getElementById("root");
if (!root) throw new Error("Missing application root");
createRoot(root).render(
  <StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="th" localeText={thTH.components.MuiLocalizationProvider.defaultProps.localeText}><App /></LocalizationProvider>
    </ThemeProvider>
  </StrictMode>,
);
