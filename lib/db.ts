/** Talks to the antmine_* functions in Supabase. They check a secret only the server knows, so no service key is needed. */
export type Db = <R>(fn: string, args: Record<string, unknown>) => Promise<R>;
export const db: Db = async (fn, args) => {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY, secret = process.env.ANTMINE_DB_SECRET;
  if (!url || !key || !secret) throw new Error("Database is not configured");
  const r = await fetch(`${url}/rest/v1/rpc/antmine_${fn}`, { method: "POST", headers: { apikey: key, "content-type": "application/json" }, body: JSON.stringify({ p_secret: secret, ...args }), signal: AbortSignal.timeout(20000), cache: "no-store" });
  if (!r.ok) throw new Error(`db ${fn}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.status === 204 ? (null as never) : r.json();
};
