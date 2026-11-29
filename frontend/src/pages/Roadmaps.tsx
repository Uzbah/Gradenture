import { useEffect, useState } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import { Badge, Box, Button, Card, Flex, Grid, Heading, Progress, SegmentedControl, Text } from "@radix-ui/themes";
import { api, Roadmap, RoadmapNode, RoadmapStatus, RoadmapSummary, safeUrl } from "../api";
import { Empty, FormDialog, Loading, Notice, PageHeader, RLink } from "../components/ui";

// /roadmaps: every role roadmap. /roadmaps/:slug: one roadmap as sections of topic chips;
// a chip opens the topic (summary, subtopics, resources, status, practice link).
export default function Roadmaps() {
  const { slug } = useParams();
  return slug ? <RoadmapView key={slug} slug={slug} /> : <RoadmapList />;
}

const PRIORITY = {
  must: { label: "Must know", color: "lime" },
  good: { label: "Good to know", color: "gray" },
  optional: { label: "Optional", color: "gray" },
} as const;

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
  const [openId, setOpenId] = useState<string | null>(null);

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

  return (
    <>
      <RLink to="/roadmaps" size="2">← All roadmaps</RLink>
      <Heading size="8" mt="3" mb="2">{roadmap.title} roadmap</Heading>
      <Text as="p" color="gray" mb="1" style={{ maxWidth: 640 }}>{roadmap.description}</Text>
      <Text as="p" size="1" color="gray" mb="5">Last reviewed {new Date(roadmap.reviewed).toLocaleDateString(undefined, { month: "long", year: "numeric" })}</Text>

      <Card size="2" mb="5">
        <Flex justify="between" align="baseline" gap="3" mb="2" wrap="wrap">
          <Text weight="medium">{roadmap.score}% ready</Text>
          <Text size="2" color="gray">{done} done · {doing} in progress · {nodes.length - done - doing} to go</Text>
        </Flex>
        <Progress value={roadmap.score} aria-label="Roadmap progress" />
        <Flex gap="2" mt="3" wrap="wrap" aria-label="Legend">
          <span className="rm-node rm-static rm-must">Must know</span>
          <span className="rm-node rm-static rm-good">Good to know</span>
          <span className="rm-node rm-static rm-optional">Optional</span>
          <span className="rm-node rm-static is-doing"><span className="rm-mark" />In progress</span>
          <span className="rm-node rm-static is-done"><span className="rm-mark" />Done</span>
        </Flex>
      </Card>
      <Notice error={error} />

      <ol className="rm-sections">
        {roadmap.sections.map((s) => (
          <li key={s.id} className="rm-section">
            <Heading as="h2" size="5">{s.title}</Heading>
            {s.intro && <Text as="p" size="2" color="gray" mt="1">{s.intro}</Text>}
            <div className="rm-nodes">
              {s.nodes.map((n) => {
                const status = roadmap.progress[n.id];
                return (
                  <button key={n.id} type="button" onClick={() => setOpenId(n.id)}
                          className={`rm-node rm-${n.priority}${status ? ` is-${status}` : ""}`}
                          aria-label={`${n.title}: ${PRIORITY[n.priority].label}, ${status === "done" ? "done" : status === "doing" ? "in progress" : "not started"}`}>
                    <span className="rm-mark" aria-hidden="true" />{n.title}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ol>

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
        <Badge variant={node.priority === "optional" ? "outline" : "surface"} color={p.color} mb="2">{p.label}</Badge>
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
