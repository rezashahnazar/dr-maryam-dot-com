import { OfflineApp } from "./OfflineApp";

/** Holds nothing about anyone. The device's own sealed copy fills it in. */
export const dynamic = "force-static";
export default function Offline() { return <main className="off-app"><OfflineApp /></main>; }
