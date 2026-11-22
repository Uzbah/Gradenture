import { FormEvent, lazy, Suspense } from "react";
import { Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { IconButton, TextField, Tooltip } from "@radix-ui/themes";
import { useAuth } from "./auth";
import { Loading } from "./components/ui";
import Icon from "./components/Icon";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Register from "./pages/Register";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Onboarding from "./pages/Onboarding";
import Dashboard from "./pages/Dashboard";
import Questions from "./pages/Questions";
import Reviews from "./pages/Reviews";
import Companies from "./pages/Companies";
import CompanyProfile from "./pages/CompanyProfile";
import Applications from "./pages/Applications";
import Resume from "./pages/Resume";
import Admin from "./pages/Admin";
import Profile from "./pages/Profile";
import Search from "./pages/Search";
// Excalidraw is ~1 MB: only downloaded when the sandbox is opened.
const Sandbox = lazy(() => import("./pages/Sandbox"));

// `hidden` removes an item from the sidebar for everyone; its page and route still exist.
type NavItem = { to: string; end?: boolean; icon: string; label: string; hidden?: boolean };
const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  { label: "Prepare", items: [
    { to: "/", end: true, icon: "home", label: "Dashboard" },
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

function Layout() {
  const { user, loading, logout } = useAuth();
  const { pathname } = useLocation();
  if (loading) return <Loading />;
  // Logged-out visitors get the landing page at "/", and the login page anywhere else.
  if (!user) return pathname === "/" ? <Landing /> : <Navigate to="/login" replace />;
  if (!user.onboarding_complete) return <Navigate to="/onboarding" replace />;
  const isAdmin = user.role === "admin" || user.role === "super_admin";
  const groups = NAV_GROUPS.map((g) =>
    g.label === "Account" && isAdmin ? { ...g, items: [...g.items, ADMIN_ITEM] } : g);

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
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="sidebar-user">
            <div className="sidebar-user-name">{user.full_name || "Your account"}</div>
            <div className="sidebar-user-email">{user.email}</div>
          </div>
          <Tooltip content="Log out">
            <IconButton variant="ghost" color="gray" onClick={logout} aria-label="Log out">
              <Icon name="logout" size={18} />
            </IconButton>
          </Tooltip>
        </div>
      </aside>
      <main className="page">
        <SearchBar />
        <Outlet />
      </main>
    </div>
  );
}

export default function App() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" /> : <Login />} />
      <Route path="/register" element={user ? <Navigate to="/" /> : <Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/onboarding" element={<Onboarding />} />
      <Route element={<Layout />}>
        <Route path="/" element={<Dashboard />} />
        {/* prep was merged into the dashboard; keep old links working */}
        <Route path="/prep" element={<Navigate to="/" replace />} />
        <Route path="/sandbox/:problemId?" element={<Suspense fallback={<Loading />}><Sandbox /></Suspense>} />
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
  );
}
