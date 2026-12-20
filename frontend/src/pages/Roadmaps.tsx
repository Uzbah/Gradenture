import { FormEvent, useEffect, useRef, useState } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import {
  Badge, Box, Button, Card, Flex, Grid, Heading, IconButton, Progress, SegmentedControl, Text, TextArea, TextField, Tooltip,
} from "@radix-ui/themes";
import { api, Roadmap, RoadmapNode, RoadmapStatus, RoadmapSummary, safeUrl } from "../api";
import Icon from "../components/Icon";
import { Choice, Empty, Field, FormDialog, Loading, Notice, PageHeader, RLink } from "../components/ui";

// /roadmaps: every role roadmap. /roadmaps/:slug: one roadmap as a top-to-bottom graph (a numbered
// list on phones); a topic opens its dialog (summary, subtopics, resources, status, practice link).
export default function Roadmaps() {
  const { slug } = useParams();
  return slug ? <RoadmapView key={slug} slug={slug} /> : <RoadmapList />;
}

const PRIORITY = {
  must: { label: "Must know", color: "lime" },
  good: { label: "Good to know", color: "gray" },
  optional: { label: "Optional", color: "gray" },
} as const;

// Legend chips double as filters: one at a time, matching topics get a ring, the rest fade.
type Filter = RoadmapNode["priority"] | RoadmapStatus;
const LEGEND: [Filter, string][] = [
  ["must", "Must know"], ["good", "Good to know"], ["optional", "Optional"], ["doing", "In progress"], ["done", "Done"],
];

function RoadmapList() {
  const [list, setList] = useState<RoadmapSummary[] | null>(null);
  const [error, setError] = useState("");
  const load = () => {
    setError("");
    api<{ data: RoadmapSummary[] }>("/roadmaps/").then((r) => setList(r.data)).catch((e) => setError(e.message));
  };
  useEffect(load, []);

  return (
    <>
      <PageHeader title="Roadmaps" />
      <Text as="p" color="gray" mb="5">What to learn for each role, in order, with free resources and real interview questions for every topic.</Text>
      {error && <LoadError message={error} onRetry={load} />}
      {!list && !error && <Loading />}
      {list?.length === 0 && <Empty>No roadmaps yet.</Empty>}
      <Grid columns={{ initial: "1", md: "2" }} gap="4">
        {list?.map((r) => (
          <Card key={r.slug} size="3" asChild>
            <RouterLink to={`/roadmaps/${r.slug}`} className="rm-card">
              <Flex justify="between" align="center" gap="2" mb="2">
                <Heading size="5">{r.title}</Heading>
                {r.yours && <Badge variant="surface">Your field</Badge>}
              </Flex>
              <Text as="p" size="2" color="gray" mb="4">{r.description}</Text>
              <Progress value={r.score} mb="2" aria-label={`${r.title} progress`} />
              <Text size="1" color="gray">{r.done} of {r.node_count} topics done · {r.score}% ready</Text>
            </RouterLink>
          </Card>
        ))}
      </Grid>
    </>
  );
}

function RoadmapView({ slug }: { slug: string }) {
  const [roadmap, setRoadmap] = useState<Roadmap | null>(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(() => new URLSearchParams(window.location.search).get("topic"));
  const [filter, setFilter] = useState<Filter | null>(
    () => (new URLSearchParams(window.location.search).get("show") === "must" ? "must" : null)); // ?show=must: from the starting plan
  const [contributing, setContributing] = useState(false);
  const [thanks, setThanks] = useState("");

  const load = () => {
    setError("");
    api<{ data: Roadmap }>(`/roadmaps/${encodeURIComponent(slug)}`).then((r) => setRoadmap(r.data)).catch((e) => setError(e.message));
  };
  useEffect(() => { load(); }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  const setStatus = async (nodeId: string, status: RoadmapStatus | null) => {
    setError("");
    // optimistic update, then reconcile with the server's progress + score
    setRoadmap((r) => {
      if (!r) return r;
      const progress = { ...r.progress };
      if (status) progress[nodeId] = status; else delete progress[nodeId];
      return { ...r, progress };
    });
    try {
      const res = await api<{ data: Pick<Roadmap, "progress" | "score"> }>(
        `/roadmaps/${encodeURIComponent(slug)}/progress`, { method: "PUT", body: { node_id: nodeId, status } });
      setRoadmap((r) => r && { ...r, ...res.data });
    } catch (e: any) {
      setError(e.message);
      load(); // undo the optimistic change
    }
  };

  if (!roadmap) return error ? <LoadError message={error} onRetry={load} /> : <Loading />;

  const nodes = roadmap.sections.flatMap((s) => s.nodes);
  const done = nodes.filter((n) => roadmap.progress[n.id] === "done").length;
  const doing = nodes.filter((n) => roadmap.progress[n.id] === "doing").length;
  const open = nodes.find((n) => n.id === openId) ?? null;
  const label = (n: RoadmapNode) => {
    const status = roadmap.progress[n.id];
    return `${n.title}: ${PRIORITY[n.priority].label}, ${status === "done" ? "done" : status === "doing" ? "in progress" : "not started"}`;
  };
  const topic = (n: RoadmapNode) => {
    const status = roadmap.progress[n.id];
    const shown = !filter ? "" : n.priority === filter || status === filter ? " is-hit" : " is-dim";
    return (
      <button key={n.id} type="button" onClick={() => setOpenId(n.id)} aria-label={label(n)}
              className={`rm-node rm-${n.priority}${status ? ` is-${status}` : ""}${shown}`}>
        <span className="rm-mark" aria-hidden="true" />{n.title}
      </button>
    );
  };
  const branch = (list: RoadmapNode[]) =>
    list.map((n) => <li key={n.id} className={roadmap.progress[n.id] === "done" ? "done" : undefined}>{topic(n)}</li>);

  return (
    <>
      <RLink to="/roadmaps" size="2">← All roadmaps</RLink>
      <Flex justify="between" align="center" gap="3" mt="3" mb="2" wrap="wrap">
        <Heading size="8">{roadmap.title} roadmap</Heading>
        <Button variant="soft" onClick={() => { setThanks(""); setContributing(true); }}>Contribute a topic</Button>
      </Flex>
      <Text as="p" color="gray" mb="1" style={{ maxWidth: 640 }}>{roadmap.description}</Text>
      <Text as="p" size="1" color="gray" mb="5">Last reviewed {new Date(roadmap.reviewed).toLocaleDateString(undefined, { month: "long", year: "numeric" })}</Text>

      <Card size="2" mb="5">
        <Flex justify="between" align="baseline" gap="3" mb="2" wrap="wrap">
          <Text weight="medium">{roadmap.score}% ready</Text>
          <Text size="2" color="gray">{done} done · {doing} in progress · {nodes.length - done - doing} to go</Text>
        </Flex>
        <ThreadProgress value={roadmap.score} />
        <Flex gap="2" mt="3" wrap="wrap" align="center" role="group" aria-label="Highlight topics">
          {LEGEND.map(([key, text]) => {
            const isStatus = key === "doing" || key === "done";
            return (
              <button key={key} type="button" aria-pressed={filter === key}
                      onClick={() => setFilter(filter === key ? null : key)}
                      className={`rm-node rm-static rm-filter ${isStatus ? `is-${key}` : `rm-${key}`}`}>
                {isStatus && <span className="rm-mark" aria-hidden="true" />}{text}
              </button>
            );
          })}
          {filter && (
            <Tooltip content="Show all">
              <IconButton size="1" variant="ghost" color="gray" aria-label="Clear highlight, show all topics"
                          onClick={() => setFilter(null)}>
                <Icon name="x" size={16} />
              </IconButton>
            </Tooltip>
          )}
        </Flex>
      </Card>
      <Notice error={error} success={thanks} />

      {/* Wide screens: sections on a centre spine, topics branching left and right on straight lines
          (drawn in CSS, so the page just scrolls). Phones: the same sections as a numbered list. CSS shows one. */}
      <ol className="rg">
        {roadmap.sections.map((s, i) => {
          const half = Math.ceil(s.nodes.length / 2);
          const sectionDone = s.nodes.filter((n) => roadmap.progress[n.id] === "done").length;
          return (
            <li key={s.id} className="rg-row">
              <div className={"rg-hub" + (sectionDone === s.nodes.length ? " complete" : "")} title={s.intro}>
                <div className="rg-step">STEP {String(i + 1).padStart(2, "0")}</div>
                <Heading as="h2" size="4" my="1">{s.title}</Heading>
                <div className="rg-count">{sectionDone} / {s.nodes.length} done</div>
              </div>
              <ul className="rg-side rg-left">{branch(s.nodes.slice(0, half))}</ul>
              <ul className="rg-side rg-right">{branch(s.nodes.slice(half))}</ul>
            </li>
          );
        })}
      </ol>

      <ol className="rm-sections">
        {roadmap.sections.map((s) => (
          <li key={s.id} className="rm-section">
            <Heading as="h2" size="5">{s.title}</Heading>
            {s.intro && <Text as="p" size="2" color="gray" mt="1">{s.intro}</Text>}
            <div className="rm-nodes">{s.nodes.map(topic)}</div>
          </li>
        ))}
      </ol>

      {contributing && (
        <FormDialog open onOpenChange={setContributing} title="Contribute a topic">
          <ContributeForm roadmap={roadmap}
                          onDone={(msg) => { setContributing(false); setThanks(msg); }} />
        </FormDialog>
      )}

      {open && (
        <FormDialog open onOpenChange={(o) => !o && setOpenId(null)} title={open.title}>
          <NodeDetail node={open} status={roadmap.progress[open.id] ?? null}
                      onStatus={(st) => setStatus(open.id, st)} />
        </FormDialog>
      )}
    </>
  );
}

// Shown when the page's data could not load at all (a failed save keeps the page and shows a Notice instead).
function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Card size="3">
      <Flex direction="column" align="start" gap="3">
        <Heading size="4">Couldn't load this page</Heading>
        <Text size="2" color="gray">{message}</Text>
        <Button variant="soft" onClick={onRetry}>Try again</Button>
      </Flex>
    </Card>
  );
}

function NodeDetail({ node, status, onStatus }: {
  node: RoadmapNode; status: RoadmapStatus | null; onStatus: (s: RoadmapStatus | null) => void;
}) {
  const p = PRIORITY[node.priority];
  return (
    <Flex direction="column" gap="4">
      <Box>
        <Flex gap="2" mb="2">
          <Badge variant={node.priority === "optional" ? "outline" : "surface"} color={p.color}>{p.label}</Badge>
          {node.community && <Badge variant="surface" color="teal">Community</Badge>}
        </Flex>
        <Text as="p" size="3">{node.summary}</Text>
      </Box>
      {node.topics?.length ? (
        <Box>
          <Text as="div" size="1" color="gray" mb="2" className="eyebrow">Covers</Text>
          <Flex gap="2" wrap="wrap">{node.topics.map((t) => <Badge key={t} variant="surface" color="gray">{t}</Badge>)}</Flex>
        </Box>
      ) : null}
      {node.resources?.length ? (
        <Box>
          <Text as="div" size="1" color="gray" mb="2" className="eyebrow">Free resources</Text>
          <Flex direction="column" gap="1">
            {node.resources.map((r) => (
              <a key={r.url} href={safeUrl(r.url)} target="_blank" rel="noreferrer" className="rt-Text rt-r-size-2 rm-link">{r.title} ↗</a>
            ))}
          </Flex>
        </Box>
      ) : null}
      <Box>
        <Text as="div" size="1" color="gray" mb="2" className="eyebrow">Your progress</Text>
        <SegmentedControl.Root value={status ?? "todo"} aria-label="Your progress on this topic"
          onValueChange={(v) => onStatus(v === "todo" ? null : (v as RoadmapStatus))}>
          <SegmentedControl.Item value="todo">Not started</SegmentedControl.Item>
          <SegmentedControl.Item value="doing">In progress</SegmentedControl.Item>
          <SegmentedControl.Item value="done">Done</SegmentedControl.Item>
        </SegmentedControl.Root>
      </Box>
      <Flex justify="end">
        <Button asChild variant="soft">
          <RouterLink to={`/search?q=${encodeURIComponent(node.search ?? node.title)}`}>Practise interview questions</RouterLink>
        </Button>
      </Flex>
    </Flex>
  );
}

// A user proposes a topic: which step it belongs to and which topic it follows. It goes to the
// admin queue (POST /roadmaps/:slug/contributions) and appears on the graph only once approved.
function ContributeForm({ roadmap, onDone }: { roadmap: Roadmap; onDone: (message: string) => void }) {
  const [form, setForm] = useState({
    section_id: "", after_node: "", title: "", summary: "", priority: "good",
    topics: "", resource_title: "", resource_url: "",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const section = roadmap.sections.find((s) => s.id === form.section_id);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.section_id) return setError("Pick the step this topic belongs to.");
    setError(""); setBusy(true);
    try {
      const res = await api<{ message: string }>(`/roadmaps/${encodeURIComponent(roadmap.slug)}/contributions`, {
        method: "POST",
        body: {
          ...form, after_node: form.after_node || null,
          topics: form.topics.split(",").map((t) => t.trim()).filter(Boolean),
          resource_title: form.resource_title || null, resource_url: form.resource_url || null,
        },
      });
      onDone(res.message);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <Text as="p" size="2" color="gray" mb="4">
        Know something students should learn for this role? Suggest it here. An admin reviews every topic before it
        appears on the roadmap.
      </Text>
      <Notice error={error} />
      <Flex direction="column" gap="3">
        <Grid columns={{ initial: "1", sm: "2" }} gap="3">
          <Field label="Step">
            <Choice required value={form.section_id} placeholder="Pick a step"
                    onChange={(v) => setForm((f) => ({ ...f, section_id: v, after_node: "" }))}
                    options={roadmap.sections.map((s, i) => ({ value: s.id, label: `Step ${i + 1}: ${s.title}` }))} />
          </Field>
          <Field label="Place it after" hint="The topic it builds on.">
            <Choice value={form.after_node} onChange={set("after_node")} all="At the end of the step"
                    options={(section?.nodes ?? []).map((n) => ({ value: n.id, label: n.title }))} />
          </Field>
        </Grid>
        <Field label="Topic title">
          <TextField.Root value={form.title} onChange={(e) => set("title")(e.target.value)}
                          required minLength={3} maxLength={80} placeholder="e.g. Testing file uploads" />
        </Field>
        <Field label="What should students know?" hint="Write it the way you would answer it in an interview (30–1,500 characters).">
          <TextArea rows={5} value={form.summary} onChange={(e) => set("summary")(e.target.value)}
                    required minLength={30} maxLength={1500} />
        </Field>
        <Grid columns={{ initial: "1", sm: "2" }} gap="3">
          <Field label="How important is it?">
            <Choice value={form.priority} onChange={set("priority")}
                    options={(Object.keys(PRIORITY) as (keyof typeof PRIORITY)[]).map((k) => ({ value: k, label: PRIORITY[k].label }))} />
          </Field>
          <Field label="Subtopics (optional)" hint="Separate with commas, up to 8.">
            <TextField.Root value={form.topics} onChange={(e) => set("topics")(e.target.value)}
                            placeholder="e.g. File size limits, File types" />
          </Field>
        </Grid>
        <Grid columns={{ initial: "1", sm: "2" }} gap="3">
          <Field label="Free resource title (optional)">
            <TextField.Root value={form.resource_title} onChange={(e) => set("resource_title")(e.target.value)} maxLength={120} />
          </Field>
          <Field label="Free resource link (optional)">
            <TextField.Root type="url" value={form.resource_url} onChange={(e) => set("resource_url")(e.target.value)}
                            pattern="https://.*" title="An https:// link" placeholder="https://" />
          </Field>
        </Grid>
        <Flex justify="end" mt="2">
          <Button type="submit" loading={busy}>Send for review</Button>
        </Flex>
      </Flex>
    </form>
  );
}

// Readiness as a thread pulled out of a knot: a scribbled ball on the left (shrinks as the score
// rises, gone at 100%), waves coming out of it that relax, then a straight lime line to the bead
// at the score, and a faint dashed track to the end. Animates to a new value (eased), except
// under reduced motion.
const H = 48;      // svg height
const MID = H / 2;
const RMAX = 20;   // ball radius at 0%
const rand = (k: number) => { const x = Math.sin(k * 12.9898) * 43758.5453; return x - Math.floor(x); };
const f = (n: number) => n.toFixed(1);

// p = 0..1. Returns the gray tangle path, where the lime line starts, and the bead's x.
function thread(start: number, end: number, p: number) {
  const x0 = start + 2 * RMAX + (end - start - 2 * RMAX) * p;  // the bead's track starts past the full ball
  const R = RMAX * (1 - p);
  const bx = start + 2 * R;                                     // ball's right edge, where the waves leave it
  const lw = Math.min(260, (x0 - bx) * 0.6) * (1 - p);           // the wavy stretch shortens as the score rises
  if (R < 0.5) return { d: "", from: start, x0 };
  // the ball: random loops around its centre, drawn as one smooth Catmull-Rom curve
  const pts: [number, number][] = [];
  for (let k = Math.round(30 + R * 8); k >= 0; k--) {
    const r = R * (0.12 + 0.88 * rand(k)), a = k * 1.3 + 2 * Math.sin(k * 0.23);
    pts.push([start + R + R * 0.15 * Math.sin(k * 0.05) + r * Math.cos(a), MID + r * Math.sin(a)]);
  }
  pts.push([bx, MID]);
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)},${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)},${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])},${f(p2[1])}`;
  }
  // the waves: tall and tight at the ball, flat where they meet the lime line
  let th = 0;
  for (let i = 1; i <= lw; i++) {
    const s = 1 - i / lw;                                        // 1 at the ball, 0 at the lime line
    th += (2 * Math.PI) / (40 - 29 * s);
    const A = (6 + R * 0.7) * s ** 1.4;
    d += `L${f(bx + i + 0.35 * A * s * Math.cos(th))},${f(MID + A * Math.sin(th))}`;
  }
  return { d, from: bx + lw, x0 };
}

function ThreadProgress({ value }: { value: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [shown, setShown] = useState(0); // the animated value
  const from = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { from.current = value; setShown(value); return; }
    const start = performance.now(), a = from.current, ms = 900;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms), ease = 1 - (1 - t) ** 3;
      from.current = a + (value - a) * ease;
      setShown(from.current);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  const pad = 6; // room for the bead at the right end
  const { d, from: x1, x0 } = thread(0, width - pad, Math.min(1, Math.max(0, shown / 100)));
  return (
    <div ref={ref} className="thread" role="progressbar" aria-label="Roadmap progress"
         aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
      {width > 0 && (
        <svg width={width} height={H} aria-hidden="true">
          <line className="thread-track" x1={x0} y1={MID} x2={width - pad} y2={MID} />
          <path className="thread-tangle" d={d} />
          {x0 > x1 && <line className="thread-done" x1={x1} y1={MID} x2={x0} y2={MID} />}
          <circle className="thread-halo" cx={x0} cy={MID} r="7" />
          <circle className="thread-bead" cx={x0} cy={MID} r="4" />
        </svg>
      )}
    </div>
  );
}
