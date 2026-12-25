import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { z } from "zod";
import { t, type Lang } from "#lib/i18n/messages.ts";
import { formatZodErrors } from "#lib/server/checkout-schema.ts";
import { nameSchema } from "#lib/server/name-schema.ts";
import * as schema from "#lib/server/db/schema.ts";

export { formatZodErrors };

export const MAX_ADDRESSES = 10;

export interface AddressInput {
  label: string;
  name: string;
  phone: string;
  address: string;
  city: string;
}

export type SavedAddress = typeof schema.address.$inferSelect;

export type AddressError = "invalid_input" | "limit_reached" | "not_found" | "stale_conflict";

type Db = LibSQLDatabase<typeof schema>;

type Result<T> = { ok: true; value: T } | { ok: false; error: AddressError };

export function addressSchema(lang: Lang = "ar"): z.ZodType<AddressInput> {
  return z.object({
    label: z.string().trim().min(2, t(lang, "schema.label")).max(40, t(lang, "schema.label")),
    name: nameSchema(lang),
    phone: z
      .string()
      .trim()
      .regex(/^(\+?20|0)?1[0-9]{9}$/, t(lang, "schema.phone"))
      .max(20),
    city: z.string().trim().min(2, t(lang, "schema.city")).max(60, t(lang, "schema.city")),
    address: z
      .string()
      .trim()
      .min(5, t(lang, "schema.address"))
      .max(200, t(lang, "schema.address")),
  });
}

export async function listAddresses(db: Db, userId: string): Promise<SavedAddress[]> {
  return db
    .select()
    .from(schema.address)
    .where(eq(schema.address.userId, userId))
    .orderBy(asc(schema.address.createdAt));
}

export type AddressSummary = Pick<
  SavedAddress,
  "id" | "label" | "name" | "phone" | "address" | "city" | "isDefault"
>;

// Column projection for contexts that only display saved addresses (e.g. the
// checkout picker) so timestamps and ownership columns are never serialized
// into page data.
export async function listAddressSummaries(db: Db, userId: string): Promise<AddressSummary[]> {
  return db
    .select({
      id: schema.address.id,
      label: schema.address.label,
      name: schema.address.name,
      phone: schema.address.phone,
      address: schema.address.address,
      city: schema.address.city,
      isDefault: schema.address.isDefault,
    })
    .from(schema.address)
    .where(eq(schema.address.userId, userId))
    .orderBy(asc(schema.address.createdAt));
}

export async function getDefaultAddress(db: Db, userId: string): Promise<SavedAddress | null> {
  const rows = await db
    .select()
    .from(schema.address)
    .where(and(eq(schema.address.userId, userId), eq(schema.address.isDefault, 1)))
    .limit(1);
  return rows[0] ?? null;
}

export async function createAddress(
  db: Db,
  userId: string,
  input: AddressInput,
): Promise<Result<SavedAddress>> {
  const parsed = addressSchema().safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid_input" };

  // Cap and first-address-default are decided inside the INSERT statement,
  // so two concurrent creates cannot both pass a stale count check or both
  // become default. The partial unique index is the second line of defense.
  const now = Date.now();
  const inserted = await db
    .insert(schema.address)
    .select(sql`
      SELECT ${crypto.randomUUID()}, ${userId}, ${parsed.data.label}, ${parsed.data.name},
             ${parsed.data.phone}, ${parsed.data.address}, ${parsed.data.city},
             CASE WHEN (SELECT count(*) FROM ${schema.address} WHERE user_id = ${userId}) = 0
                  THEN 1 ELSE 0 END,
             ${now}, ${now}
      WHERE (SELECT count(*) FROM ${schema.address} WHERE user_id = ${userId}) < ${MAX_ADDRESSES}
    `)
    .returning();
  if (!inserted[0]) return { ok: false, error: "limit_reached" };
  return { ok: true, value: inserted[0] };
}

export async function updateAddress(
  db: Db,
  userId: string,
  id: string,
  input: AddressInput,
  expectedUpdatedAt?: number,
): Promise<Result<SavedAddress>> {
  const parsed = addressSchema().safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid_input" };

  // CAS on updatedAt (the row's version token): a stale tab 409s instead of
  // overwriting a newer edit. The new stamp always advances past the
  // expected one so same-millisecond edits still change the token.
  const updated = await db
    .update(schema.address)
    .set({
      ...parsed.data,
      updatedAt:
        expectedUpdatedAt === undefined ? Date.now() : Math.max(Date.now(), expectedUpdatedAt + 1),
    })
    .where(
      and(
        eq(schema.address.id, id),
        eq(schema.address.userId, userId),
        expectedUpdatedAt === undefined
          ? undefined
          : eq(schema.address.updatedAt, expectedUpdatedAt),
      ),
    )
    .returning();
  if (updated.length === 0) {
    if (expectedUpdatedAt !== undefined) {
      const existing = await db
        .select({ id: schema.address.id })
        .from(schema.address)
        .where(and(eq(schema.address.id, id), eq(schema.address.userId, userId)))
        .limit(1);
      if (existing.length > 0) return { ok: false, error: "stale_conflict" };
    }
    return { ok: false, error: "not_found" };
  }
  return { ok: true, value: updated[0]! };
}

// D1 does not support interactive transactions; drizzle's batch runs both
// writes as one implicit transaction so the old default is cleared and the
// new one set together.
export async function setDefaultAddress(
  db: Db,
  userId: string,
  id: string,
): Promise<{ ok: true } | { ok: false; error: AddressError }> {
  const target = await db
    .select({ id: schema.address.id })
    .from(schema.address)
    .where(and(eq(schema.address.id, id), eq(schema.address.userId, userId)))
    .limit(1);
  if (target.length === 0) return { ok: false, error: "not_found" };

  const now = Date.now();
  // Clear every other default (not just the one read earlier) and promote
  // the target in one batch. Concurrent set-default calls serialize into
  // exactly one default; the partial unique index enforces it in the DB.
  const [, promoted] = await db.batch([
    db
      .update(schema.address)
      .set({ isDefault: 0, updatedAt: now })
      .where(
        and(
          eq(schema.address.userId, userId),
          ne(schema.address.id, id),
          sql`EXISTS (SELECT 1 FROM ${schema.address} AS target_address WHERE target_address.id = ${id} AND target_address.user_id = ${userId})`,
        ),
      ),
    db
      .update(schema.address)
      .set({ isDefault: 1, updatedAt: now })
      .where(and(eq(schema.address.id, id), eq(schema.address.userId, userId)))
      .returning({ id: schema.address.id }),
  ]);
  if (!promoted[0]) return { ok: false, error: "not_found" };
  return { ok: true };
}

export async function deleteAddress(
  db: Db,
  userId: string,
  id: string,
): Promise<{ ok: true } | { ok: false; error: AddressError }> {
  const rows = await db
    .select({ isDefault: schema.address.isDefault })
    .from(schema.address)
    .where(and(eq(schema.address.id, id), eq(schema.address.userId, userId)))
    .limit(1);
  if (rows.length === 0) return { ok: false, error: "not_found" };

  // Pick the promotion candidate BEFORE deleting and commit both writes as
  // one batch: a DELETE that autocommits separately from the promotion could
  // otherwise leave the user with zero defaults persistently (same invariant
  // setDefaultAddress enforces via db.batch).
  const promotion =
    rows[0]!.isDefault === 1
      ? await db
          .select({ id: schema.address.id })
          .from(schema.address)
          .where(and(eq(schema.address.userId, userId), ne(schema.address.id, id)))
          .orderBy(desc(schema.address.createdAt))
          .limit(1)
      : [];

  const remove = db
    .delete(schema.address)
    .where(and(eq(schema.address.id, id), eq(schema.address.userId, userId)));
  await db.batch(
    promotion[0]
      ? [
          remove,
          db
            .update(schema.address)
            .set({ isDefault: 1, updatedAt: Date.now() })
            .where(
              and(
                eq(schema.address.id, promotion[0].id),
                // Do not override a default chosen concurrently after the
                // promotion candidate was read.
                sql`NOT EXISTS (SELECT 1 FROM ${schema.address} AS current_default WHERE current_default.user_id = ${userId} AND current_default.is_default = 1)`,
              ),
            ),
        ]
      : [remove],
  );
  return { ok: true };
}
