import { readState } from "@/lib/state.ts"; export const dynamic = "force-dynamic"; export const maxDuration = 60;
export async function GET(req: Request) {
  const full = new URL(req.url).searchParams.get("full") === "1";
  try { return Response.json(await readState(full), { headers: { "cache-control": "public, max-age=0, must-revalidate", "cdn-cache-control": full ? "s-maxage=8, stale-while-revalidate=20" : "s-maxage=4, stale-while-revalidate=10" } }); }
  catch (e) { console.error("state", e); return Response.json({ error: "The mine's records can't be reached right now." }, { status: 503, headers: { "cache-control": "no-store" } }); }
}
