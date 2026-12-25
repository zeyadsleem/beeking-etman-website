/**
 * Extended concurrency audit (2026-12-25) regression tests: KV pagination,
 * outbox claim/lease/backoff, atomic transition notifications, payment ABA,
 * aggregate CAS, and the jobs lease. Retry-storm = many parallel identical
 * requests must produce exactly one effect.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { existsSync, unlinkSync } from "node:fs";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import * as schema from "#lib/server/db/schema.ts";
import { estimateKvUsage, type KvLikeNamespace } from "./admin/upload";
import { enqueueOutboxRow, flushOutboxRows, OUTBOX_LEASE_MS } from "./outbox";
import { verifyPayment } from "./admin/settlement";
import { releaseExpiredHolds } from "./settlement/expiry";
import { claimJobsLease } from "./jobs";
import { updateProduct, upsertVariant } from "./admin/products";
import { upsertCategory } from "./admin/categories";
import { createAddress, updateAddress } from "./addresses";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const DB_FILE = "concurrency-extended-test.db";
let client: ReturnType<typeof createClient> | null = null;
type Db = LibSQLDatabase<typeof schema>;

async function buildDb(): Promise<Db> {
  client ??= createClient({ url: `file:${DB_FILE}` });
  const db = drizzle(client, { schema });
  for (const table of [
    "store_notification",
    "store_payment_event",
    "store_order_item",
    "store_order",
    "store_product_variant",
    "store_product",
    "store_category",
    "store_address",
    "store_job_lease",
  ]) {
    await db.run(`DROP TABLE IF EXISTS ${table}`);
  }
  await db.run(`CREATE TABLE store_order (
    id TEXT PRIMARY KEY NOT NULL, number TEXT NOT NULL UNIQUE, nonce TEXT UNIQUE,
    email TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
    address TEXT NOT NULL, city TEXT NOT NULL,
    governorate TEXT NOT NULL DEFAULT 'cairo', shipping_cost INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending_confirmation',
    payment_status TEXT NOT NULL DEFAULT 'unpaid',
    stock_version TEXT NOT NULL DEFAULT 'legacy',
    payment_method TEXT NOT NULL DEFAULT 'simulated', payment_reference TEXT,
    payment_claimed_at INTEGER, payment_reviewed_at INTEGER,
    payment_reviewed_by TEXT, hold_expires_at INTEGER, paid_at INTEGER,
    user_id TEXT, created_at INTEGER NOT NULL)`);
  await db.run(`CREATE TABLE store_order_item (
    id TEXT PRIMARY KEY NOT NULL, order_id TEXT NOT NULL, product_id TEXT NOT NULL,
    variant_id TEXT, product_name TEXT NOT NULL, variant_name TEXT NOT NULL DEFAULT '',
    quantity INTEGER NOT NULL, unit_price INTEGER NOT NULL)`);
  await db.run(`CREATE TABLE store_payment_event (
    id TEXT PRIMARY KEY NOT NULL, order_id TEXT NOT NULL, type TEXT NOT NULL,
    actor TEXT NOT NULL DEFAULT 'system', actor_user_id TEXT, method TEXT,
    reference TEXT, note TEXT, created_at INTEGER NOT NULL)`);
  await db.run(`CREATE TABLE store_notification (
    id text PRIMARY KEY NOT NULL, type text NOT NULL,
    channel text NOT NULL DEFAULT 'email', recipient text NOT NULL,
    from_address text NOT NULL DEFAULT '', subject text NOT NULL, body text NOT NULL,
    status text NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending','sending','sent','failed','dead')),
    attempt_count integer NOT NULL DEFAULT 0, next_attempt_at integer,
    last_error text, provider_message_id text, locked_at integer,
    idempotency_key text, created_at integer NOT NULL, sent_at integer)`);
  await db.run(
    `CREATE UNIQUE INDEX store_notification_idem_idx ON store_notification (idempotency_key) WHERE idempotency_key IS NOT NULL`,
  );
  await db.run(`CREATE TABLE store_category (
    id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, name_en TEXT NOT NULL DEFAULT '',
    slug TEXT NOT NULL UNIQUE, department TEXT NOT NULL DEFAULT 'honey', parent_id TEXT,
    version INTEGER NOT NULL DEFAULT 1)`);
  await db.run(`CREATE TABLE store_product (
    id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, name_en TEXT NOT NULL DEFAULT '',
    slug TEXT NOT NULL UNIQUE, description TEXT NOT NULL,
    description_en TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL DEFAULT 0,
    stock INTEGER NOT NULL DEFAULT 0, image TEXT NOT NULL DEFAULT '',
    category_id TEXT NOT NULL, department TEXT NOT NULL DEFAULT 'honey',
    featured INTEGER NOT NULL DEFAULT 0, sku TEXT, published INTEGER NOT NULL DEFAULT 1,
    cost_price INTEGER, weight_grams INTEGER, created_at INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1)`);
  await db.run(`CREATE TABLE store_product_variant (
    id TEXT PRIMARY KEY NOT NULL, product_id TEXT NOT NULL, name TEXT NOT NULL,
    name_en TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL,
    stock INTEGER NOT NULL DEFAULT 0, image TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0)`);
  await db.run(
    `CREATE UNIQUE INDEX store_product_variant_productId_name_unique ON store_product_variant (product_id, name)`,
  );
  await db.run(`CREATE TABLE store_address (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, label TEXT NOT NULL,
    name TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL,
    city TEXT NOT NULL, is_default INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`);
  await db.run(
    `CREATE UNIQUE INDEX store_address_user_default_unique ON store_address (user_id) WHERE is_default = 1`,
  );
  await db.run(`CREATE TABLE store_job_lease (
    name TEXT PRIMARY KEY NOT NULL, locked_until INTEGER NOT NULL DEFAULT 0)`);
  return db;
}

let db: Db;
beforeEach(async () => {
  db = await buildDb();
});
afterAll(() => {
  client?.close();
  if (existsSync(DB_FILE)) unlinkSync(DB_FILE);
});

async function seedOrder(overrides: Partial<typeof schema.order.$inferInsert> = {}) {
  const id = crypto.randomUUID();
  await db.insert(schema.order).values({
    id,
    number: `HNY-${id.slice(0, 6)}`,
    email: "customer@example.com",
    name: "أحمد",
    phone: "01012345678",
    address: "شارع 9",
    city: "القاهرة",
    total: 100_00,
    status: "confirmed",
    paymentStatus: "pending_review",
    paymentMethod: "instapay",
    stockVersion: "atomic",
    createdAt: Date.now(),
    ...overrides,
  });
  return id;
}

const notification = (key: string) => ({
  type: "payment_confirmed",
  recipient: "customer@example.com",
  subject: "s",
  html: "<p>x</p>",
  text: "x",
  idempotencyKey: key,
});

describe("KV usage pagination", () => {
  it("follows the cursor past 1000 keys and terminates", async () => {
    const total = 2500;
    const ns: KvLikeNamespace = {
      put: async () => {},
      get: async () => null,
      list: async (opts) => {
        const start = opts?.cursor ? Number(opts.cursor) : 0;
        const keys = Array.from({ length: Math.min(1000, total - start) }, (_, i) => ({
          name: `products/${start + i}.webp`,
          size: 10,
        }));
        const complete = start + keys.length >= total;
        return {
          keys,
          list_complete: complete,
          cursor: complete ? undefined : String(start + keys.length),
          cache_status: null,
        };
      },
    };
    const usage = await estimateKvUsage(ns);
    expect(usage.imageCount).toBe(total);
    expect(usage.estimatedBytes).toBe(total * 10);
  });
});

describe("outbox delivery", () => {
  it("two concurrent runners send exactly once (retry-storm)", async () => {
    await enqueueOutboxRow(db, notification("k1"));
    let sends = 0;
    const sender = async () => {
      sends += 1;
      await new Promise((r) => setTimeout(r, 20));
      return { providerMessageId: "m1" };
    };
    const results = await Promise.all([
      flushOutboxRows(db, sender),
      flushOutboxRows(db, sender),
      flushOutboxRows(db, sender),
    ]);
    expect(sends).toBe(1);
    expect(results.reduce((sum, r) => sum + r.sent, 0)).toBe(1);
    const [row] = await db.select().from(schema.notification);
    expect(row?.status).toBe("sent");
    expect(row?.providerMessageId).toBe("m1");
  });

  it("replay enqueue with the same idempotency key inserts one row", async () => {
    await Promise.all(Array.from({ length: 10 }, () => enqueueOutboxRow(db, notification("dup"))));
    expect(await db.select().from(schema.notification)).toHaveLength(1);
  });

  it("failure backs off, never marks sent, and goes dead after max attempts", async () => {
    await enqueueOutboxRow(db, notification("fail"));
    const sender = async () => {
      throw new Error("provider down");
    };
    const first = await flushOutboxRows(db, sender, { random: () => 0.5 });
    expect(first.failed).toBe(1);
    let [row] = await db.select().from(schema.notification);
    expect(row?.status).toBe("failed");
    expect(row?.nextAttemptAt).toBeGreaterThan(Date.now());
    // Not due yet: a retry-storm right now claims nothing.
    expect((await flushOutboxRows(db, sender)).claimed).toBe(0);
    // Force due + final attempt.
    await db
      .update(schema.notification)
      .set({ nextAttemptAt: 0, attemptCount: 7 })
      .where(eq(schema.notification.id, row!.id));
    const last = await flushOutboxRows(db, sender);
    expect(last.dead).toBe(1);
    [row] = await db.select().from(schema.notification);
    expect(row?.status).toBe("dead");
  });

  it("reclaims a row whose sender died holding the lease", async () => {
    await enqueueOutboxRow(db, notification("stuck"));
    await db
      .update(schema.notification)
      .set({ status: "sending", lockedAt: Date.now() - OUTBOX_LEASE_MS - 1000 });
    let sends = 0;
    const result = await flushOutboxRows(db, async () => {
      sends += 1;
    });
    expect(sends).toBe(1);
    expect(result.sent).toBe(1);
  });
});

describe("payment verification ABA + atomic notification", () => {
  it("stale admin page cannot verify a newer claim (ABA)", async () => {
    const orderId = await seedOrder({
      paymentClaimedAt: 2000,
      paymentReference: "claim-B",
    });
    const stale = await verifyPayment(db, {
      orderId,
      reference: "claim-A",
      expected: { claimedAt: 1000, reference: "claim-A" },
      notifications: [notification(`paid:${orderId}:1000`)],
    });
    expect(stale.ok).toBe(false);
    const [order] = await db.select().from(schema.order);
    expect(order?.paymentStatus).toBe("pending_review");
    expect(await db.select().from(schema.notification)).toHaveLength(0);
    expect(await db.select().from(schema.paymentEvent)).toHaveLength(0);
  });

  it("retry-storm verify: one paid transition, one event, one notification", async () => {
    const orderId = await seedOrder({
      paymentClaimedAt: 2000,
      paymentReference: "claim-B",
    });
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        verifyPayment(db, {
          orderId,
          reference: "claim-B",
          expected: { claimedAt: 2000, reference: "claim-B" },
          notifications: [notification(`paid:${orderId}:2000`)],
        }),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await db.select().from(schema.paymentEvent)).toHaveLength(1);
    expect(await db.select().from(schema.notification)).toHaveLength(1);
  });
});

describe("hold expiry atomic notification", () => {
  it("cancel + event + notification commit together; replay adds nothing", async () => {
    const now = Date.now();
    const orderId = await seedOrder({
      status: "pending_confirmation",
      paymentStatus: "unpaid",
      holdExpiresAt: now - 60 * 60_000,
    });
    const build = (order: { id: string }) => [notification(`expiry:${order.id}`)];
    const first = await releaseExpiredHolds(db, now, undefined, build);
    const second = await releaseExpiredHolds(db, now, undefined, build);
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(0);
    expect(await db.select().from(schema.paymentEvent)).toHaveLength(1);
    expect(await db.select().from(schema.notification)).toHaveLength(1);
    const [order] = await db.select().from(schema.order);
    expect(order?.status).toBe("cancelled");
  });
});

describe("aggregate CAS", () => {
  it("product/category stale version conflicts; fresh version bumps", async () => {
    const category = await upsertCategory(db, { name: "عسل", nameEn: "Honey", slug: "honey" });
    if (!category.ok) throw new Error("category create failed");
    const staleCategory = await upsertCategory(db, {
      id: category.id,
      name: "جديد",
      nameEn: "New",
      slug: "honey",
      expectedVersion: 99,
    });
    expect(staleCategory).toEqual({ ok: false, reason: "stale_conflict" });

    const productId = crypto.randomUUID();
    await db.insert(schema.product).values({
      id: productId,
      name: "سدر",
      slug: "sidr",
      description: "d",
      categoryId: category.id,
    });
    const input = {
      name: "سدر جديد",
      nameEn: "",
      description: "d2",
      descriptionEn: "",
      categoryId: category.id,
      featured: false,
      department: "honey",
    };
    expect(await updateProduct(db, productId, input, "sidr", 99)).toEqual({
      ok: false,
      reason: "stale_conflict",
    });
    expect((await updateProduct(db, productId, input, "sidr", 1)).ok).toBe(true);
    // Replay of the same form now conflicts instead of overwriting.
    expect(await updateProduct(db, productId, input, "sidr", 1)).toEqual({
      ok: false,
      reason: "stale_conflict",
    });
  });

  it("variant update without expectedStock is refused; stale stock conflicts", async () => {
    const category = await upsertCategory(db, { name: "عسل", nameEn: "", slug: "honey" });
    if (!category.ok) throw new Error("category create failed");
    const productId = crypto.randomUUID();
    await db.insert(schema.product).values({
      id: productId,
      name: "سدر",
      slug: "sidr",
      description: "d",
      categoryId: category.id,
    });
    const created = await upsertVariant(db, productId, {
      name: "كيلو",
      nameEn: "",
      price: 100_00,
      stock: 5,
      image: "",
      sortOrder: 0,
    });
    if (!created.ok) throw new Error("variant create failed");
    const base = {
      id: created.id,
      name: "كيلو",
      nameEn: "",
      price: 100_00,
      stock: 9,
      image: "",
      sortOrder: 0,
    };
    expect(await upsertVariant(db, productId, base)).toEqual({
      ok: false,
      reason: "stock_conflict",
    });
    expect(await upsertVariant(db, productId, { ...base, expectedStock: 3 })).toEqual({
      ok: false,
      reason: "stock_conflict",
    });
    expect((await upsertVariant(db, productId, { ...base, expectedStock: 5 })).ok).toBe(true);
  });

  it("address stale updatedAt conflicts", async () => {
    const input = {
      label: "البيت",
      name: "أحمد محمد",
      phone: "01012345678",
      address: "شارع 9 المعادي",
      city: "القاهرة",
    };
    const created = await createAddress(db, "user-1", input);
    if (!created.ok) throw new Error("address create failed");
    const stale = await updateAddress(
      db,
      "user-1",
      created.value.id,
      { ...input, city: "الجيزة" },
      created.value.updatedAt - 1,
    );
    expect(stale).toEqual({ ok: false, error: "stale_conflict" });
    const fresh = await updateAddress(
      db,
      "user-1",
      created.value.id,
      { ...input, city: "الجيزة" },
      created.value.updatedAt,
    );
    expect(fresh.ok).toBe(true);
  });
});

describe("jobs lease", () => {
  it("exactly one of many concurrent claimants wins per window", async () => {
    const now = Date.now();
    const results = await Promise.all(Array.from({ length: 20 }, () => claimJobsLease(db, now)));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await claimJobsLease(db, now + 1000)).toBe(false);
    expect(await claimJobsLease(db, now + 5 * 60_000)).toBe(true);
  });
});
