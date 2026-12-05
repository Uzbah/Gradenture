import type { PostHog } from "posthog-js";

// PostHog: page views, web vitals, frontend errors, session replay. Off unless VITE_POSTHOG_KEY is set
// (so local dev sends nothing), and loaded as its own chunk so it never slows the first paint.
// Replay masks every input; add `ph-no-capture` to an element to keep other private text out.
// shortcut: talks to PostHog directly, so ad blockers drop some users; proxy it via /ingest if numbers look low.
const key = import.meta.env.VITE_POSTHOG_KEY;
const ready: Promise<PostHog> | undefined = key
  ? import("posthog-js").then(({ default: posthog }) => {
      posthog.init(key, {
        api_host: import.meta.env.VITE_POSTHOG_HOST || "https://us.i.posthog.com",
        capture_pageview: "history_change", // SPA: one page view per route change
        capture_exceptions: true,
        person_profiles: "identified_only",
      });
      return posthog;
    })
  : undefined;

/** Run fn once PostHog has loaded; a no-op when analytics is off or blocked. */
export function withPostHog(fn: (posthog: PostHog) => void) {
  ready?.then(fn).catch(() => {});
}
