import { FormEvent, useEffect, useState } from "react";
import { Link as RouterLink, Navigate, useNavigate } from "react-router-dom";
import { Button, Flex, Progress, RadioCards, Strong, Text } from "@radix-ui/themes";
import { api, Evaluation as Result, EvaluationQuestion } from "../api";
import { useAuth } from "../auth";
import { AuthShell, humanize, Loading, Notice, RLink } from "../components/ui";

// Optional starting test: right after onboarding, or any time from Profile. One question at a time.
export default function Evaluation() {
  const { user, loading, refresh } = useAuth();
  const nav = useNavigate();
  const [questions, setQuestions] = useState<EvaluationQuestion[] | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [at, setAt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = !!user?.onboarding_complete;

  useEffect(() => {
    if (!ready) return;
    api<{ data: EvaluationQuestion[] }>("/users/me/evaluation").then((r) => setQuestions(r.data)).catch((e) => setError(e.message));
  }, [ready]);

  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" replace />;
  if (!ready) return <Navigate to="/onboarding" replace />;
  if (user.evaluation === undefined) return <Navigate to="/" replace />; // its migration isn't applied yet

  if (result) {
    return (
      <AuthShell title="Your starting plan">
        <StartingPlan e={result} />
        <Button asChild size="3" mt="5"><RouterLink to="/">Go to my dashboard</RouterLink></Button>
      </AuthShell>
    );
  }

  const q = questions?.[at];
  const last = !!questions && at === questions.length - 1;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!last) return setAt(at + 1);
    setError(""); setBusy(true);
    try {
      const r = await api<{ data: Result }>("/users/me/evaluation", { method: "POST", body: { answers } });
      setResult(r.data);
      refresh().catch(() => {}); // the dashboard plan and the profile's skill level
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Find your starting point">
      <Flex direction="column" gap="4">
        <Text as="p" size="2" color="gray">
          A few quick questions so we can suggest where to start. It isn't an exam, and you can skip it.
        </Text>
        <Notice error={error} />
        {!questions && !error && <Loading />}
        {questions && q && (
          <form onSubmit={submit}>
            <Flex direction="column" gap="4">
              <Text size="1" color="gray">Question {at + 1} of {questions.length}</Text>
              <Progress size="1" value={((at + 1) / questions.length) * 100} aria-label="Test progress" />
              <Text as="p" id="evaluation-question" size="4" weight="medium" aria-live="polite">{q.text}</Text>
              <RadioCards.Root key={q.id} columns="1" gap="2" aria-labelledby="evaluation-question"
                               value={answers[q.id]?.toString() ?? ""}
                               onValueChange={(v) => setAnswers({ ...answers, [q.id]: Number(v) })}>
                {q.options.map((label, i) => <RadioCards.Item key={label} value={String(i)}>{label}</RadioCards.Item>)}
              </RadioCards.Root>
              <Flex gap="3">
                {at > 0 && <Button type="button" size="3" variant="soft" color="gray" onClick={() => setAt(at - 1)}>Back</Button>}
                <Button size="3" style={{ flex: 1 }} loading={busy} disabled={answers[q.id] === undefined}>
                  {last ? "See my plan" : "Next"}
                </Button>
              </Flex>
            </Flex>
          </form>
        )}
        <Button type="button" variant="ghost" color="gray" onClick={() => nav("/")}>
          {user.evaluation ? "Cancel" : "Skip for now"}
        </Button>
      </Flex>
    </AuthShell>
  );
}

/** Where to start, from the test result. Shown at the end of the test and on the dashboard. */
export function StartingPlan({ e }: { e: Result }) {
  const roadmap = e.roadmap && `/roadmaps/${e.roadmap}`;
  const questions = { to: "/questions", label: "Read questions asked in your field" };
  // Fields without a role roadmap have no mock interview either.
  const mock = e.roadmap ? { to: "/interview", label: "Try a mock interview" } : questions;
  const first = {
    study: roadmap ? { to: roadmap, label: "Follow your roadmap" } : questions,
    technical: questions,
    explaining: mock,
    cv: { to: "/resume", label: "Check your resume with AI" },
  }[e.worry];
  const steps = [first];
  if (e.timeline === "soon" && roadmap) steps.push({ to: `${roadmap}?show=must`, label: "Interview soon: cover the must-know topics first" });
  if (e.experience === "none" && first.to !== mock.to) steps.push({ ...mock, label: e.roadmap ? "Practise once with a mock interview before the real one" : mock.label });

  return (
    <Flex direction="column" gap="3">
      {e.level && (
        <Text as="p" size="2">
          <Strong>{e.correct} of {e.total}</Strong> correct. Suggested level: <Strong>{humanize(e.level)}</Strong>.{" "}
          <Text color="gray">It's a rough guess. You can change it in your <RLink to="/profile">profile</RLink>.</Text>
        </Text>
      )}
      <Text size="2" weight="bold">Do this first</Text>
      <ul className="plan-list">
        {steps.map((s) => <li key={s.label}><RLink to={s.to} size="2">{s.label}</RLink></li>)}
      </ul>
      {e.weak.length > 0 && (
        <>
          <Text size="2" weight="bold">Topics to start with</Text>
          <ul className="plan-list">
            {e.weak.map((t) => (
              <li key={t.title}>
                <RLink size="2" to={t.roadmap ? `/roadmaps/${t.roadmap}?topic=${t.node_id}` : `/search?q=${encodeURIComponent(t.title)}`}>
                  {t.title}
                </RLink>
              </li>
            ))}
          </ul>
        </>
      )}
    </Flex>
  );
}
