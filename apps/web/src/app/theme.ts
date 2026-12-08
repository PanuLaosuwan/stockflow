import { createTheme } from '@mui/material/styles';
export const theme = createTheme({
  typography: { fontFamily: 'system-ui, sans-serif' },
  components: {
    MuiButton: { styleOverrides: { root: { minHeight: 44, textTransform: 'none' } } },
    MuiTab: { styleOverrides: { root: { textTransform: 'none' } } },
  },
});
