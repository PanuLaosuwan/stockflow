export function formatProductQuantity(
  quantity: number,
  p: { unitsPerPrimary: number; primaryUnit: string; secondaryUnit: string },
) {
  if (!p.secondaryUnit) return `${quantity.toLocaleString("en-US")} ${p.primaryUnit}`;
  const packs = Math.floor(quantity / p.unitsPerPrimary),
    loose = quantity % p.unitsPerPrimary;
  return (
    [
      packs ? `${packs.toLocaleString("en-US")} ${p.primaryUnit}` : "",
      loose ? `${loose.toLocaleString("en-US")} ${p.secondaryUnit}` : "",
    ]
      .filter(Boolean)
      .join(" ") || `0 ${p.primaryUnit}`
  );
}

/** Physical remainder: dry primary / wet primary / wet loose units. */
export function formatCountRemainder(
  count: { dryUnits: number; wetUnits: number; wetMl: number },
  product: { unitsPerPrimary: number; primaryUnit: string; secondaryUnit: string },
) {
  const parts = [
    count.dryUnits / product.unitsPerPrimary,
    Math.floor(count.wetUnits / product.unitsPerPrimary),
    count.wetUnits % product.unitsPerPrimary,
  ];
  const units = [product.primaryUnit, product.primaryUnit, product.secondaryUnit];
  const value = parts.slice(0, product.secondaryUnit ? 3 : 2).map((amount, index) => amount ? `${amount.toLocaleString("en-US")} ${units[index]}` : "-").join("/");
  return count.wetMl ? `${value} + ${count.wetMl.toLocaleString("en-US")} ml` : value;
}

/** Combined primary units / remaining secondary units, preserving the sign. */
export function formatAllocationQuantity(
  quantity: number,
  product: { unitsPerPrimary: number; primaryUnit: string; secondaryUnit: string },
) {
  if (!product.secondaryUnit) return `${quantity.toLocaleString("en-US", {maximumFractionDigits:10})} ${product.primaryUnit}`;
  const absolute = Math.abs(quantity);
  const primary = Math.floor(absolute / product.unitsPerPrimary);
  const secondary = absolute % product.unitsPerPrimary;
  const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 10 });
  const loose = secondary ? `${number.format(secondary)} ${product.secondaryUnit}` : "-";
  return `${quantity < 0 ? "-" : ""}${number.format(primary)} ${product.primaryUnit}/${loose}`;
}
