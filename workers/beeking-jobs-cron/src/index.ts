/**
 * beeking-jobs-cron: ticks the Pages site every 5 minutes so hold expiry and
 * the email outbox drain run even with zero customer traffic (Pages has no
 * cron runtime). All job logic and its D1 lease live in the site itself
 * (src/lib/server/jobs.ts); this Worker holds no secrets and no bindings —
 * it only fetches the public health endpoint, whose hooks trigger the jobs.
 */
interface Env {
  SITE_ORIGIN: string;
}

async function tick(env: Env): Promise<void> {
  const origin = env.SITE_ORIGIN || "https://beeking-etman-website.pages.dev";
  // Bounded: a hung fetch must not stack cron invocations.
  const response = await fetch(`${origin}/api/health`, {
    signal: AbortSignal.timeout(15_000),
    headers: { "user-agent": "beeking-jobs-cron" },
  });
  console.log("[beeking-jobs-cron] tick", response.status);
  await response.body?.cancel();
}

export default {
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    ctx.waitUntil(tick(env));
  },
  async fetch(_request: Request, env: Env): Promise<Response> {
    await tick(env);
    return new Response("ticked", { status: 200 });
  },
};
