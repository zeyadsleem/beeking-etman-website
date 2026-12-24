import { browser } from "$app/env";
import {
  addItem,
  adjustQuantity,
  computeTotals,
  distinctCartCount,
  itemId,
  parseStoredCartItems,
  removeById,
} from "./cart";
import type { CartItem, CartLine, CartTotals } from "./cart";
import { trackAddToCart, trackRemoveFromCart } from "./analytics-events";

const STORAGE_KEY = "beeking_cart_v2";
// Pre-rename localStorage key, migrated to STORAGE_KEY on first load.
const LEGACY_STORAGE_KEY = "honey_cart_v2";

/**
 * Reads a stored payload, dropping individual invalid entries (for example
 * legacy blend lines). Returns null for malformed JSON so callers leave the
 * in-memory cart untouched instead of clearing it.
 */
interface StoredCart {
  items: CartItem[];
  version: number;
}

function readStoredCart(raw: string): StoredCart | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return { items: parseStoredCartItems(parsed), version: 0 };
    }
    if (typeof parsed === "object" && parsed !== null) {
      const record = parsed as { items?: unknown; version?: unknown };
      const version =
        typeof record.version === "number" && Number.isSafeInteger(record.version)
          ? record.version
          : 0;
      return { items: parseStoredCartItems(record.items), version };
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredCart(items: CartItem[], version: number): void {
  try {
    const existingRaw = localStorage.getItem(STORAGE_KEY);
    const existingVersion = existingRaw ? (readStoredCart(existingRaw)?.version ?? 0) : 0;
    if (existingVersion > version) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version, items }));
  } catch {
    // Storage unavailable; the in-memory cart keeps the update.
  }
}

interface CartUiState {
  items: CartItem[];
  drawerOpen: boolean;
}

const state = $state<CartUiState>({ items: [], drawerOpen: false });

// ---- Optimistic rollback infrastructure ----

/** IDs of items with in-flight server sync — components can key off these for spinners. */
const syncing = $state<Set<string>>(new Set());

/** Last sync error message — clears on next successful sync. */
let syncError = $state<string | null>(null);

function toEntries(items: CartItem[]): CartLine[] {
  return items.map((i) => ({ variantId: i.variantId, quantity: i.quantity }));
}

/** Snapshot current items before an optimistic mutation so we can rollback. */
function snapshot(): CartItem[] {
  return state.items.map((i) => ({ ...i }));
}

let cartVersion = 0;
let syncQueue: Promise<void> = Promise.resolve();
let pendingSyncs = 0;

function nextCartVersion(): number {
  // Another tab may have advanced the stored sequence since this tab loaded.
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const storedVersion = raw ? (readStoredCart(raw)?.version ?? 0) : 0;
    cartVersion = Math.max(cartVersion, storedVersion) + 1;
  } catch {
    cartVersion += 1;
  }
  return cartVersion;
}

function enqueueSync(version: number, next: CartItem[], prev: CartItem[], opKey?: string): void {
  pendingSyncs += 1;
  if (opKey) syncing.add(opKey);
  const run = async (): Promise<void> => {
    try {
      const send = async (): Promise<Response> =>
        fetch("/api/cart", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: toEntries(next), version }),
        });
      // Serialize across tabs when Web Locks are available; the version
      // check on the server remains the guard when they are not.
      const locks = (
        navigator as Navigator & {
          locks?: { request<T>(name: string, callback: () => Promise<T>): Promise<T> };
        }
      ).locks;
      const res = locks ? await locks.request("beeking-cart-sync", send) : await send();
      if (res.status === 409) {
        // A newer snapshot already reached the server. Never roll back over
        // it; adopt the stored sequence so the next edit is newer still.
        const data = (await res.json().catch(() => null)) as { version?: number } | null;
        if (typeof data?.version === "number") {
          cartVersion = Math.max(cartVersion, data.version);
        }
        syncError = null;
        return;
      }
      if (!res.ok) throw new Error(`cart sync ${res.status}`);
      syncError = null;
    } catch {
      // Roll back only when this failed snapshot is still the current one.
      // If the shopper made a newer edit meanwhile, that edit wins and its
      // own queued sync carries the full latest snapshot.
      if (version === cartVersion) {
        state.items = prev;
        writeStoredCart(prev, version);
      }
      syncError = "sync";
    } finally {
      pendingSyncs -= 1;
      if (opKey) syncing.delete(opKey);
    }
  };
  syncQueue = syncQueue.then(run, run);
}

function persist(prev: CartItem[], next: CartItem[], opKey?: string): void {
  if (!browser) return;
  const version = nextCartVersion();
  writeStoredCart(next, version);
  enqueueSync(version, next, prev, opKey);
}

let syncBound = false;
let flushBound = false;

// A hard navigation cancels an in-flight /api/cart fetch before the server
// can set the signed cart cookie, which would make the next document see an
// empty cart. Flush unsynced state via sendBeacon on pagehide.
function bindUnloadFlush(): void {
  if (flushBound || !browser) return;
  flushBound = true;
  window.addEventListener("pagehide", () => {
    if (pendingSyncs === 0) return;
    const body = JSON.stringify({ items: toEntries(state.items), version: cartVersion });
    navigator.sendBeacon("/api/cart", new Blob([body], { type: "application/json" }));
  });
}

function bindCrossTabSync(): void {
  if (syncBound || !browser) return;
  syncBound = true;
  window.addEventListener("storage", (event) => {
    if ((event.key !== STORAGE_KEY && event.key !== LEGACY_STORAGE_KEY) || event.newValue === null)
      return;
    const stored = readStoredCart(event.newValue);
    if (!stored || stored.version < cartVersion) return;
    if (stored.version === cartVersion && event.key === STORAGE_KEY) return;
    cartVersion = Math.max(cartVersion, stored.version);
    state.items = stored.items;
    if (event.key === LEGACY_STORAGE_KEY) {
      migrateLegacyStorage(stored.items);
    }
    enqueueSync(cartVersion, state.items, state.items);
  });
}

function migrateLegacyStorage(items: CartItem[]): void {
  try {
    writeStoredCart(items, cartVersion);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Storage unavailable; the legacy key stays readable.
  }
}

export function loadCart(): void {
  if (!browser) return;
  bindCrossTabSync();
  bindUnloadFlush();
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    const raw = current ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) {
      const stored = readStoredCart(raw);
      if (stored) {
        cartVersion = stored.version;
        state.items = stored.items;
        if (!current) migrateLegacyStorage(stored.items);
      } else {
        state.items = [];
      }
    }
  } catch {
    state.items = [];
  }
  void refreshNamesFromServer();
}

interface CartNameRefreshItem {
  variantId: string;
  name: string;
  variantName: string;
}

async function refreshNamesFromServer(): Promise<void> {
  if (state.items.length === 0) return;
  try {
    const res = await fetch("/api/cart");
    if (!res.ok) return;
    const data = (await res.json()) as { items: CartNameRefreshItem[] };
    const byVariant = new Map(data.items.map((i) => [i.variantId, i]));
    let changed = false;
    state.items = state.items.map((item) => {
      const server = byVariant.get(item.variantId);
      if (!server || (server.name === item.name && server.variantName === item.variantName)) {
        return item;
      }
      changed = true;
      return { ...item, name: server.name, variantName: server.variantName };
    });
    if (changed) writeStoredCart(state.items, cartVersion);
  } catch {
    // Server refresh is best-effort; keep the cached names.
  }
}

export function addToCart(product: Omit<CartItem, "quantity">, quantity = 1): void {
  const prev = snapshot();
  state.items = addItem(state.items, product, quantity);
  persist(prev, state.items, `add:${product.variantId}`);
  trackAddToCart({
    variantId: product.variantId,
    productId: product.productId,
    name: product.name,
    price: product.price,
    quantity,
  });
}

export function setQuantity(variantId: string, quantity: number): void {
  const current = state.items.find((i) => i.variantId === variantId);
  if (!current) return;
  const prev = snapshot();
  state.items = adjustQuantity(state.items, variantId, quantity - current.quantity);
  persist(prev, state.items, `qty:${variantId}`);
}

export function removeFromCart(id: string): void {
  const item = state.items.find((i) => itemId(i) === id);
  if (item) {
    trackRemoveFromCart({ variantId: item.variantId, name: item.name });
  }
  const prev = snapshot();
  state.items = removeById(state.items, id);
  persist(prev, state.items, `rm:${id}`);
}

export function clearCart(): void {
  const prev = snapshot();
  state.items = [];
  persist(prev, state.items, "clear");
}

export function openDrawer(): void {
  state.drawerOpen = true;
}

export function closeDrawer(): void {
  state.drawerOpen = false;
}

export function getTotals(): CartTotals {
  return computeTotals(state.items);
}

/** Header badge count: distinct product lines/types, not total quantity. */
export function cartCount(): number {
  return distinctCartCount(state.items);
}

/** Check if a specific item is currently syncing to the server. */
export function isSyncing(opKey: string): boolean {
  return syncing.has(opKey);
}

/** Check if any item is currently syncing. */
export function hasSyncPending(): boolean {
  return syncing.size > 0;
}

/** Last sync error message — clears on next successful sync. */
export function getSyncError(): string | null {
  return syncError;
}

export { state };
