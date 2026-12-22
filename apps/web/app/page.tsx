"use client";
import { useEffect } from "react";
import Landing from "./landing";
export default function Page() {
  useEffect(() => {
    function migrate() {
      const params = new URLSearchParams(location.hash.slice(1));
      const id = params.get("id");
      if (location.hash === "#boards") location.replace("/boards");
      else if (id && /^[a-z0-9-]+$/i.test(id)) {
        params.delete("id");
        location.replace(
          "/boards/" +
            id +
            (params.has("key")
              ? "#key=" + encodeURIComponent(params.get("key")!)
              : ""),
        );
      }
    }
    migrate();
    window.addEventListener("hashchange", migrate);
    return () => window.removeEventListener("hashchange", migrate);
  }, []);
  return <Landing />;
}
