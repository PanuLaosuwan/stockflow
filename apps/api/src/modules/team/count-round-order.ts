// The selected business date is independent of the clock-hour display order.
const firstHour = 8;

export function countRoundOrder(round: string) {
  if (round === 'OPEN') return -1;
  if (round === 'CLOSE') return 24;
  return (Number(round.slice(1, 3)) - firstHour + 24) % 24;
}
