import { useEffect, useMemo, useRef, useState } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import { Box, Button, Card, Flex, Grid, Heading, SegmentedControl, Text, useThemeContext } from "@radix-ui/themes";
import { convertToExcalidrawElements, Excalidraw, getSceneVersion } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { LibraryItems } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import { api, DesignProblem, DesignProblemSummary } from "../api";
import { Empty, Loading, Notice, RLink, Tag } from "../components/ui";

type Elements = readonly ExcalidrawElement[];

// One route, three views: /sandbox (list), /sandbox/practice (blank board),
// /sandbox/:problemId (scenario + board).
export default function Sandbox() {
  const { problemId } = useParams();
  if (problemId === "practice") return <Practice />;
  if (problemId) return <Problem key={problemId} id={problemId} />;
  return <ProblemList />;
}

const FILTERS = [
  { value: "all", label: "All" },
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
  { value: "expert", label: "Expert" },
];

function ProblemList() {
  const [problems, setProblems] = useState<DesignProblemSummary[] | null>(null);
  const [level, setLevel] = useState("all");
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ data: DesignProblemSummary[] }>("/sandbox/problems")
      .then((r) => setProblems(r.data))
      .catch((e) => setError(e.message));
  }, []);

  const shown = problems?.filter((p) => level === "all" || p.difficulty === level) ?? [];

  return (
    <>
      <Heading size="8" mb="2">System Design Sandbox</Heading>
      <Text as="p" color="gray" mb="5">
        Pick a scenario to read the brief and design it on the board, or practise on a problem of your own.
      </Text>

      <Flex justify="between" align="center" gap="3" wrap="wrap" mb="5">
        <Button asChild><RouterLink to="/sandbox/practice">Practice anyway</RouterLink></Button>
        <SegmentedControl.Root value={level} onValueChange={setLevel}>
          {FILTERS.map((f) => <SegmentedControl.Item key={f.value} value={f.value}>{f.label}</SegmentedControl.Item>)}
        </SegmentedControl.Root>
      </Flex>

      <Notice error={error} />
      {!problems && !error && <Loading />}
      {problems && !shown.length && <Empty>No scenarios at this level yet.</Empty>}

      <Grid columns={{ initial: "1", sm: "2", lg: "3" }} gap="3">
        {shown.map((p) => (
          <Card key={p.id} size="3" asChild>
            <RouterLink to={`/sandbox/${p.id}`}>
              <Flex direction="column" gap="2" height="100%">
                <Heading size="4">{p.title}</Heading>
                <Flex gap="2" align="center" wrap="wrap">
                  <Tag value={p.difficulty} />
                  <Text size="2" color="gray">{p.experience}</Text>
                </Flex>
                {p.updated_at && (
                  <Text size="1" color="lime" mt="auto">
                    In progress · edited {new Date(p.updated_at).toLocaleDateString()}
                  </Text>
                )}
              </Flex>
            </RouterLink>
          </Card>
        ))}
      </Grid>
    </>
  );
}

function Problem({ id }: { id: string }) {
  const [problem, setProblem] = useState<DesignProblem | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ data: DesignProblem }>(`/sandbox/problems/${id}`)
      .then((r) => setProblem(r.data))
      .catch((e) => setError(e.message));
  }, [id]);

  return (
    <>
      <RLink to="/sandbox" size="2" color="gray">← All scenarios</RLink>
      <Box mt="4">
        <Notice error={error} />
        {!problem && !error && <Loading />}
        {problem && (
          <>
            <ProblemCard problem={problem} />
            <Board
              initial={(problem.attempt?.scene.elements ?? []) as Elements}
              hint="Draw your design below. Ready-made building blocks are in the Library panel (top right)."
              save={(elements) => api(`/sandbox/attempts/${problem.id}`, { method: "PUT", body: { elements } })}
            />
          </>
        )}
      </Box>
    </>
  );
}

// ponytail: the practice board lives in this browser only (no account sync).
// Move it server-side if users want it on every device.
const PRACTICE_KEY = "sandbox-practice";
const loadPractice = (): Elements => {
  try { return JSON.parse(localStorage.getItem(PRACTICE_KEY) ?? "[]"); } catch { return []; }
};

function Practice() {
  const initial = useMemo(loadPractice, []);
  return (
    <>
      <RLink to="/sandbox" size="2" color="gray">← All scenarios</RLink>
      <Heading size="8" mt="4" mb="2">Practice board</Heading>
      <Text as="p" color="gray" mb="5">
        Design anything you like: a problem from an interview, a system you use, or your own idea.
      </Text>
      <Board
        initial={initial}
        hint="Your board is kept in this browser. Building blocks are in the Library panel (top right)."
        save={async (elements) => localStorage.setItem(PRACTICE_KEY, JSON.stringify(elements))}
      />
    </>
  );
}

function ProblemCard({ problem: p }: { problem: DesignProblem }) {
  const [showHints, setShowHints] = useState(false);
  return (
    <Card size="3" mb="4">
      <Flex gap="3" align="center" wrap="wrap" mb="2">
        <Tag value={p.difficulty} />
        <Text size="2" color="gray">Experience: {p.experience}</Text>
      </Flex>
      <Heading size="6" mb="2">{p.title}</Heading>
      <Text as="p" mb="5">{p.scenario}</Text>
      <Grid columns={{ initial: "1", md: "3" }} gap="5">
        <List title="Functional requirements" items={p.functional} />
        <List title="Non-functional requirements" items={p.non_functional} />
        <List title="Constraints" items={p.constraints} />
      </Grid>
      {p.hints.length > 0 && (
        showHints
          ? <Box mt="5"><List title="Hints" items={p.hints} /></Box>
          : <Button mt="5" size="1" variant="soft" color="gray" onClick={() => setShowHints(true)}>Show hints</Button>
      )}
    </Card>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <Box>
      <Heading size="3" mb="2">{title}</Heading>
      <ul style={{ paddingLeft: "1.1rem", margin: 0 }}>
        {items.map((s) => <li key={s}><Text size="2">{s}</Text></li>)}
      </ul>
    </Box>
  );
}

// Ready-made building blocks in Excalidraw's library panel (drag onto the board).
const BLOCKS: [string, "rectangle" | "ellipse" | "diamond", string][] = [
  ["Client", "ellipse", "#a5d8ff"],
  ["Load balancer", "diamond", "#ffec99"],
  ["API gateway", "rectangle", "#d0bfff"],
  ["Service", "rectangle", "#b2f2bb"],
  ["Worker", "rectangle", "#b2f2bb"],
  ["Database", "rectangle", "#ffc9c9"],
  ["Cache", "rectangle", "#ffd8a8"],
  ["Message queue", "rectangle", "#eebefa"],
  ["Object storage", "rectangle", "#c5f6fa"],
  ["CDN", "ellipse", "#c5f6fa"],
  ["Search index", "rectangle", "#d8f5a2"],
  ["Third-party API", "rectangle", "#e9ecef"],
];
const LIBRARY: LibraryItems = BLOCKS.map(([name, type, backgroundColor]) => ({
  id: name,
  name,
  status: "published",
  created: 0,
  elements: convertToExcalidrawElements([{
    type, x: 0, y: 0, width: 170, height: 80, backgroundColor, fillStyle: "solid",
    roundness: type === "rectangle" ? { type: 3 } : null, label: { text: name },
  }]),
}));

type SaveState = "idle" | "unsaved" | "saving" | "saved" | "error";
const SAVE_LABEL: Record<SaveState, string> = {
  idle: "Changes save automatically",
  unsaved: "Unsaved changes…",
  saving: "Saving…",
  saved: "All changes saved",
  error: "",
};

// Excalidraw board that autosaves 2.5 s after the last real edit.
function Board({ initial, hint, save }: {
  initial: Elements; hint: string; save: (elements: Elements) => Promise<unknown>;
}) {
  const { appearance } = useThemeContext(); // the board follows light / dark mode
  const [state, setState] = useState<SaveState>(initial.length ? "saved" : "idle");
  const [error, setError] = useState("");
  const version = useRef(getSceneVersion(initial));
  const pending = useRef<Elements | null>(null);
  const timer = useRef<number>();

  const flush = () => {
    const elements = pending.current;
    if (!elements) return;
    pending.current = null;
    setState("saving");
    save(elements.filter((e) => !e.isDeleted))
      .then(() => setState(pending.current ? "unsaved" : "saved"))
      .catch((e) => { setState("error"); setError(e.message); });
  };

  // Flush a pending save when leaving the page.
  useEffect(() => () => { window.clearTimeout(timer.current); flush(); }, []);

  const initialData = useMemo(() => ({ elements: initial, libraryItems: LIBRARY, scrollToContent: true }), []);

  const onChange = (elements: Elements) => {
    const v = getSceneVersion(elements);
    if (v === version.current) return; // selection/zoom/pan only
    version.current = v;
    pending.current = elements;
    setState("unsaved");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 2500);
  };

  return (
    <>
      <Flex justify="between" align="center" mb="2" gap="3" wrap="wrap">
        <Text size="2" color="gray">{hint}</Text>
        <Text size="2" color={state === "error" ? "red" : "gray"}>{state === "error" ? error : SAVE_LABEL[state]}</Text>
      </Flex>
      <div className="design-board">
        <Excalidraw theme={appearance === "light" ? "light" : "dark"} initialData={initialData} onChange={onChange} />
      </div>
    </>
  );
}
