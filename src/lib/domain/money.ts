/** Pure money helpers. Amounts are integer qirsh (1/100 EGP) everywhere. */
export function isValidQirsh(amount: number): boolean {
  return Number.isInteger(amount) && amount >= 0;
}
export function formatEGPForLocale(amountQirsh: number, locale: string): string {
  if (!isValidQirsh(amountQirsh)) return "—";
  return new Intl.NumberFormat(locale, { style: "currency", currency: "EGP" }).format(
    amountQirsh / 100,
  );
}
/** Centralized rounding: the only place qirsh amounts are rounded. */
export function roundQirsh(amount: number): number {
  return Math.round(amount);
}
