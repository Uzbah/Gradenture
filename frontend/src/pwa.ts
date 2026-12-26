import { useSyncExternalStore } from "react";

// Installing the website as an app (public/manifest.json + public/sw.js). Imported first by
// main.tsx: Chrome fires beforeinstallprompt once, early, before the install page is mounted.
interface InstallEvent extends Event { prompt(): Promise<{ outcome: "accepted" | "dismissed" }> }

let pending: InstallEvent | null = null; // set = this browser can show its own install dialog
let installed = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault(); // our button opens it instead of the browser's own banner
  pending = e as InstallEvent;
  changed();
});
window.addEventListener("appinstalled", () => { pending = null; installed = true; changed(); });

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {}); // only the offline page is lost
}

/** Running as the installed app, not in a browser tab. */
export const isApp = () =>
  matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

export type Device = "ios" | "android" | "desktop";
export function device(): Device {
  const ua = navigator.userAgent;
  // iPads report themselves as a Mac; Macs have no touch screen
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  return /Android/.test(ua) ? "android" : "desktop";
}
/** Browsers inside other apps can't install anything. Best effort: some don't say who they are. */
export const inOtherApp = () => /FBAN|FBAV|Instagram|WhatsApp|LinkedInApp|Snapchat|TikTok|musical_ly|; wv\)/i.test(navigator.userAgent);

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export function useInstall() {
  const canPrompt = useSyncExternalStore(subscribe, () => pending !== null);
  const done = useSyncExternalStore(subscribe, () => installed);
  const install = async () => {
    const e = pending;
    if (!e) return;
    pending = null; // an event can be used once; Chrome sends a new one if the user says no
    changed();
    await e.prompt();
  };
  return { canPrompt, done, install };
}
