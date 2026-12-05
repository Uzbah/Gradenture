# frontend/src/components

> **Keep this file current.** If you add, remove, rename, or materially change any file in this folder, update this CLAUDE.md in the same change. A stale CLAUDE.md is worse than none.

Shared presentational pieces. No API calls. Pages import Radix Themes
components directly; this folder only holds compositions used in 2+ places.

- Logo: `public/logo.png` (256px lime "G" mark) via `<img className="logo-mark">` in the sidebar (`App.tsx`) and `AuthShell`; also the favicon.
- `Icon.tsx` — inline SVG icons on a 24px grid keyed by name (nav icons + `logout`, `x`, `up`, `flag`, `search`, `eye`, `eyeOff`, `feedback`). Add a path to `PATHS` to add an icon.
- `Tour.tsx` — one-time welcome walkthrough (shown by `Layout` in `App.tsx`): a non-modal card bottom-right (full width above the bottom bar on phones) with one Landing illustration per step (plus a local `RoadmapArt`), Step i of n, Skip / Back / Next; the last step goes to `/roadmaps`. Each step adds `.tour-glow` to the sidebar/bottom-bar link it describes. The Sandbox step only shows for `SANDBOX_FIELDS`. Esc skips. No API calls (the caller marks it seen). Non-modal on purpose: a dimming overlay would hide the links it points at.
- `ui.tsx` — `Field` (label wrapper → real label association), `Choice` (Radix Select; `all` adds an "any" option reported as `""`, since Radix forbids empty item values), `CheckField`, `PasswordInput` (TextField with an eye show/hide toggle — use it for every password field), `Tag` (enum value → toned Badge + label, e.g. `bug` red; free text → gray), `Notice` (Callout for error/success), `Stat`, `Pager`, `PageHeader`, `RLink` (router link styled as Radix Link), `AuthShell`, `Loading` (wave skeleton: grey blocks with a staggered shimmer, `.skeleton` in `index.css`; announces "Loading" to screen readers; still for reduced motion), `Empty`, and dialogs: `FormDialog`, `ReasonDialog` (replaces `window.prompt`; cancel = no action), `ConfirmDialog` (replaces `window.confirm`).
