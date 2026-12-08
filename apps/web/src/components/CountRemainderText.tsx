import { Box } from '@mui/material';

export function CountRemainderText({ value }: { value: string }) {
  const separator = value.indexOf('/');
  if (separator < 0) return <>{value}</>;
  return <Box component="span" sx={{ fontWeight: 400 }}>
    <Box component="strong" sx={{ fontWeight: 700 }}>{value.slice(0, separator)}</Box>
    {value.slice(separator)}
  </Box>;
}
