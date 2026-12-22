import { formatEGPForLocale } from "./domain/money";
import { getLocale, type Lang } from "./i18n/messages";
export function formatEGP(amountQirsh: number, lang: Lang = "ar"): string {
  return formatEGPForLocale(amountQirsh, getLocale(lang));
}
