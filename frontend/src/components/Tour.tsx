import { CSSProperties, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Card, Flex, Heading, Text } from "@radix-ui/themes";
import { PrepArt, QuestionsArt, ResumeArt, SandboxArt, TrackerArt } from "../pages/Landing";

// Fields whose interviews include system design, so they get the Sandbox step.
const SANDBOX_FIELDS = ["software-engineering", "data-science-ai"];

function RoadmapArt() {
  return (
    <div className="art-flow">
      {["Basics", "Core skills"].map((b, i) => (
        <div key={b} className="art-node-wrap">
          <span className="art-node a-pop" style={{ "--i": i } as CSSProperties}>{b}</span>
          <span className="art-arrow" style={{ "--i": i } as CSSProperties} />
        </div>
      ))}
      <span className="art-node a-pop hot" style={{ "--i": 2 } as CSSProperties}>Interview-ready</span>
    </div>
  );
}

// glow: what to highlight in the real app while the step shows (sidebar / bottom-bar links share these).
const STEPS = [
  { title: "Your readiness, at a glance", art: PrepArt, glow: ['.sidebar-link[href="/"]'],
    body: "Your dashboard shows how prepared you are. Tick off topics on your checklist and watch the score grow." },
  { title: "A roadmap for your field", art: RoadmapArt, glow: ['.sidebar-link[href="/roadmaps"]'],
    body: "Roadmaps break your field into the topics interviewers ask about, must-knows first, with resources for each." },
  { title: "Real interview questions", art: QuestionsArt, glow: ['.sidebar-link[href="/questions"]', ".page-search"],
    body: "Practise questions asked at real companies, or search for any topic in your own words from the bar at the top." },
  { title: "Track every application", art: TrackerArt, glow: ['.sidebar-link[href="/applications"]'],
    body: "Keep every job you apply for in one board, from applied to offer, with deadlines you won't miss." },
  { title: "Get your CV scored", art: ResumeArt, glow: ['.sidebar-link[href="/resume"]'],
    body: "Upload your resume, add a job description if you have one, and see your strengths, gaps and missing keywords." },
  { title: "Practise system design", art: SandboxArt, glow: ['.sidebar-link[href="/sandbox"]'], sandbox: true,
    body: "Sketch real design problems on a whiteboard, the way technical interviews ask for them. Your work saves as you go." },
];

/** One-time welcome walkthrough (App.tsx Layout shows it). Non-modal on purpose:
 *  a dimming overlay would hide the sidebar links each step points at. */
export default function Tour({ field, onEnd }: { field?: string; onEnd: () => void }) {
  const steps = STEPS.filter((s) => !s.sandbox || SANDBOX_FIELDS.includes(field ?? ""));
  const [i, setI] = useState(0);
  const step = steps[Math.min(i, steps.length - 1)];
  const last = i >= steps.length - 1;
  const next = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>(step.glow.join(","));
    els.forEach((el) => el.classList.add("tour-glow"));
    els[0]?.scrollIntoView({ block: "nearest", inline: "nearest" }); // the bottom bar scrolls sideways on phones
    next.current?.focus();
    return () => els.forEach((el) => el.classList.remove("tour-glow"));
  }, [step]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onEnd();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onEnd]);

  const Art = step.art;
  return (
    <Card size="3" className="tour" role="dialog" aria-modal="false" aria-labelledby="tour-title">
      {/* key: remount so the illustration replays on every step; .in starts its animations */}
      <div key={step.title} className="l-stage tour-stage in" aria-hidden="true"><Art /></div>
      <div aria-live="polite">
        <Text as="p" size="1" color="gray" mt="4" className="eyebrow">Step {i + 1} of {steps.length}</Text>
        <Heading id="tour-title" size="5" mt="1" mb="2">{step.title}</Heading>
        <Text as="p" size="2" color="gray">{step.body}</Text>
      </div>
      <Flex justify="between" align="center" mt="4" gap="2" wrap="wrap">
        <Button variant="ghost" color="gray" onClick={onEnd}>Skip tour</Button>
        <Flex gap="2" ml="auto">
          {i > 0 && <Button variant="soft" color="gray" onClick={() => setI(i - 1)}>Back</Button>}
          {last
            ? <Button ref={next} onClick={() => { onEnd(); navigate("/roadmaps"); }}>Go to my roadmap</Button>
            : <Button ref={next} onClick={() => setI(i + 1)}>Next</Button>}
        </Flex>
      </Flex>
    </Card>
  );
}
