// Small compositions of Radix Themes components shared across pages.
// Anything a page needs that Radix Themes already ships, import it directly.
import { ComponentProps, FormEvent, ReactNode, useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
  AlertDialog, Badge, Box, Button, Callout, Checkbox, Dialog,
  Flex, Heading, IconButton, Link, Select, Separator, Text, TextArea, TextField,
} from "@radix-ui/themes";
import Icon from "./Icon";
type IconName = Parameters<typeof Icon>[0]["name"];
import { ThemeToggle } from "../theme";

export type Opt = { value: string; label: string };
export const toOpts = (xs: { id: string; name: string }[]): Opt[] =>
  xs.map((x) => ({ value: x.id, label: x.name }));

const LABEL: Record<string, string> = { hr: "HR", needs_edit: "Edit requested" };
export const humanize = (s: string) =>
  LABEL[s] ?? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");

// Palette roles: green/amber/red/blue = success/warning/error/info; violet, teal and
// tomato (the palette's coral) tell categories apart.
const TONE: Record<string, ComponentProps<typeof Badge>["color"]> = {
  easy: "green", medium: "amber", hard: "red", expert: "violet",
  approved: "green", pending: "amber", needs_edit: "amber", rejected: "red", resolved: "green",
  applied: "blue", interview: "violet", offer: "green", suspended: "red", bug: "red", suggestion: "blue",
  technical: "blue", behavioural: "teal", hr: "tomato", case_study: "violet",
};
/** Radix color name for an enum value (gray when it has none); `var(--${tone(v)}-9)` is its solid color. */
export const tone = (value: string) => TONE[value] ?? "gray";

// Enum values (difficulty, status, outcome…) get a tone + readable label;
// free text (company, domain, industry) goes in children and stays gray.
export function Tag({ value, children }: { value?: string | null; children?: ReactNode }) {
  if (!value && !children) return null;
  return (
    <Badge variant="surface" color={(value && TONE[value]) || "gray"}>
      {children ?? humanize(value!)}
    </Badge>
  );
}

export function RLink({ to, children, ...rest }: { to: string } & Omit<ComponentProps<typeof Link>, "asChild" | "href">) {
  return <Link asChild {...rest}><RouterLink to={to}>{children}</RouterLink></Link>;
}

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Flex justify="between" align="center" gap="3" wrap="wrap" mb="5">
      <Heading size="8">{title}</Heading>
      {children}
    </Flex>
  );
}

// Wrapping <label> associates the text with the control inside it.
export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <Text size="2" weight="bold">{label}</Text>
      {children}
      {hint && <Text size="1" color="gray">{hint}</Text>}
    </label>
  );
}

// Password field with a show/hide toggle; takes every TextField.Root prop except type.
export function PasswordInput(props: Omit<ComponentProps<typeof TextField.Root>, "type">) {
  const [show, setShow] = useState(false);
  return (
    <TextField.Root {...props} type={show ? "text" : "password"}>
      <TextField.Slot side="right">
        <IconButton type="button" size="1" variant="ghost" color="gray"
                    aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}
                    onClick={() => setShow((s) => !s)}>
          <Icon name={show ? "eyeOff" : "eye"} size={16} />
        </IconButton>
      </TextField.Slot>
    </TextField.Root>
  );
}

export function CheckField({ checked, onChange, children }: {
  checked: boolean; onChange: (v: boolean) => void; children: ReactNode;
}) {
  return (
    <Text as="label" size="2">
      <Flex gap="2" align="center">
        <Checkbox checked={checked} onCheckedChange={(c) => onChange(c === true)} />
        {children}
      </Flex>
    </Text>
  );
}

// Radix Select forbids "" as an item value, so the "all" option uses a sentinel
// and is reported back as "" to keep the old filter semantics.
const ALL = "__all";
export function Choice({ value, onChange, options, placeholder = "Select…", all, required, size }: {
  value: string; onChange: (v: string) => void; options: Opt[];
  placeholder?: string; all?: string; required?: boolean; size?: "1" | "2" | "3";
}) {
  return (
    <Select.Root value={value || (all ? ALL : "")} onValueChange={(v) => onChange(v === ALL ? "" : v)}
                 required={required} size={size}>
      <Select.Trigger placeholder={placeholder} />
      <Select.Content position="popper">
        {all && <Select.Item value={ALL}>{all}</Select.Item>}
        {options.map((o) => <Select.Item key={o.value} value={o.value}>{o.label}</Select.Item>)}
      </Select.Content>
    </Select.Root>
  );
}

export function Notice({ error, success }: { error?: string; success?: string }) {
  if (!error && !success) return null;
  return (
    <Callout.Root color={error ? "red" : undefined} size="1" mb="3" role={error ? "alert" : "status"}>
      <Callout.Text>{error || success}</Callout.Text>
    </Callout.Root>
  );
}

export function Stat({ value, label, highlight, color }: {
  value: ReactNode; label: ReactNode; highlight?: boolean; color?: string; // color: a Radix scale name, shown as a dot
}) {
  return (
    <Box className={"stat" + (highlight ? " highlight" : "")}>
      <Text as="div" size="7" weight="bold">{value}</Text>
      <Text as="div" size="2" color={highlight ? undefined : "gray"} className={color ? "stat-label" : undefined}>
        {color && <span className="dot" style={{ background: `var(--${color}-9)` }} />}<span>{label}</span>
      </Text>
    </Box>
  );
}

export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <Flex align="center" justify="center" gap="3" my="4">
      <Button size="1" variant="soft" color="gray" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
      <Text size="2" color="gray">Page {page} of {pages}</Text>
      <Button size="1" variant="soft" color="gray" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
    </Flex>
  );
}

// Page placeholder: grey blocks with a shimmer that ripples down them (.skeleton in index.css).
export const Loading = () => (
  <div className="skeleton" role="status" aria-live="polite">
    <span className="sr-only">Loading…</span>
    <i className="sk-title" /><i /><i className="sk-short" />
    <div className="sk-cards"><i /><i /><i /></div>
    <i /><i className="sk-short" />
  </div>
);

export const Empty = ({ children }: { children: ReactNode }) => (
  <Text as="p" size="2" color="gray" mb="3">{children}</Text>
);

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;

// "or" divider + "Continue with Google", placed under the email form: Supabase Auth's hosted Google flow, which comes back to /auth/callback
// with the session in the URL hash (AuthCallback.tsx). Hidden when VITE_SUPABASE_URL is unset.
// shortcut: implicit flow (tokens in the URL hash, as password recovery already does); move to PKCE if supabase-js is added.
export function GoogleButton() {
  if (!SUPABASE_URL) return null;
  const go = () => {
    const q = new URLSearchParams({ provider: "google", redirect_to: `${window.location.origin}/auth/callback` });
    window.location.assign(`${SUPABASE_URL.replace(/\/$/, "")}/auth/v1/authorize?${q}`);
  };
  return (
    <>
      <Flex align="center" gap="3" my="4">
        <Separator size="4" /><Text size="1" color="gray">or</Text><Separator size="4" />
      </Flex>
      <Button type="button" size="3" variant="outline" color="gray" highContrast onClick={go} style={{ width: "100%" }}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
          <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
        </svg>
        Continue with Google
      </Button>
    </>
  );
}

// Login / register / password pages: form on the left, a decorative panel on the right (hidden on
// phones) with brand shapes and floating cards that show what the product does.
export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="auth">
      <div className="auth-form">
        <Flex justify="between" align="center">
          <RouterLink to="/" className="landing-brand">
            <img className="logo-mark" src="/logo.png" alt="" />
            Gradenture
          </RouterLink>
          <ThemeToggle />
        </Flex>
        <div className="auth-form-inner rise">
          <Heading size="8" weight="light" mb="5" className="auth-title">{title}</Heading>
          {children}
        </div>
        <Text as="p" size="1" color="gray" align="center" className="auth-legal">
          <RouterLink to="/privacy">Privacy</RouterLink> · <RouterLink to="/terms">Terms</RouterLink>
        </Text>
      </div>
      <AuthArt />
    </div>
  );
}

// A student's path through the product, lit one tile at a time with a lime thread drawn between
// them, then reset. Gray tiles are the rest of the product. [col, row] on a 5 x 4 grid; the path
// tiles are neighbours, so every thread segment has the same length and draws at the same speed.
const JOURNEY: [IconName, string, number, number][] = [
  ["prep", "Roadmap", 1, 1], ["questions", "Questions", 2, 1], ["sandbox", "Sandbox", 2, 2],
  ["resume", "Resume AI", 3, 2], ["tracker", "Tracker", 3, 3], ["trophy", "Offer", 4, 3],
];
const EXTRAS: [IconName, number, number][] = [
  ["search", 0, 1], ["flame", 2, 0], ["up", 1, 2], ["reviews", 4, 2], ["feedback", 2, 3],
];
const CELL = 72, PITCH = 88, STEP_MS = 1100;
const centre = (n: number) => n * PITCH + CELL / 2;

function AuthArt() {
  const n = JOURNEY.length;
  const still = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  // steps 0..n-1 light the tiles, n and n+1 hold, n+2 clears
  const [step, setStep] = useState(still ? n : 0);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setStep((s) => (s + 1) % (n + 3)), STEP_MS);
    return () => clearInterval(id);
  }, [still, n]);
  const done = step >= n + 2;
  const drawn = Math.min(step, n - 1) / (n - 1);
  const lit = (i: number) => i <= step && !done;
  return (
    <div className="auth-art" aria-hidden="true">
      <span className="auth-shape s1" />
      <span className="auth-shape s2" />
      <span className="auth-shape s3" />
      <span className="auth-shape s4" />
      <div className="auth-stage">
        <div className="auth-grid rise">
          <svg className="auth-thread" width={5 * PITCH - (PITCH - CELL)} height={4 * PITCH - (PITCH - CELL)}>
            <path d={"M" + JOURNEY.map(([, , c, r]) => `${centre(c)},${centre(r)}`).join("L")} pathLength={1}
                  style={{ strokeDashoffset: 1 - drawn, opacity: done ? 0 : 1, transition: step === 0 ? "none" : undefined }} />
          </svg>
          {/* feature snapshots in the empty space around the tiles; each lights with its tile */}
          <div className={"auth-snap" + (lit(0) ? " on" : "") + " sn1"}>
            <code className="auth-snap-eyebrow">QA roadmap</code>
            <b>62% ready</b>
            <svg width="150" height="14" viewBox="0 0 150 18">
              <path className="thread-tangle" d="M14,9c-9,-7 -12,4 -4,6c7,2 9,-10 1,-9c-7,1 -5,10 2,7c4,-2 6,-6 6,-4c3,6 4,-8 7,0c3,6 4,-5 7,0c3,4 5,-2 9,0" />
              <line className="thread-done" x1="52" y1="9" x2="104" y2="9" />
              <line className="thread-track" x1="104" y1="9" x2="146" y2="9" />
              <circle className="thread-bead" cx="104" cy="9" r="4" />
            </svg>
          </div>
          <div className={"auth-snap" + (lit(1) ? " on" : "") + " sn2"}>
            <Flex gap="1"><Tag>QA</Tag><Tag value="medium" /></Flex>
            <span>Severity vs priority: how do you decide?</span>
            <code className="auth-snap-eyebrow"><span className="accent-text"><Icon name="up" size={10} strokeWidth={2.6} /></span> 23 · 4 interviews</code>
          </div>
          <div className={"auth-snap" + (lit(3) ? " on" : "") + " sn3"}>
            <code className="auth-snap-eyebrow">Resume AI</code>
            <Flex justify="between"><b>ATS match</b><b className="accent-text">78%</b></Flex>
            <div className="auth-bar"><i style={{ width: "78%" }} /></div>
          </div>
          <div className={"auth-snap" + (lit(4) ? " on" : "") + " sn4"}>
            <code className="auth-snap-eyebrow">Tracker</code>
            <Flex align="center" gap="2"><Tag value="offer" /><span>SQA Engineer Intern</span></Flex>
          </div>
          {EXTRAS.map(([icon, c, r]) => (
            <div key={icon} className="auth-tile" style={{ gridColumn: c + 1, gridRow: r + 1 }}><Icon name={icon} size={24} /></div>
          ))}
          {JOURNEY.map(([icon, label, c, r], i) => (
            <div key={label} className={"auth-tile" + (lit(i) ? " on" : "")} style={{ gridColumn: c + 1, gridRow: r + 1 }}>
              <Icon name={icon} size={24} />
              <span>{label}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="auth-pitch">
        <code className="auth-eyebrow">Interview prep for students in Pakistan</code>
        <div className="auth-headline">From your first roadmap topic <span>to your first offer.</span></div>
      </div>
    </div>
  );
}

// Controlled dialog around an inline form (submit question/review/application, admin edits).
export function FormDialog({ open, onOpenChange, trigger, title, children }: {
  open: boolean; onOpenChange: (o: boolean) => void; trigger?: ReactNode; title: string; children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <Dialog.Trigger>{trigger}</Dialog.Trigger>}
      <Dialog.Content maxWidth="640px" aria-describedby={undefined}>
        <Dialog.Title>{title}</Dialog.Title>
        {children}
      </Dialog.Content>
    </Dialog.Root>
  );
}

// Replaces window.prompt: flag reasons and moderator notes. Cancel = no action.
export function ReasonDialog({ trigger, title, description, minLength = 1, confirmLabel = "Submit", color, onSubmit }: {
  trigger: ReactNode; title: string; description?: string; minLength?: number;
  confirmLabel?: string; color?: ComponentProps<typeof Button>["color"]; onSubmit: (reason: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setOpen(false); setText("");
    onSubmit(text.trim());
  };
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { setOpen(o); if (!o) setText(""); }}>
      <Dialog.Trigger>{trigger}</Dialog.Trigger>
      <Dialog.Content maxWidth="460px" {...(description ? {} : { "aria-describedby": undefined })}>
        <Dialog.Title>{title}</Dialog.Title>
        {description && <Dialog.Description size="2" color="gray" mb="3">{description}</Dialog.Description>}
        <form onSubmit={submit}>
          <TextArea value={text} onChange={(e) => setText(e.target.value)} minLength={minLength} required autoFocus />
          <Flex gap="3" mt="4" justify="end">
            <Dialog.Close><Button type="button" variant="soft" color="gray">Cancel</Button></Dialog.Close>
            <Button type="submit" color={color}>{confirmLabel}</Button>
          </Flex>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
}

// Replaces window.confirm for destructive actions.
export function ConfirmDialog({ trigger, title, description, confirmLabel, onConfirm }: {
  trigger: ReactNode; title: string; description: ReactNode; confirmLabel: string; onConfirm: () => void;
}) {
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger>{trigger}</AlertDialog.Trigger>
      <AlertDialog.Content maxWidth="460px">
        <AlertDialog.Title>{title}</AlertDialog.Title>
        <AlertDialog.Description size="2">{description}</AlertDialog.Description>
        <Flex gap="3" mt="4" justify="end">
          <AlertDialog.Cancel><Button variant="soft" color="gray">Cancel</Button></AlertDialog.Cancel>
          <AlertDialog.Action><Button color="red" onClick={onConfirm}>{confirmLabel}</Button></AlertDialog.Action>
        </Flex>
      </AlertDialog.Content>
    </AlertDialog.Root>
  );
}
