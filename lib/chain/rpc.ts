import type { RawTx } from "./decode.ts";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export class Rpc {
  url: string; gap: number; private next = 0; calls = 0;
  /** gap spaces requests out so a free plan's rate limit is respected. */
  constructor(url: string, gap = 115) { this.url = url; this.gap = gap; }
  async call<R>(method: string, params: unknown[]): Promise<R> {
    for (let k = 0; ; k++) {
      const at = Math.max(Date.now(), this.next); this.next = at + this.gap; if (at > Date.now()) await wait(at - Date.now()); this.calls++;
      let err: unknown;
      try {
        const r = await fetch(this.url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(15000), cache: "no-store" });
        if (r.ok) { const j = await r.json(); if (!j.error) return j.result; err = new Error(`${method}: ${j.error.message}`); if (![-32005, -32429, -32603].includes(j.error.code)) throw Object.assign(err as Error, { final: true }); }
        else { err = new Error(`${method}: HTTP ${r.status}`); if (r.status !== 429 && r.status < 500) throw Object.assign(err as Error, { final: true }); }
      } catch (e) { if ((e as { final?: boolean }).final) throw e; err = e; }
      if (k >= 4) throw err; await wait(400 * 2 ** k);
    }
  }
  signatures(address: string, o: { before?: string; until?: string; limit?: number }) { return this.call<{ signature: string; slot: number; err: unknown; blockTime: number | null }[]>("getSignaturesForAddress", [address, { limit: 1000, ...o, commitment: "finalized" }]); }
  tx(sig: string) { return this.call<RawTx | null>("getTransaction", [sig, { encoding: "json", commitment: "finalized", maxSupportedTransactionVersion: 1 }]); }
  async account(a: string) { const r = await this.call<{ value: { data: [string, string]; owner: string } | null }>("getAccountInfo", [a, { encoding: "base64", commitment: "finalized" }]); return r.value && { owner: r.value.owner, data: Buffer.from(r.value.data[0], "base64") }; }
}
