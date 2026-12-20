const BASE = import.meta.env.VITE_API_BASE_URL || "/api/v1";

export function getToken(): string | null {
  return localStorage.getItem("token");
}

// Clearing the access token (logout, dead session) clears the refresh token too.
export function setToken(token: string | null, refreshToken?: string) {
  if (token) localStorage.setItem("token", token);
  else localStorage.removeItem("token");
  if (refreshToken) localStorage.setItem("refresh_token", refreshToken);
  else if (!token) localStorage.removeItem("refresh_token");
}

// One refresh at a time: parallel 401s all wait on the same call, because
// Supabase rotates the refresh token and a second use of the old one fails.
let refreshing: Promise<boolean> | null = null;

function refreshSession(): Promise<boolean> {
  const refreshToken = localStorage.getItem("refresh_token");
  if (!refreshToken) return Promise.resolve(false);
  refreshing ??= fetch(`${BASE}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: refreshToken }),
  })
    .then(async (res) => {
      if (!res.ok) return false;
      const json = await res.json();
      setToken(json.access_token, json.refresh_token);
      return true;
    })
    .catch(() => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function extractError(body: any): string {
  if (body?.error) return body.error;
  if (body?.errors) {
    return Object.entries(body.errors as Record<string, string[]>)
      // "full_name" -> "Full name: must not be empty"
      .map(([field, msgs]) => `${field.charAt(0).toUpperCase()}${field.slice(1).replace(/_/g, " ")}: ${msgs.join(", ")}`)
      .join(". ");
  }
  return "Request failed";
}

export async function api<T = any>(
  path: string,
  opts: { method?: string; body?: any; token?: string } = {}
): Promise<T> {
  const headers: Record<string, string> = {};

  let body: BodyInit | undefined;
  if (opts.body instanceof FormData) {
    body = opts.body;
  } else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }

  const send = () => {
    const token = opts.token ?? getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch(`${BASE}${path}`, { method: opts.method ?? "GET", headers, body });
  };

  let res = await send();
  // Access tokens last ~1h: on a 401, refresh once and retry. Skipped when the
  // caller passed its own token (password-recovery link).
  if (res.status === 401 && !opts.token && getToken() && (await refreshSession())) {
    res = await send();
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && getToken()) {
      setToken(null);
      window.location.href = "/login";
    }
    // 5xx bodies are a bare "Internal server error": say what the user can do instead.
    throw new ApiError(res.status, res.status >= 500
      ? "Something went wrong on our side. Please try again in a moment."
      : extractError(json));
  }
  return json as T;
}

// For user-supplied links rendered as <a href>. The API now only accepts
// http(s), but rows saved before that may hold javascript: URLs, which
// React 18 still renders (and runs on click).
export function safeUrl(url?: string | null): string | undefined {
  return url && /^https?:\/\//i.test(url) ? url : undefined;
}

// --- shared types matching the backend ---
export interface Domain { id: string; name: string; slug: string }
export interface Company {
  id: string; name: string; slug: string; website?: string; industry?: string;
  logo_url?: string; status?: "pending" | "approved";
}
export interface User {
  id: string; email: string; role: "user" | "admin" | "super_admin"; full_name?: string | null;
  domain_id?: string; skill_level?: string; goal?: string; university?: string;
  onboarding_complete: boolean; suspended_at?: string | null;
  tour_seen_at?: string | null; // null = the welcome tour still shows
  evaluation?: Evaluation | null; // null = starting test not taken
}
// Starting test (GET/POST /users/me/evaluation). Answers are graded by the API.
export interface EvaluationQuestion { id: string; text: string; options: string[] }
export interface Evaluation {
  domain_id: string; // the field it was taken for; ignored once the user changes field
  timeline: "soon" | "months" | "none"; experience: "none" | "few" | "many";
  worry: "study" | "technical" | "explaining" | "cv";
  roadmap: string | null; // role roadmap to open by default
  correct: number; total: number; level: string | null; // level null = no knowledge check for the field
  weak: { title: string; roadmap: string | null; node_id: string | null }[];
}
export interface Flag {
  id: string; content_type: "question" | "review"; content_id: string;
  reason: string; status: string; created_at: string;
  content?: (Question & Review) | null;
}
export interface Question {
  id: string; domain_id: string; company_id: string; role_title: string;
  question_text: string; question_type: string; difficulty: string;
  asked_date: string; notes?: string; upvotes: number; status: string;
  created_at: string; submitted_by?: string; admin_note?: string;
}
export interface BankQuestion {
  id: string; domain_id: string; company_id?: string | null; role_title: string;
  question_text: string; question_type: string; difficulty?: string | null;
}
export type QuestionSource = "community" | "bank";
// GET /search/ — community (approved) + bank questions, best match first.
export interface SearchHit {
  source: QuestionSource; id: string; domain_id: string; company_id: string | null;
  role_title: string; question_text: string; question_type: string;
  difficulty: string | null; upvotes: number | null; score: number;
}
// GET /admin/questions/:id/similar — likely duplicates (similarity 0–1).
export interface SimilarQuestion {
  source: QuestionSource; id: string; status: string; question_text: string;
  company_id: string | null; similarity: number;
}
export interface Review {
  id: string; company_id: string; domain_id?: string; role_title: string;
  review_text: string; interview_date: string; difficulty?: string;
  outcome?: string; status: string; created_at: string; submitted_by?: string;
  admin_note?: string;
}
export interface MySubmissions {
  questions: (Question & { notes?: string | null })[];
  reviews: Review[];
}
export interface Application {
  id: string; company_name: string; role_title: string;
  status: "applied" | "interview" | "offer" | "rejected" | "closed";
  applied_date?: string; deadline?: string; job_url?: string; notes?: string;
}
export interface DesignProblem {
  id: string; title: string; difficulty: "easy" | "medium" | "hard" | "expert";
  experience: string; scenario: string; functional: string[];
  non_functional: string[]; constraints: string[]; hints: string[];
  attempt: { scene: { elements: unknown[] }; updated_at: string } | null;
}
export interface DesignProblemSummary {
  id: string; title: string; difficulty: DesignProblem["difficulty"];
  experience: string; updated_at: string | null;
}
export interface CompanyManager {
  user_id: string; created_at: string; users?: { email: string } | null;
}
export interface CompanyEdit {
  id: string; company_id: string; requested_by: string;
  changes: Record<string, string>; status: string; created_at: string;
  companies?: { name: string } | null;
}

// Role roadmaps (GET /roadmaps/, /roadmaps/:slug). Content comes from backend/src/roadmaps/*.json.
export type RoadmapStatus = "doing" | "done";
export interface RoadmapSummary {
  slug: string; title: string; description: string;
  node_count: number; done: number; score: number;
  yours: boolean; // in the user's career domain
  specialization: boolean; // a narrower role: never the default unless the user picked it
}
/** The roadmap to open by default: the role picked in the starting test, else the field's main one. */
export const yourRoadmap = <T extends { slug: string; yours: boolean; specialization: boolean }>(list: T[], user: User | null) =>
  list.find((r) => r.yours && r.slug === user?.evaluation?.roadmap) ?? list.find((r) => r.yours && !r.specialization);
export interface RoadmapNode {
  id: string; title: string; priority: "must" | "good" | "optional"; summary: string;
  topics?: string[];
  resources?: { title: string; url: string }[];
  search?: string; // query for "Practise questions"; defaults to the title
  community?: boolean; // an approved user contribution, not part of the reviewed file
}
// A pending user-proposed roadmap topic, as the admin queue sees it.
export interface RoadmapContribution {
  id: string; roadmap: string; section_id: string; after_node: string | null;
  title: string; summary: string; priority: RoadmapNode["priority"]; topics: string[];
  resource_title: string | null; resource_url: string | null; created_at: string;
  roadmap_title: string; section_title: string; after_title: string | null;
}
export interface Roadmap {
  slug: string; title: string; description: string; reviewed: string;
  sections: { id: string; title: string; intro?: string; nodes: RoadmapNode[] }[];
  progress: Record<string, RoadmapStatus>; // node id → status; missing = not started
  score: number;
}

// Backend warnings/errors grouped by fingerprint (GET/PATCH /admin/issues).
export interface PlatformIssue {
  id: string; level: "warning" | "error"; source: string; message: string;
  detail: string | null; count: number; status: "open" | "resolved";
  first_seen: string; last_seen: string; resolved_at: string | null;
}
// GET /admin/health — checks for problems that never log an error.
export interface HealthCheck { key: string; label: string; ok: boolean; detail: string }

// GET /users/me/streak — days counted in Pakistan time; week = Monday..Sunday of this week.
export interface Streak { current: number; best: number; active_today: boolean; week: boolean[]; today_index: number }

// Feedback to the developers (POST /feedback/; admins: GET/PATCH /admin/feedback).
export interface Feedback {
  id: string; kind: "suggestion" | "bug"; message: string; page: string | null;
  status: "open" | "resolved"; created_at: string; user_id: string;
  users: { email: string; full_name: string | null } | null;
}

// Mock interviews (/mock). Feedback, turns and report are only filled once status is "completed".
export interface MockQuota { limit: number | null; used: number; left: number | null; next_at: string | null }
export interface MockOverview {
  roles: { slug: string; title: string; yours: boolean; specialization: boolean; companies: { id: string; name: string; count: number }[] }[];
  quota: MockQuota;
  sessions: { id: string; roadmap: string; roadmap_title: string; company: string | null;
              status: "in_progress" | "completed"; score: number | null; created_at: string }[];
}
export interface MockFeedback {
  correctness: number; depth: number; clarity: number; went_well: string; missing: string[]; better_answer: string;
}
export interface MockTurn {
  id: string; position: number; follow_up: boolean; question: string; answer: string | null; skipped: boolean;
  score: number | null; feedback: MockFeedback | null; node_id: string | null; topic: string | null;
}
export interface MockTopicScore { node_id: string; title: string; score: number }
export interface MockSession {
  id: string; roadmap: string; roadmap_title: string; company: string | null;
  status: "in_progress" | "completed"; score: number | null; created_at: string; total: number;
  current: { id: string; position: number; follow_up: boolean; question: string } | null;
  turns: MockTurn[];
  report: { score: number; strong: MockTopicScore[]; weak: MockTopicScore[] } | null;
}
