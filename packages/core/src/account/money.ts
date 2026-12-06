/**
 * Balances and prices are US dollars, kept in millionths of a dollar ("micros") so that charges by the
 * second add up exactly: a second on a $5.05/hour machine is 1,403 micros.
 */
export const MICROS_PER_USD = 1_000_000;

const MICROS_PER_CENT = MICROS_PER_USD / 100;

/**
 * Like "$1,234.50". Rounded down to the cent, so a balance never shows more than is there, and an amount
 * owed never shows less.
 */
export function formatUsd(micros: number): string {
  const cents = Math.floor(micros / MICROS_PER_CENT);
  const whole = Math.abs(cents);
  const dollars = Math.floor(whole / 100).toLocaleString("en-US");
  return `${cents < 0 ? "-" : ""}$${dollars}.${String(whole % 100).padStart(2, "0")}`;
}
