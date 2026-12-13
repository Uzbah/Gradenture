import { FormEvent, lazy, Suspense, useState } from "react";
import { Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Button, Flex, IconButton, SegmentedControl, Text, TextArea, TextField, Tooltip } from "@radix-ui/themes";
import { api } from "./api";
import { useAuth } from "./auth";
import { Field, FormDialog, Loading, Notice } from "./components/ui";
import Icon from "./components/Icon";
import Tour from "./components/Tour";
import { ThemeToggle } from "./theme";
import { useLookups } from "./lookups";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Dashboard from "./pages/Dashboard";
// Entry pages (Landing, Login, Register, Dashboard) ship in the main bundle; every other
// page is its own chunk, fetched on first visit (Excalidraw alone is ~1 MB in Sandbox).
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const AuthCallback = lazy(() => import("./pages/AuthCallback"));
const Privacy = lazy(() => import("./pages/Legal").then((m) => ({ default: m.Privacy })));
const Terms = lazy(() => import("./pages/Legal").then((m) => ({ default: m.Terms })));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const Questions = lazy(() => import("./pages/Questions"));
const Reviews = lazy(() => import("./pages/Reviews"));
const Companies = lazy(() => import("./pages/Companies"));
const CompanyProfile = lazy(() => import("./pages/CompanyProfile"));
const Applications = lazy(() => import("./pages/Applications"));
const Resume = lazy(() => import("./pages/Resume"));
const Admin = lazy(() => import("./pages/Admin"));
const Profile = lazy(() => import("./pages/Profile"));
const Search = lazy(() => import("./pages/Search"));
const Roadmaps = lazy(() => import("./pages/Roadmaps"));
const Interview = lazy(() => import("./pages/Interview"));
const Sandbox = lazy(() => import("./pages/Sandbox"));

// `hidden` removes an item from the sidebar for everyone; its page and route still exist.
type NavItem = { to: string; end?: boolean; icon: string; label: string; hidden?: boolean };
const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  { label: "Prepare", items: [
    { to: "/", end: true, icon: "home", label: "Dashboard" },
    { to: "/roadmaps", icon: "prep", label: "Roadmaps" },
    { to: "/interview", icon: "mic", label: "Mock interview" },
    { to: "/sandbox", icon: "sandbox", label: "Sandbox" },
    { to: "/questions", icon: "questions", label: "Questions" },
    { to: "/reviews", icon: "reviews", label: "Reviews", hidden: true },
    { to: "/companies", icon: "companies", label: "Companies", hidden: true },
  ] },
  { label: "Apply", items: [
    { to: "/applications", icon: "tracker", label: "Tracker" },
    { to: "/resume", icon: "resume", label: "Resume AI" },
  ] },
  { label: "Account", items: [{ to: "/profile", icon: "profile", label: "Profile" }] },
];
const ADMIN_ITEM: NavItem = { to: "/admin", icon: "admin", label: "Admin" };

// Global question search: on every signed-in page, results at /search?q=.
function SearchBar() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const q = params.get("q") ?? "";
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const value = String(new FormData(e.currentTarget).get("q") ?? "").trim();
    navigate(`/search?q=${encodeURIComponent(value)}`); // the page explains a too-short query
  };
  return (
    <form role="search" className="page-search" onSubmit={submit}>
      {/* key: refill from the URL on navigation (e.g. back to an older query) */}
      <TextField.Root key={q} defaultValue={q} name="q" type="search" size="3"
        placeholder="Search interview questions…" aria-label="Search questions"
        maxLength={200}>
        <TextField.Slot><Icon name="search" /></TextField.Slot>
      </TextField.Root>
    </form>
  );
}

// "Feedback" in the sidebar: a suggestion or bug report to the developers, read in Admin → Feedback.
const FEEDBACK_KINDS = {
  suggestion: { label: "Suggestion", placeholder: "What would make Gradenture more useful for you?" },
  bug: { label: "Report a bug", placeholder: "What happened, and what did you expect? The steps to make it happen again help us fix it fast." },
} as const;

function FeedbackButton() {
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<keyof typeof FEEDBACK_KINDS>("suggestion");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const onOpenChange = (o: boolean) => {
    setOpen(o);
    if (o) { setSent(false); setError(""); }
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError("");
    try {
      await api("/feedback/", { method: "POST", body: { kind, message, page: pathname + search } });
      setMessage("");
      setSent(true);
    } catch (err: any) {
      setError(err.message);
    }
    setSending(false);
  };
  const tooShort = message.trim().length < 10;

  return (
    <>
      <button type="button" className="sidebar-link" onClick={() => onOpenChange(true)}>
        <Icon name="feedback" size={18} />
        <span>Feedback</span>
      </button>
      <FormDialog open={open} onOpenChange={onOpenChange} title="Send feedback to the team">
        {sent ? (
          <Flex direction="column" gap="4">
            <Notice success="Thanks! Your feedback was sent. The team reads every message." />
            <Flex justify="end"><Button onClick={() => onOpenChange(false)}>Close</Button></Flex>
          </Flex>
        ) : (
          <form onSubmit={submit}>
            <Flex direction="column" gap="4">
              <SegmentedControl.Root value={kind} onValueChange={(v) => setKind(v as keyof typeof FEEDBACK_KINDS)}
                                     aria-label="Type of feedback">
                {Object.entries(FEEDBACK_KINDS).map(([k, v]) => (
                  <SegmentedControl.Item key={k} value={k}>{v.label}</SegmentedControl.Item>
                ))}
              </SegmentedControl.Root>
              <Field label={kind === "bug" ? "What went wrong?" : "Your idea"}
                     hint={`${message.trim().length} / 2000 · We include the page you're on (${pathname}) to help us find it.`}>
                <TextArea rows={6} value={message} maxLength={2000} required
                          placeholder={FEEDBACK_KINDS[kind].placeholder}
                          onChange={(e) => setMessage(e.target.value)} />
              </Field>
              <Notice error={error} />
              <Flex gap="3" justify="end" align="center">
                {tooShort && message && <Text size="1" color="gray">At least 10 characters</Text>}
                <Button type="button" variant="soft" color="gray" onClick={() => onOpenChange(false)}>Cancel</Button>
                <Button type="submit" loading={sending} disabled={tooShort}>Send</Button>
              </Flex>
            </Flex>
          </form>
        )}
      </FormDialog>
    </>
  );
}

// The tour needs the user's field (slug) to decide whether to show the Sandbox step.
function WelcomeTour({ domainId, onEnd }: { domainId?: string; onEnd: () => void }) {
  const { domains } = useLookups();
  return <Tour field={domains.find((d) => d.id === domainId)?.slug} onEnd={onEnd} />;
}

function Layout() {
  const { user, loading, logout, refresh } = useAuth();
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const [tourDone, setTourDone] = useState(false);
  if (loading) return <Loading />;
  // Logged-out visitors get the landing page at "/", and the login page anywhere else.
  if (!user) return pathname === "/" ? <Landing /> : <Navigate to="/login" replace />;
  if (!user.onboarding_complete) return <Navigate to="/onboarding" replace />;
  const isAdmin = user.role === "admin" || user.role === "super_admin";
  const groups = NAV_GROUPS.map((g) =>
    g.label === "Account" && isAdmin ? { ...g, items: [...g.items, ADMIN_ITEM] } : g);
  // Welcome tour: once for new users, or on demand via ?tour (Profile → Take the tour again).
  // === null, not falsy: undefined means the tour_seen_at migration isn't applied, so never nag everyone.
  const showTour = params.has("tour") || (!tourDone && user.tour_seen_at === null);
  const endTour = () => {
    setTourDone(true);
    if (params.has("tour")) { params.delete("tour"); setParams(params, { replace: true }); }
    // shortcut: if this call fails the tour shows again next visit, which is harmless
    if (user.tour_seen_at === null) api("/users/me/tour-seen", { method: "POST" }).then(refresh).catch(() => {});
  };

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <img className="logo-mark" src="/logo.png" alt="" />
          <span>Gradenture</span>
        </div>
        <nav className="sidebar-nav" aria-label="Main">
          {groups.map((g) => (
            <div key={g.label} className="sidebar-group">
              <div className="sidebar-group-label">{g.label}</div>
              {g.items.filter((item) => !item.hidden).map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end}
                         className={({ isActive }) => "sidebar-link" + (isActive ? " active" : "")}>
                  <Icon name={item.icon} size={18} />
                  <span>{item.label}</span>
                </NavLink>
              ))}
              {g.label === "Account" && <FeedbackButton />}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="sidebar-user ph-no-capture">
            <div className="sidebar-user-name">{user.full_name || "Your account"}</div>
            <div className="sidebar-user-email">{user.email}</div>
          </div>
          <ThemeToggle />
          <Tooltip content="Log out">
            <IconButton variant="ghost" color="gray" onClick={logout} aria-label="Log out">
              <Icon name="logout" size={18} />
            </IconButton>
          </Tooltip>
        </div>
      </aside>
      <main className="page">
        <SearchBar />
        {/* Inside <main> so the sidebar stays put while a page chunk loads */}
        <Suspense fallback={<Loading />}><Outlet /></Suspense>
      </main>
      {showTour && <WelcomeTour domainId={user.domain_id} onEnd={endTour} />}
    </div>
  );
}

export default function App() {
  const { user } = useAuth();
  return (
    <Suspense fallback={<Loading />}>
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" /> : <Login />} />
      <Route path="/register" element={user ? <Navigate to="/" /> : <Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/auth/callback" element={<AuthCallback />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/onboarding" element={<Onboarding />} />
      <Route element={<Layout />}>
        <Route path="/" element={<Dashboard />} />
        {/* prep was merged into the dashboard; keep old links working */}
        <Route path="/prep" element={<Navigate to="/" replace />} />
        <Route path="/sandbox/:problemId?" element={<Sandbox />} />
        <Route path="/roadmaps/:slug?" element={<Roadmaps />} />
        <Route path="/interview/:sessionId?" element={<Interview />} />
        <Route path="/search" element={<Search />} />
        <Route path="/questions" element={<Questions />} />
        <Route path="/reviews" element={<Reviews />} />
        <Route path="/companies" element={<Companies />} />
        <Route path="/companies/:companyId" element={<CompanyProfile />} />
        <Route path="/applications" element={<Applications />} />
        <Route path="/resume" element={<Resume />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/admin" element={<Admin />} />
      </Route>
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
    </Suspense>
  );
}
