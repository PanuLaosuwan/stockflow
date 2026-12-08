import { Chip } from "@mui/material";
import {
  amber,
  pink,
  blue,
  lightBlue,
  purple,
  grey,
} from "@mui/material/colors";
const colors: Record<string, { 100: string; 900: string }> = {
  เบียร์: amber,
  เหล้า: pink,
  มิกเซอร์: blue,
  น้ำเปล่า: lightBlue,
  merchandise: purple,
};
export function ProductCategoryChip({ category }: { category: string }) {
  const palette = colors[category.toLowerCase()] ?? grey;
  return (
    <Chip
      size="small"
      label={category}
      sx={{ bgcolor: palette[100], color: palette[900], fontWeight: 600 }}
    />
  );
}
