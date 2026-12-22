import { useSyncExternalStore } from "react";
import { ThemeIcon } from "./loader";
function subscribe(change) {
  window.addEventListener("storage", change);
  window.addEventListener("theme", change);
  const system = matchMedia("(prefers-color-scheme: dark)");
  system.addEventListener("change", change);
  return () => {
    window.removeEventListener("storage", change);
    window.removeEventListener("theme", change);
    system.removeEventListener("change", change);
  };
}
export function useDark() {
  return useSyncExternalStore(
    subscribe,
    () =>
      localStorage.theme
        ? localStorage.theme === "dark"
        : matchMedia("(prefers-color-scheme: dark)").matches,
    () => false,
  );
}
export function ThemeSwitch() {
  const dark = useDark();
  const next = dark ? "Light" : "Dark";
  return (
    <button
      className="themeSwitch"
      aria-label={"Switch to " + next.toLowerCase() + " mode"}
      onClick={() => {
        localStorage.theme = next.toLowerCase();
        window.dispatchEvent(new Event("theme"));
      }}
    >
      <ThemeIcon dark={dark} />
      <span>{next}</span>
    </button>
  );
}
