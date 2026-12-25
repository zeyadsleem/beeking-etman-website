import { afterAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { existsSync, unlinkSync } from "node:fs";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import * as schema from "#lib/server/db/schema.ts";
import { applyOrderTransition, applyPaymentTransition } from "./settlement/lifecycle";
import { upsertVariant } from "./admin/products";
import { updateUserRole } from "./admin/roles";
import { createAddress, listAddresses, setDefaultAddress } from "./addresses";
import { cartVersionDecision, readCartStateFromString, signCartCookie } from "./cart-cookie";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const DB_FILE = "race-conditions-test.db";
let client: ReturnType<typeof createClient> | null = null;

async function buildDb() {
  client ??= createClient({ url: `file:${DB_FILE}` });
  const db = drizzle(client, { schema });
  for (const table of [
    "store_payment_event",
    "store_address",
    "store_admin_audit",
    "store_product_variant",
    "store_product",
    "store_category",
    "store_order",
    "user",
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
  await db.run(`CREATE TABLE store_payment_event (
    id TEXT PRIMARY KEY NOT NULL, order_id TEXT NOT NULL, type TEXT NOT NULL,
    actor TEXT NOT NULL DEFAULT 'system', actor_user_id TEXT, method TEXT,
    reference TEXT, note TEXT, created_at INTEGER NOT NULL)`);
  await db.run(`CREATE TABLE store_category (
    version INTEGER NOT NULL DEFAULT 1,
    id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, name_en TEXT NOT NULL DEFAULT '',
    slug TEXT NOT NULL UNIQUE, department TEXT NOT NULL DEFAULT 'honey', parent_id TEXT)`);
  await db.run(`CREATE TABLE store_product (
    version INTEGER NOT NULL DEFAULT 1,
    id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, name_en TEXT NOT NULL DEFAULT '',
    slug TEXT NOT NULL UNIQUE, description TEXT NOT NULL,
    description_en TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL,
    stock INTEGER NOT NULL DEFAULT 0, image TEXT NOT NULL,
    category_id TEXT NOT NULL, department TEXT NOT NULL DEFAULT 'honey',
    featured INTEGER NOT NULL DEFAULT 0, sku TEXT, published INTEGER NOT NULL DEFAULT 1,
    cost_price INTEGER, weight_grams INTEGER, created_at INTEGER NOT NULL)`);
  await db.run(`CREATE TABLE store_product_variant (
    id TEXT PRIMARY KEY NOT NULL, product_id TEXT NOT NULL, name TEXT NOT NULL,
    name_en TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL,
    stock INTEGER NOT NULL DEFAULT 0, image TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0)`);
  await db.run(
    `CREATE UNIQUE INDEX store_product_variant_productId_name_unique ON store_product_variant (product_id, name)`,
  );
  await db.run(`CREATE TABLE user (
    id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
    email_verified INTEGER DEFAULT false NOT NULL, image TEXT,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
    role TEXT, banned INTEGER DEFAULT false, ban_reason TEXT, ban_expires INTEGER)`);
  await db.run(`CREATE TABLE store_admin_audit (
    id TEXT PRIMARY KEY NOT NULL, admin_user_id TEXT, action TEXT NOT NULL,
    target_type TEXT NOT NULL, target_id TEXT NOT NULL, details TEXT,
    created_at INTEGER NOT NULL)`);
  await db.run(`CREATE TABLE store_address (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL,
    label TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
    address TEXT NOT NULL, city TEXT NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`);
  await db.run(
    `CREATE UNIQUE INDEX store_address_user_default_unique ON store_address (user_id) WHERE is_default = 1`,
  );
  await db.run(`CREATE TRIGGER trg_address_limit
    BEFORE INSERT ON store_address
    WHEN (SELECT count(*) FROM store_address WHERE user_id = NEW.user_id) >= 10
    BEGIN SELECT RAISE(ABORT, 'ADDRESS_LIMIT_REACHED'); END`);
  return db;
}

type Db = Awaited<ReturnType<typeof buildDb>>;

afterAll(() => {
  client?.close();
  if (existsSync(DB_FILE)) unlinkSync(DB_FILE);
});

async function seedOrder(
  db: Db,
  opts: { status?: string; paymentStatus?: string } = {},
): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.order).values({
    id,
    number: `HNY-${id.slice(0, 6)}`,
    email: "a@example.com",
    name: "أحمد",
    phone: "01012345678",
    address: "شارع 9",
    city: "القاهرة",
    total: 100_00,
    status: opts.status ?? "pending_confirmation",
    paymentStatus: opts.paymentStatus ?? "pending_review",
    createdAt: Date.now(),
  });
  return id;
}

describe("race conditions: order vs payment", () => {
  let db: Db;
  beforeEach(async () => {
    db = await buildDb();
  });

  it("cancel vs verify: exactly one wins and cancelled+paid never occurs", async () => {
    const id = await seedOrder(db);
    const [cancel, verify] = await Promise.all([
      applyOrderTransition(db, {
        orderId: id,
        from: ["pending_confirmation"],
        to: "cancelled",
      }),
      applyPaymentTransition(db, {
        orderId: id,
        from: ["pending_review"],
        to: "paid",
        reference: "TRX-RACE",
      }),
    ]);
    expect([cancel.ok, verify.ok].filter(Boolean)).toHaveLength(1);
    const row = await db.select().from(schema.order).where(eq(schema.order.id, id)).get();
    expect(row?.status === "cancelled" && row?.paymentStatus === "paid").toBe(false);
  });

  it("rejects claim/verify on a cancelled order but still allows refund cleanup", async () => {
    const cancelled = await seedOrder(db, { status: "cancelled", paymentStatus: "unpaid" });
    expect(
      await applyPaymentTransition(db, {
        orderId: cancelled,
        from: ["unpaid"],
        to: "pending_review",
      }),
    ).toEqual({ ok: false, reason: "invalid_transition" });

    const legacy = await seedOrder(db, { status: "cancelled", paymentStatus: "paid" });
    expect(
      await applyPaymentTransition(db, { orderId: legacy, from: ["paid"], to: "refunded" }),
    ).toEqual({ ok: true });
  });
});

describe("race conditions: variant stock CAS", () => {
  let db: Db;
  beforeEach(async () => {
    db = await buildDb();
  });

  it("a stale admin form cannot resurrect stock reserved by checkout", async () => {
    const categoryId = crypto.randomUUID();
    const productId = crypto.randomUUID();
    const variantId = crypto.randomUUID();
    await db.insert(schema.category).values({ id: categoryId, name: "عسل", slug: "honey" });
    await db.insert(schema.product).values({
      id: productId,
      name: "نوارة البرسيم",
      slug: "clover",
      description: "وصف",
      price: 180_00,
      image: "",
      categoryId,
      createdAt: Date.now(),
    });
    await db.insert(schema.productVariant).values({
      id: variantId,
      productId,
      name: "1kg",
      price: 180_00,
      stock: 10,
      image: "",
      sortOrder: 0,
    });

    // Checkout reserves 3 after the admin form was rendered with stock 10.
    await db
      .update(schema.productVariant)
      .set({ stock: 7 })
      .where(eq(schema.productVariant.id, variantId));

    const stale = await upsertVariant(db, productId, {
      id: variantId,
      name: "1kg",
      nameEn: "",
      price: 185_00,
      stock: 10,
      expectedStock: 10,
      image: "",
      sortOrder: 0,
    });
    expect(stale).toEqual({ ok: false, reason: "stock_conflict" });
    const afterStale = await db
      .select()
      .from(schema.productVariant)
      .where(eq(schema.productVariant.id, variantId))
      .get();
    expect(afterStale).toMatchObject({ stock: 7, price: 180_00 });

    const fresh = await upsertVariant(db, productId, {
      id: variantId,
      name: "1kg",
      nameEn: "",
      price: 185_00,
      stock: 7,
      expectedStock: 7,
      image: "",
      sortOrder: 0,
    });
    expect(fresh).toEqual({ ok: true, id: variantId });
  });
});

describe("race conditions: last super-admin", () => {
  let db: Db;
  beforeEach(async () => {
    db = await buildDb();
  });

  async function seedSuperAdmin(email: string): Promise<string> {
    const id = crypto.randomUUID();
    await db.insert(schema.user).values({
      id,
      name: "Owner",
      email,
      role: "super-admin",
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    return id;
  }

  it("two super-admins demoting each other: exactly one wins", async () => {
    const a = await seedSuperAdmin("a@example.com");
    const b = await seedSuperAdmin("b@example.com");
    const results = await Promise.all([
      updateUserRole(db, b, "admin", { id: a, role: "super-admin" }),
      updateUserRole(db, a, "admin", { id: b, role: "super-admin" }),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const users = await db.select().from(schema.user);
    expect(users.filter((user) => user.role === "super-admin")).toHaveLength(1);
  });

  it("the only super-admin cannot be demoted", async () => {
    const a = await seedSuperAdmin("only@example.com");
    expect(await updateUserRole(db, a, "admin", { id: a, role: "super-admin" })).toEqual({
      ok: false,
      reason: "lastSuperAdmin",
    });
  });
});

describe("race conditions: addresses", () => {
  let db: Db;
  beforeEach(async () => {
    db = await buildDb();
  });

  const base = {
    label: "البيت",
    name: "سارة",
    phone: "01012345678",
    address: "12 شارع النيل",
    city: "القاهرة",
  };

  it("concurrent first addresses produce exactly one default", async () => {
    const results = await Promise.all([
      createAddress(db, "u1", base),
      createAddress(db, "u1", { ...base, label: "الشغل" }),
    ]);
    expect(results.every((result) => result.ok)).toBe(true);
    const all = await listAddresses(db, "u1");
    expect(all).toHaveLength(2);
    expect(all.filter((address) => address.isDefault === 1)).toHaveLength(1);
  });

  it("concurrent creates at the cap never exceed 10", async () => {
    for (let index = 0; index < 9; index += 1) {
      const result = await createAddress(db, "u1", { ...base, label: `عنوان ${index}` });
      expect(result.ok).toBe(true);
    }
    const results = await Promise.all([
      createAddress(db, "u1", { ...base, label: "أول" }),
      createAddress(db, "u1", { ...base, label: "ثاني" }),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await listAddresses(db, "u1")).toHaveLength(10);
  });

  it("concurrent set-default leaves exactly one default", async () => {
    const first = await createAddress(db, "u1", base);
    const second = await createAddress(db, "u1", { ...base, label: "الثاني" });
    const third = await createAddress(db, "u1", { ...base, label: "الثالث" });
    if (!(first.ok && second.ok && third.ok)) throw new Error("seed failed");
    await Promise.all([
      setDefaultAddress(db, "u1", second.value.id),
      setDefaultAddress(db, "u1", third.value.id),
    ]);
    const all = await listAddresses(db, "u1");
    expect(all.filter((address) => address.isDefault === 1)).toHaveLength(1);
  });
});

describe("race conditions: versioned cart", () => {
  it("round-trips the version and rejects stale snapshots", () => {
    const signed = signCartCookie("secret", [{ variantId: "v1", quantity: 2 }], 7);
    expect(readCartStateFromString(signed, "secret")).toEqual({
      lines: [{ variantId: "v1", quantity: 2 }],
      version: 7,
    });
    const current = { lines: [{ variantId: "v1", quantity: 2 }], version: 7 };
    expect(cartVersionDecision(current, 6, [])).toEqual({ accept: false, version: 7 });
    expect(cartVersionDecision(current, 7, [{ variantId: "v1", quantity: 2 }])).toEqual({
      accept: true,
      version: 7,
    });
    expect(cartVersionDecision(current, 8, [])).toEqual({ accept: true, version: 8 });
  });
});
