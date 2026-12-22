/** Pure catalog rules: gram weights are separate sellable variants. */
export const GRAM_WEIGHTS = [250, 500, 1000] as const;
export type GramWeight = (typeof GRAM_WEIGHTS)[number];
export interface BulkWeightOption {
  grams: GramWeight;
  name: string;
  nameEn: string;
}
export const BULK_WEIGHT_OPTIONS: readonly BulkWeightOption[] = [
  { grams: 250, name: "ربع كيلو", nameEn: "250g" },
  { grams: 500, name: "نص كيلو", nameEn: "500g" },
  { grams: 1000, name: "كيلو", nameEn: "1kg" },
];
export function bulkVariantPrice(unitPrice: number, baseGrams: number, grams: number): number {
  return Math.round((unitPrice * grams) / baseGrams);
}
/** Literal VIP prices (qirsh) that must never drift in catalog data. */
export const VIP_PRICE_GUARDS = [
  { slug: "honey-clover-1kg", price: 180_00 },
  { slug: "honey-clover-500g", price: 90_00 },
  { slug: "honey-citrus-1kg", price: 200_00 },
  { slug: "honey-citrus-500g", price: 100_00 },
] as const;
