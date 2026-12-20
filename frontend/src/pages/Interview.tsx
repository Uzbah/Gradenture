import { FormEvent, useEffect, useState } from "react";
import { Link as RouterLink, useNavigate, useParams } from "react-router-dom";
import { Badge, Box, Button, Card, Flex, Heading, Separator, Text, TextArea } from "@radix-ui/themes";
import { api, MockOverview, MockSession, MockTurn, yourRoadmap } from "../api";
import { withPostHog } from "../analytics";
import { useAuth } from "../auth";
import { Choice, Empty, Field, Loading, Notice, PageHeader, RLink } from "../components/ui";

const MAX_ANSWER = 4000; // the API's limit

// /interview: set up a mock interview + history. /interview/:id: one question at a time, then the report.
export default function Interview() {
  const { sessionId } = useParams();
  return sessionId ? <Session key={sessionId} id={sessionId} /> : <Setup />;
}

const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function Setup() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [data, setData] = useState<MockOverview | null>(null);
  const [roadmap, setRoadmap] = useState("");
  const [company, setCompany] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ data: MockOverview }>("/mock/").then((r) => {
      setData(r.data);
      setRoadmap((yourRoadmap(r.data.roles, user) ?? r.data.roles.find((x) => x.yours) ?? r.data.roles[0])?.slug ?? "");
    }).catch((e) => setError(e.message));
  }, []);

  if (!data) return error ? <Notice error={error} /> : <Loading />;
  const role = data.roles.find((r) => r.slug === roadmap);
  const q = data.quota;

  const start = async (e: FormEvent) => {
    e.preventDefault();
    setError(""); setBusy(true);
    try {
      const r = await api<{ data: MockSession }>("/mock/sessions", {
        method: "POST", body: { roadmap, company_id: company || null },
      });
      withPostHog((ph) => ph.capture("mock_interview_started", { roadmap, with_company: !!company }));
      nav(`/interview/${r.data.id}`);
    } catch (err: any) {
      setError(err.message); setBusy(false);
    }
  };

  return (
    <Box style={{ maxWidth: 820 }}>
      <PageHeader title="Mock interview" />
      <Card size="3" mb="5">
        <Text as="p" size="2" color="gray" mb="4">
          5 questions asked in real interviews, one at a time. The AI interviewer may ask a follow-up,
          then grades every answer against the roadmap and shows a stronger answer. Feedback comes at the end, like a real interview.
        </Text>
        <form onSubmit={start}>
          <Flex gap="3" wrap="wrap">
            <Box style={{ flex: "1 1 220px" }}>
              <Field label="Role">
                <Choice value={roadmap} onChange={(v) => { setRoadmap(v); setCompany(""); }}
                        options={data.roles.map((r) => ({ value: r.slug, label: r.title + (r.yours ? " (your field)" : "") }))} />
              </Field>
            </Box>
            <Box style={{ flex: "1 1 220px" }}>
              <Field label="Company" hint={role && !role.companies.length ? "No company questions for this role yet" : undefined}>
                <Choice value={company} onChange={setCompany} all="Any company"
                        options={(role?.companies ?? []).map((c) => ({ value: c.id, label: `${c.name} (${c.count})` }))} />
              </Field>
            </Box>
          </Flex>
          <Notice error={error} />
          <Flex align="center" gap="3" wrap="wrap" mt="2">
            <Button type="submit" size="3" loading={busy} disabled={!roadmap || q.left === 0}>Start interview</Button>
            {q.limit !== null && (
              <Text size="2" color="gray">
                {q.left ? `${q.left} of ${q.limit} free interviews left this week`
                        : `No free interviews left this week${q.next_at ? ` · next one ${when(q.next_at)}` : ""}`}
              </Text>
            )}
          </Flex>
          {busy && <Text as="p" size="1" color="gray" mt="2">Picking your questions…</Text>}
        </form>
      </Card>

      <Heading size="4" mb="3">Your interviews</Heading>
      {!data.sessions.length && <Empty>No interviews yet.</Empty>}
      <Flex direction="column" gap="2">
        {data.sessions.map((s) => (
          <Card key={s.id} asChild>
            <RouterLink to={`/interview/${s.id}`} style={{ textDecoration: "none", color: "inherit" }}>
              <Flex justify="between" align="center" gap="3">
                <Box>
                  <Text as="div" weight="medium">{s.roadmap_title}{s.company ? ` · ${s.company}` : ""}</Text>
                  <Text as="div" size="1" color="gray">{when(s.created_at)}</Text>
                </Box>
                {s.status === "completed"
                  ? <Text size="5" weight="bold">{s.score}%</Text>
                  : <Badge color="amber" variant="surface">Unfinished · continue</Badge>}
              </Flex>
            </RouterLink>
          </Card>
        ))}
      </Flex>
    </Box>
  );
}

function Session({ id }: { id: string }) {
  const [s, setS] = useState<MockSession | null>(null);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ data: MockSession }>(`/mock/sessions/${id}`).then((r) => setS(r.data)).catch((e) => setError(e.message));
  }, [id]);

  if (!s) return error ? <Box><Notice error={error} /><RLink to="/interview">Back to interviews</RLink></Box> : <Loading />;

  const send = async (skipped: boolean) => {
    setError(""); setBusy(true);
    try {
      const r = await api<{ data: MockSession }>(`/mock/sessions/${id}/answer`, {
        method: "POST", body: { answer: skipped ? "" : answer, skipped },
      });
      setAnswer(""); // kept on failure, so nothing typed is lost
      setS(r.data);
      if (r.data.status === "completed") {
        withPostHog((ph) => ph.capture("mock_interview_completed", { roadmap: r.data.roadmap, score: r.data.score }));
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const cur = s.current;
  return (
    <Box style={{ maxWidth: 820 }}>
      <RLink to="/interview" size="2">← All interviews</RLink>
      <Heading size="7" mt="2" mb="1">{s.roadmap_title} interview</Heading>
      <Text as="p" size="2" color="gray" mb="5">{s.company ?? "Any company"} · {when(s.created_at)}</Text>

      {cur ? (
        <Card size="3">
          <Flex justify="between" align="center" mb="3">
            <Text size="2" color="gray" className="eyebrow">QUESTION {cur.position} OF {s.total}</Text>
            {cur.follow_up && <Badge color="violet" variant="surface">Follow-up</Badge>}
          </Flex>
          <Text as="p" size="5" weight="medium" mb="4">{cur.question}</Text>
          <form onSubmit={(e) => { e.preventDefault(); send(false); }}>
            <TextArea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={8} maxLength={MAX_ANSWER}
                      placeholder="Answer as you would out loud. English, Urdu or Roman Urdu are all fine."
                      aria-label="Your answer" disabled={busy} className="ph-no-capture" />
            <Flex justify="between" align="center" gap="3" mt="1" mb="3">
              <Text size="1" color="gray">Tip: on a phone, use the keyboard's mic to answer by voice.</Text>
              <Text size="1" color="gray">{answer.length}/{MAX_ANSWER}</Text>
            </Flex>
            <Notice error={error} />
            <Flex gap="3" align="center" wrap="wrap">
              <Button type="submit" size="3" loading={busy} disabled={answer.trim().length < 2}>Submit answer</Button>
              <Button type="button" size="3" variant="soft" color="gray" disabled={busy} onClick={() => send(true)}>
                I don't know
              </Button>
              {busy && <Text size="2" color="gray">The interviewer is reading your answer…</Text>}
            </Flex>
          </form>
        </Card>
      ) : <Report s={s} />}
    </Box>
  );
}

function Report({ s }: { s: MockSession }) {
  const r = s.report;
  const [marked, setMarked] = useState("");
  const [error, setError] = useState("");
  if (!r) return null;

  // Weak topics → "In progress" on the roadmap, so they show up as the next thing to study.
  const markWeak = async () => {
    setError("");
    try {
      await Promise.all(r.weak.map((t) => api(`/roadmaps/${s.roadmap}/progress`, {
        method: "PUT", body: { node_id: t.node_id, status: "doing" },
      })));
      setMarked("Marked as In progress on your roadmap.");
    } catch (err: any) {
      setError(err.message);
    }
  };
  const topicLink = (nodeId: string) => `/roadmaps/${s.roadmap}?topic=${encodeURIComponent(nodeId)}`;

  return (
    <>
      <Card size="3" mb="5">
        <Flex gap="6" wrap="wrap" align="center">
          <Box>
            <Text as="div" size="1" color="gray" className="eyebrow">OVERALL</Text>
            <Text as="div" size="9" weight="bold">{r.score}%</Text>
          </Box>
          <Box style={{ flex: "1 1 260px" }}>
            {!!r.strong.length && (
              <Text as="p" size="2" mb="2"><Text weight="medium">Strong: </Text>
                {r.strong.map((t) => t.title).join(", ")}</Text>
            )}
            {!!r.weak.length && (
              <Text as="p" size="2" mb="2"><Text weight="medium">Study next: </Text>
                {r.weak.map((t, i) => <span key={t.node_id}>{i > 0 && ", "}<RLink to={topicLink(t.node_id)}>{t.title}</RLink></span>)}
              </Text>
            )}
            {!r.weak.length && !r.strong.length && <Text as="p" size="2" color="gray">Scores per topic show once answers match roadmap topics.</Text>}
          </Box>
        </Flex>
        <Flex gap="3" align="center" mt="3" wrap="wrap">
          {!!r.weak.length && (marked ? <Text size="2" color="green">{marked}</Text>
                                      : <Button variant="soft" onClick={markWeak}>Add weak topics to my roadmap</Button>)}
          <Button variant="outline" color="gray" asChild><RouterLink to="/interview">New interview</RouterLink></Button>
        </Flex>
        <Notice error={error} />
      </Card>

      <Flex direction="column" gap="3">
        {s.turns.map((t) => <TurnCard key={t.id} t={t} link={t.node_id ? topicLink(t.node_id) : null} />)}
      </Flex>
    </>
  );
}

function TurnCard({ t, link }: { t: MockTurn; link: string | null }) {
  const f = t.feedback;
  return (
    <Card size="2" style={t.follow_up ? { marginLeft: 24 } : undefined}>
      <Flex justify="between" align="start" gap="3" mb="2">
        <Box>
          <Text as="div" size="1" color="gray" className="eyebrow">
            {t.follow_up ? "FOLLOW-UP" : `QUESTION ${t.position}`}{t.topic ? ` · ${t.topic.toUpperCase()}` : ""}
          </Text>
          <Text as="p" weight="medium">{t.question}</Text>
        </Box>
        <Badge size="2" color={t.score === null ? "gray" : t.score >= 7 ? "green" : t.score >= 4 ? "amber" : "red"} variant="surface">
          {t.score ?? "–"}/10
        </Badge>
      </Flex>
      <Text as="p" size="2" color="gray" mb="3" className="ph-no-capture" style={{ whiteSpace: "pre-wrap" }}>
        {t.skipped ? "You said you don't know." : t.answer}
      </Text>
      {f && (
        <>
          <Separator size="4" mb="3" />
          <Text as="p" size="1" color="gray" mb="2" className="eyebrow">
            CORRECTNESS {f.correctness} · DEPTH {f.depth} · CLARITY {f.clarity}
          </Text>
          {f.went_well && <Text as="p" size="2" mb="2"><Text weight="medium" color="green">Good: </Text>{f.went_well}</Text>}
          {!!f.missing.length && (
            <Box mb="2">
              <Text as="div" size="2" weight="medium" color="amber">Missed</Text>
              <ul style={{ margin: "4px 0 0", paddingLeft: 20 }}>
                {f.missing.map((m, i) => <li key={i}><Text size="2">{m}</Text></li>)}
              </ul>
            </Box>
          )}
          {f.better_answer && (
            <details>
              <summary><Text size="2" weight="medium">See a stronger answer</Text></summary>
              <Text as="p" size="2" mt="2">{f.better_answer}</Text>
            </details>
          )}
          {link && <Text as="p" size="2" mt="2"><RLink to={link}>Study {t.topic} on the roadmap →</RLink></Text>}
        </>
      )}
    </Card>
  );
}
