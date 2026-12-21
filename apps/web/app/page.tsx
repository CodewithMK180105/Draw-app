"use client";
import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";
import Landing from "./landing";
const Workspace = dynamic(() => import("./workspace"), { ssr: false });
function subscribe(fn: () => void) {
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
}
export default function Page() {
  const workspace = useSyncExternalStore(
    subscribe,
    () =>
      location.hash === "#boards" ||
      new URLSearchParams(location.hash.slice(1)).has("id"),
    () => false,
  );
  return workspace ? <Workspace /> : <Landing />;
}
