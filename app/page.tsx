import { site } from "@/site.config.ts"; import { Experience } from "@/components/Experience.tsx";
export default function Page() { return <Experience mint={site.mint.trim()} x={site.x.trim().replace(/^@/, "")} />; }
