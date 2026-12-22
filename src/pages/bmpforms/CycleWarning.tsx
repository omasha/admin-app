// The warning across the BMP Forms screens: no cycle is current (so every BMP form is closed), or
// the current one ends within 30 days and the next isn't set up yet. Cycles: pages/cycles.tsx.

import { Alert } from "@mantine/core";
import { useCycles } from "../../api/bmpforms";

const DAY = 24 * 60 * 60 * 1000;

/** The days from today to a "YYYY-MM-DD" date, counted in whole days. */
export function daysUntil(day: string, today = new Date()): number {
  const [y, m, d] = day.split("-").map(Number);
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((Date.UTC(y, m - 1, d) - start) / DAY);
}

export function CycleWarning() {
  const { data: cycles } = useCycles();
  if (!cycles) return null;
  const current = cycles.find((c) => c.is_current);
  if (!current) {
    return (
      <Alert color="bmpOrange" title="No cycle is current">
        Every BMP form is closed until a cycle covers today. A staff admin sets up cycles on the Cycles screen.
      </Alert>
    );
  }
  const left = daysUntil(current.ends_on);
  const next = cycles.some((c) => c.starts_on > current.ends_on);
  if (left <= 30 && !next) {
    return (
      <Alert color="bmpOrange" title={`The ${current.name} cycle ends in ${left} day${left === 1 ? "" : "s"}`}>
        The next cycle isn't set up yet. Until it is, every BMP form will be closed after {current.ends_on}.
      </Alert>
    );
  }
  return null;
}
