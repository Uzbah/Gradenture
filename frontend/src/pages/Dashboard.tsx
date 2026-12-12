import { FormEvent, useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Badge, Box, Button, Card, Flex, Grid, Heading, IconButton, Text, TextField } from "@radix-ui/themes";
import { api, Application, BankQuestion, Question, RoadmapSummary, Streak } from "../api";
import { useAuth } from "../auth";
import Icon from "../components/Icon";
import { CheckField, ConfirmDialog, Empty, Notice, RLink, Stat, Tag } from "../components/ui";
import { useLookups } from "../lookups";

const ACTIONS = [
  { to: "/questions", label: "Submit a question" },
  { to: "/reviews", label: "Write a review" },
  { to: "/applications", label: "Track an application" },
  { to: "/resume", label: "Analyze my resume" },
];

interface PrepData {
  domain_id: string;
  // custom = added by this user (not one of the domain's default topics)
  topics: { topic: string; completed: boolean; custom: boolean }[];
  score: number;
  customized: boolean; // user has added or removed topics, so "reset" applies
}

const PRACTICE_PREVIEW = 5;

export default function Dashboard() {
  const { user } = useAuth();
  const { companyName } = useLookups();
  const [apps, setApps] = useState<Application[]>([]);
  const [questionCount, setQuestionCount] = useState<number | null>(null);
  const [recent, setRecent] = useState<Question[]>([]);
  const [prep, setPrep] = useState<PrepData | null>(null);
  const [prepError, setPrepError] = useState("");
  const [bank, setBank] = useState<BankQuestion[]>([]);
  const [showAllBank, setShowAllBank] = useState(false);
  const [roadmap, setRoadmap] = useState<RoadmapSummary | null>(null); // full role roadmap for the user's field, if one exists
  const [streak, setStreak] = useState<Streak | null>(null); // stays null on error: the card just doesn't show
  const loadStreak = () => api<{ data: Streak }>("/users/me/streak").then((r) => setStreak(r.data)).catch(() => {});

  useEffect(() => {
    api<{ data: RoadmapSummary[] }>("/roadmaps/").then((r) => setRoadmap(r.data.find((m) => m.yours) ?? null)).catch(() => {});
    api<{ data: Application[] }>("/applications/?limit=50").then((r) => setApps(r.data)).catch(() => {});
    api<{ data: Question[]; count: number }>("/questions/?limit=5")
      .then((r) => { setRecent(r.data); setQuestionCount(r.count); })
      .catch(() => {});
    api<{ data: PrepData }>("/prep/").then((r) => setPrep(r.data)).catch((e) => setPrepError(e.message));
    loadStreak();
  }, []);

  // ponytail: first 50 only (API cap); add paging when a domain outgrows it
  useEffect(() => {
    if (!prep?.domain_id) return;
    api<{ data: BankQuestion[] }>(`/prep/questions?domain_id=${prep.domain_id}&limit=50`)
      .then((r) => setBank(r.data)).catch(() => {});
  }, [prep?.domain_id]);

  // Every roadmap call returns the whole updated roadmap; reconcile from it.
  const prepCall = async (path: string, opts: { method: string; body?: object }) => {
    setPrepError("");
    try {
      setPrep((await api<{ data: PrepData }>(path, opts)).data);
      if (streak && !streak.active_today) loadStreak(); // that change made today count
      return true;
    } catch (err: any) {
      setPrepError(err.message);
      return false;
    }
  };

  const toggle = (topic: string, completed: boolean) => {
    // optimistic update
    setPrep((d) => d && { ...d, topics: d.topics.map((t) => (t.topic === topic ? { ...t, completed } : t)) });
    prepCall("/prep/", { method: "PATCH", body: { topic, completed } });
  };

  const [newTopic, setNewTopic] = useState("");
  const [adding, setAdding] = useState(false);
  const addTopic = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTopic.trim()) return;
    setAdding(true);
    if (await prepCall("/prep/topics", { method: "POST", body: { topic: newTopic } })) setNewTopic("");
    setAdding(false);
  };

  const removeTopic = (topic: string) => {
    setPrep((d) => d && { ...d, topics: d.topics.filter((t) => t.topic !== topic) });
    prepCall(`/prep/topics?topic=${encodeURIComponent(topic)}`, { method: "DELETE" });
  };

  const count = (s: string) => apps.filter((a) => a.status === s).length;
  const done = prep?.topics.filter((t) => t.completed).length ?? 0;
  const shownBank = showAllBank ? bank : bank.slice(0, PRACTICE_PREVIEW);

  return (
    <>
      {/* users who onboarded before names existed get a plain greeting */}
      <Heading size="8" mb="5">Welcome back{user?.full_name ? `, ${user.full_name.split(" ")[0]}` : ""}</Heading>
      <Grid columns={{ initial: "2", sm: "3", md: "5" }} gap="3" mb="5">
        <Stat value={count("applied")} label="Applied" color="blue" />
        <Stat value={count("interview")} label="Interviews" color="violet" />
        <Stat value={count("offer")} label="Offers" color="green" />
        <Stat value={questionCount ?? "—"} label="Community questions" color="teal" />
        <Stat highlight value={prep ? `${prep.score}%` : "—"} label="Preparedness" />
      </Grid>

      <Grid columns={{ initial: "1", md: "2" }} gap="4" mb="4">
        <Card size="3">
          <Heading size="5" mb="3">Interview prep</Heading>
          {roadmap && (
            <Flex align="center" justify="between" gap="3" mb="4" p="3" className="roadmap-cta">
              <Box>
                <Text as="div" size="2" weight="medium">{roadmap.title} roadmap</Text>
                <Text size="1" color="gray">{roadmap.node_count} topics with free resources · {roadmap.score}% ready</Text>
              </Box>
              <Button asChild size="1"><RouterLink to={`/roadmaps/${roadmap.slug}`}>Open</RouterLink></Button>
            </Flex>
          )}
          <Notice error={prepError} />
          {prep && (
            <>
              <Flex gap="4" align="center" mb="4">
                <ProgressRing score={prep.score} size={96} />
                <Text size="2" color="gray">
                  {done} of {prep.topics.length} roadmap topics studied in your domain.
                  {prep.score === 100 ? " You're interview-ready!" : " Check off topics as you study them."}
                </Text>
              </Flex>
              {prep.topics.length === 0 && <Empty>Your roadmap is empty. Add the topics you want to study below.</Empty>}
              <div className="divided">
                {prep.topics.map((t) => (
                  <Flex key={t.topic} py="2" align="center" justify="between" gap="2" className="topic-row">
                    <CheckField checked={t.completed} onChange={(v) => toggle(t.topic, v)}>
                      <Text color={t.completed ? "gray" : undefined}
                            style={{ textDecoration: t.completed ? "line-through" : undefined }}>
                        {t.topic}
                      </Text>
                      {t.custom && <Badge variant="surface" size="1">Yours</Badge>}
                    </CheckField>
                    <IconButton size="1" variant="ghost" color="gray" className="topic-remove"
                                aria-label={`Remove "${t.topic}" from your roadmap`}
                                onClick={() => removeTopic(t.topic)}>
                      <Icon name="x" size={14} />
                    </IconButton>
                  </Flex>
                ))}
              </div>
              <form onSubmit={addTopic}>
                <Flex gap="2" mt="3">
                  <TextField.Root style={{ flex: 1 }} value={newTopic} maxLength={80}
                                  onChange={(e) => setNewTopic(e.target.value)}
                                  placeholder="Add a topic, e.g. Docker basics" aria-label="New roadmap topic" />
                  <Button type="submit" variant="soft" loading={adding} disabled={!newTopic.trim()}>Add</Button>
                </Flex>
              </form>
              {prep.customized && (
                <ConfirmDialog
                  title="Reset your roadmap?"
                  description="Removed default topics come back, and the topics you added are deleted along with their progress."
                  confirmLabel="Reset"
                  onConfirm={() => prepCall("/prep/topics/reset", { method: "POST" })}
                  trigger={<Button mt="3" size="1" variant="ghost" color="gray">Reset to default roadmap</Button>}
                />
              )}
            </>
          )}
        </Card>

        <Flex direction="column" gap="4">
          {streak && <StreakCard s={streak} />}
          <Card size="3">
            <Heading size="5" mb="3">Latest interview questions</Heading>
            {recent.length === 0 && (
              <Empty>No approved questions yet. <RLink to="/questions">Be the first to submit one</RLink>.</Empty>
            )}
            <Flex direction="column" gap="3">
              {recent.map((q) => (
                <Flex key={q.id} gap="2" align="start">
                  <Tag value={q.difficulty} />
                  <Text size="2">
                    {q.question_text.slice(0, 120)}{q.question_text.length > 120 ? "…" : ""}
                    <Text color="gray"> — {q.role_title}</Text>
                  </Text>
                </Flex>
              ))}
            </Flex>
            <Box mt="4"><RLink to="/questions" size="2">Browse all questions →</RLink></Box>
          </Card>
          <Card size="3">
            <Heading size="5" mb="3">Quick actions</Heading>
            <Flex gap="3" wrap="wrap">
              {ACTIONS.map((a) => (
                <Button key={a.to} asChild variant="soft">
                  <RouterLink to={a.to}>{a.label}</RouterLink>
                </Button>
              ))}
            </Flex>
          </Card>
        </Flex>
      </Grid>

      <Card size="3" mb="4">
        <Heading size="5" mb="2">Practice questions for your domain ({bank.length})</Heading>
        {bank.length === 0 && <Empty>No practice questions for your domain yet.</Empty>}
        <div className="divided">
          {shownBank.map((q) => (
            <Box key={q.id} py="3">
              <Flex gap="2" align="center" wrap="wrap" mb="1">
                {q.company_id && <Tag>{companyName(q.company_id)}</Tag>}
                {q.question_type !== "technical" && <Tag value={q.question_type} />}
                <Text size="1" color="gray">{q.role_title}</Text>
              </Flex>
              <Text as="p" size="2">{q.question_text}</Text>
            </Box>
          ))}
        </div>
        {bank.length > PRACTICE_PREVIEW && (
          <Button mt="3" size="1" variant="soft" color="gray" onClick={() => setShowAllBank((v) => !v)}>
            {showAllBank ? "Show fewer" : `Show all ${bank.length}`}
          </Button>
        )}
      </Card>
    </>
  );
}

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// A day counts when the user does anything in the app (see backend activity_service).
function StreakCard({ s }: { s: Streak }) {
  const plural = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
  const message = s.active_today
    ? `Done for today. Come back tomorrow for day ${s.current + 1}.`
    : s.current > 0
      ? `Do one thing today to keep your ${s.current}-day streak.`
      : "Tick off a topic, practise a question or track an application to start a streak.";
  return (
    <Card size="3">
      <Flex justify="between" align="center" mb="4">
        <Heading size="5">Your streak</Heading>
        <Text size="1" color="gray" className="eyebrow">Best {plural(s.best)}</Text>
      </Flex>
      <Flex align="center" gap="3" mb="4">
        <span className={"streak-flame" + (s.active_today ? " lit" : "")}><Icon name="flame" size={30} /></span>
        <Box>
          <Text as="div" size="8" weight="bold" style={{ lineHeight: 1 }}>{s.current}</Text>
          <Text size="2" color="gray">{s.current === 1 ? "day" : "days"} in a row</Text>
        </Box>
      </Flex>
      <div className="streak-week" role="list" aria-label="This week">
        {s.week.map((on, i) => (
          <span key={i} role="listitem"
                className={"streak-day" + (on ? " on" : "") + (i === s.today_index ? " today" : "") + (i > s.today_index ? " later" : "")}
                aria-label={`${DAYS[i]}${i === s.today_index ? " (today)" : ""}: ${on ? "active" : i > s.today_index ? "to come" : "no activity"}`}>
            {DAYS[i][0]}
          </span>
        ))}
      </div>
      <Text as="p" size="2" color="gray" mt="3">{message}</Text>
    </Card>
  );
}

function ProgressRing({ score, size = 120 }: { score: number; size?: number }) {
  const stroke = 10;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} role="img" aria-label={`Preparedness ${score}%`} style={{ flexShrink: 0 }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--gray-a4)" strokeWidth={stroke} />
      <circle
        cx={size / 2} cy={size / 2} r={r} fill="none"
        stroke="var(--accent-9)" strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={circ} strokeDashoffset={circ * (1 - score / 100)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: "stroke-dashoffset 0.4s" }}
      />
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central"
        fontSize={size / 4.5} fontWeight="700" fill="var(--gray-12)">
        {score}%
      </text>
    </svg>
  );
}
