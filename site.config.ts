/** The one file to edit at launch. Paste the contract address and X handle, then redeploy. */
export const site = {
  name: "Antmine",
  ticker: "ANTMINE",
  url: "https://antmine.vercel.app",
  /** Token contract address. It can be set before launch: the demo colony keeps running until the coin exists on-chain, then the live colony takes over by itself. */
  mint: "GfSrECm1tGTqgZAwQjPfELEjbS5GzpTAGPbyjFVFpump",
  /** X handle without the @. The X link stays hidden while this is empty. */
  x: "Antminesol",
};
/** One worker hatches for this much in real holder reward fees. */
export const USD_PER_ANT = 5;
