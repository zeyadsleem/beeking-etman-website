import { and, desc, eq, or, sql, type SQL } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "#lib/server/db/schema.ts";
import { logAdminAction } from "#lib/server/admin/audit.ts";
import {
  USER_ROLES,
  type UserRole,
  ADMIN_ROLES,
  ROLE_MANAGER_ROLES,
  isUserRole,
  isAdminRole,
  isRoleManager,
} from "#lib/admin-roles.ts";

export {
  USER_ROLES,
  type UserRole,
  ADMIN_ROLES,
  ROLE_MANAGER_ROLES,
  isUserRole,
  isAdminRole,
  isRoleManager,
} from "#lib/admin-roles.ts";

export interface AdminUserRow {
  id: string;
  name: string | null;
  email: string;
  role: UserRole | null;
  createdAt: number;
  updatedAt: number;
}

export const USERS_PAGE_SIZE = 20;

function rowToUser(row: typeof schema.user.$inferSelect): AdminUserRow {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: isUserRole(row.role) ? row.role : null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.getTime() : Number(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.getTime() : Number(row.updatedAt),
  };
}

export async function listUsers(
  db: LibSQLDatabase<typeof schema>,
  opts?: { page?: number; query?: string; role?: UserRole | null },
): Promise<{ items: AdminUserRow[]; total: number }> {
  const page = Math.max(1, Math.trunc(opts?.page ?? 1));
  const needle = opts?.query?.trim() ?? "";
  const role = opts?.role ?? null;
  const conditions: SQL[] = [];
  if (needle !== "") {
    const pattern = `%${needle.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
    conditions.push(
      or(
        sql`${schema.user.email} LIKE ${pattern} ESCAPE '\\'`,
        sql`${schema.user.name} LIKE ${pattern} ESCAPE '\\'`,
      )!,
    );
  }
  if (role !== null) {
    conditions.push(eq(schema.user.role, role));
  }
  const where: SQL | undefined = conditions.length ? and(...conditions) : undefined;

  const totalRows = await db
    .select({ total: sql<number>`count(*)` })
    .from(schema.user)
    .where(where);
  const total = Number(totalRows[0]?.total ?? 0);

  const rows = await db
    .select()
    .from(schema.user)
    .where(where)
    .orderBy(desc(schema.user.createdAt), desc(schema.user.id))
    .limit(USERS_PAGE_SIZE)
    .offset((page - 1) * USERS_PAGE_SIZE);

  return { items: rows.map(rowToUser), total };
}

export type UpdateRoleResult =
  | { ok: true; id: string }
  | { ok: false; reason: "notFound" | "invalidRole" | "lastSuperAdmin" | "unchanged" };

/**
 * Assign a role to a user. Only `super-admin` is allowed to change roles; this
 * is enforced by the caller passing through `isRoleManager`. The last
 * `super-admin` on the account can never be demoted (keeps the dashboard
 * recoverable). Writes an audit entry as a side effect.
 */
export async function updateUserRole(
  db: LibSQLDatabase<typeof schema>,
  targetUserId: string,
  role: string,
  actor?: { id?: string; role?: string | null },
): Promise<UpdateRoleResult> {
  if (!isUserRole(role)) return { ok: false, reason: "invalidRole" };
  if (actor && !isRoleManager(actor.role)) return { ok: false, reason: "invalidRole" };

  const target = await db
    .select({ id: schema.user.id, role: schema.user.role })
    .from(schema.user)
    .where(eq(schema.user.id, targetUserId))
    .limit(1);
  const existing = target[0];
  if (!existing) return { ok: false, reason: "notFound" };

  if (existing.role === role) return { ok: false, reason: "unchanged" };

  // The last-super-admin invariant and the actor's authority are rechecked
  // inside the UPDATE itself. Two super-admins demoting each other at the
  // same moment therefore cannot both win: the second statement sees no
  // remaining super-admin (and/or a demoted actor) and matches zero rows.
  const demotingSuperAdmin = existing.role === "super-admin" && role !== "super-admin";
  const updated = await db
    .update(schema.user)
    .set({ role })
    .where(
      and(
        eq(schema.user.id, targetUserId),
        // CAS on the role we read, so a concurrent role change is not
        // silently overwritten from a stale page.
        existing.role === null
          ? sql`${schema.user.role} IS NULL`
          : eq(schema.user.role, existing.role),
        demotingSuperAdmin
          ? sql`EXISTS (SELECT 1 FROM ${schema.user} AS other_admin WHERE other_admin.id <> ${targetUserId} AND other_admin.role = 'super-admin')`
          : undefined,
        actor?.id
          ? sql`EXISTS (SELECT 1 FROM ${schema.user} AS actor_admin WHERE actor_admin.id = ${actor.id} AND actor_admin.role = 'super-admin')`
          : undefined,
      ),
    )
    .returning({ id: schema.user.id });
  if (updated.length === 0) {
    return { ok: false, reason: demotingSuperAdmin ? "lastSuperAdmin" : "unchanged" };
  }

  logAdminAction(db, {
    action: "role.update",
    targetType: "user",
    targetId: targetUserId,
    details: { from: existing.role, to: role },
    userId: actor?.id,
  });

  return { ok: true, id: targetUserId };
}
