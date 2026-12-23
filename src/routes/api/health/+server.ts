import { sql } from "drizzle-orm";
import { db } from "#lib/server/db/index.ts";
import { createHonoApp } from "#lib/server/hono-app.ts";
import type { RequestHandler } from "./$types";

const app = createHonoApp({
  checkDb: async () => {
    await db.run(sql`select 1`);
  },
});

export const GET: RequestHandler = ({ request }) => app.fetch(request);
