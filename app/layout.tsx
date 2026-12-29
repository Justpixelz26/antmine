import type { Metadata, Viewport } from "next"; import { site } from "@/site.config.ts"; import "@fontsource-variable/gabarito"; import "@fontsource-variable/atkinson-hyperlegible-next"; import "./globals.css";
const title = "Antmine | A colony solo-mining real Bitcoin";
const description = "Follow the 3D ants down to the ASIC chamber. If the colony finds a Bitcoin block, the top 10 eligible Antmine holders split 3.125 BTC in wrapped BTC.";
export const metadata: Metadata = { metadataBase: new URL(site.url), title, description, openGraph: { title, description, url: "/", siteName: "Antmine", type: "website", images: [{ url: "/share.jpg", width: 1200, height: 630, alt: "A cutaway of the Antmine: a headframe on the grass above glowing rooms dug into the earth" }] }, twitter: { card: "summary_large_image", title, description, images: ["/share.jpg"], ...(site.x ? { site: `@${site.x}` } : {}) } };
export const viewport: Viewport = { themeColor: "#090807", width: "device-width", initialScale: 1, viewportFit: "cover" };
export default function Layout({ children }: { children: React.ReactNode }) { return <html lang="en"><body>{children}</body></html>; }
