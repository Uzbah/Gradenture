import { CSSProperties, ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Box, Button, Card, Flex, Heading, Progress, Text } from "@radix-ui/themes";
import Icon from "../components/Icon";
import { Tag } from "../components/ui";

// Public home page for logged-out visitors (App.tsx renders it at "/").
// Layout follows a Mintlify-style framed column: full-width bands separated by
// hairlines, with vertical rails on the content column. Facts only — no
// invented user counts or testimonials.

const delay = (ms: number) => ({ animationDelay: `${ms}ms` }) as CSSProperties;

const Chevron = () => <Icon name="chevron" size={16} strokeWidth={2.2} />;

export default function Landing() {
  return (
    <div className="landing">
      <header className="l-nav">
        <div className="l-wrap l-nav-inner">
          <RouterLink to="/" className="landing-brand">
            <img className="logo-mark l-logo" src="/logo.png" alt="" />
            <span>Gradenture</span>
          </RouterLink>
          <nav className="l-nav-links" aria-label="Sections">
            <a href="#features">Features</a>
            <a href="#how">How it works</a>
            <a href="#trust">Trust</a>
          </nav>
          <Flex gap="2">
            <Button asChild variant="outline" color="gray"><RouterLink to="/login">Log in</RouterLink></Button>
            <Button asChild><RouterLink to="/register">Sign up</RouterLink></Button>
          </Flex>
        </div>
      </header>

      {/* ---------------- hero ---------------- */}
      <section className="l-band">
        <div className="l-wrap l-hero">
          <div className="l-hero-copy">
            <RouterLink to="/register" className="l-chip rise">
              <span>System design sandbox</span>
              <code>20 scenarios <Chevron /></code>
            </RouterLink>
            <Heading as="h1" size={{ initial: "8", sm: "9" }} mt="5" mb="4" className="rise hero-title" style={delay(80)}>
              Walk into interviews knowing what they <span className="accent-text">really</span> ask.
            </Heading>
            <Text as="p" size="4" className="l-lede rise" style={delay(160)}>
              Real interview questions and company reviews for <strong>students</strong>,{" "}
              <strong>fresh graduates</strong> and <strong>career switchers</strong> in Pakistan.
            </Text>
            <Flex gap="3" wrap="wrap" mt="6" className="rise" style={delay(240)}>
              <Button asChild size="3"><RouterLink to="/register">Get started <Chevron /></RouterLink></Button>
              <Button asChild size="3" variant="outline" color="gray"><RouterLink to="/login">Log in</RouterLink></Button>
            </Flex>
            <p className="l-mono-note rise" style={delay(320)}>Free · No credit card · Moderated by humans</p>
          </div>
          <AppPreview />
        </div>
      </section>

      {/* ---------------- facts ---------------- */}
      <section className="l-band">
        <div className="l-wrap l-cells l-cells-3">
          {[["10", "career domains, from software to finance"],
            ["20", "system design scenarios, intern to architect"],
            ["100%", "of questions and reviews checked by a moderator"]].map(([v, l]) => (
            <div key={v} className="l-cell">
              <div className="l-fact">{v}</div>
              <Text as="p" size="2" color="gray">{l}</Text>
            </div>
          ))}
        </div>
      </section>

      {/* ---------------- features (bento) ---------------- */}
      <section className="l-band" id="features">
        <div className="l-wrap l-pad">
          <SectionTitle eyebrow="Features" lead="Everything between applied and hired."
                        rest="Six tools in one account, built around how hiring actually works here." />
          <div className="bento">
            <Bento span="wide" title="Real interview questions" body="Asked at real companies, shared by people who sat the interview.">
              <QuestionsArt />
            </Bento>
            <Bento title="Honest company reviews" body="Rounds, difficulty and outcome. Anonymous if you like.">
              <ReviewsArt />
            </Bento>
            <Bento title="Prep roadmaps" body="A checklist for your field and a preparedness score.">
              <PrepArt />
            </Bento>
            <Bento span="wide" title="System design sandbox" body="Enterprise scenarios by level, with a whiteboard to design them on.">
              <SandboxArt />
            </Bento>
            <Bento span="half" title="Opportunity tracker" body="Every application on one board, applied to offer.">
              <TrackerArt />
            </Bento>
            <Bento span="half" title="AI resume feedback" body="A score, strengths, gaps and the keywords a job expects.">
              <ResumeArt />
            </Bento>
          </div>
        </div>
      </section>

      {/* ---------------- statement ---------------- */}
      <section className="l-band" id="trust">
        <div className="l-wrap l-pad l-statement">
          <Heading size={{ initial: "7", sm: "8" }} className="l-two-tone">
            Real questions from real interviews.{" "}
            <span>Every one is checked by a moderator before anyone sees it.</span>
          </Heading>
          <Flex direction="column" gap="3" className="l-statement-side">
            {["Every question and review is moderated", "Anonymous reviews never show your name",
              "Your tracker and sandbox are private"].map((t) => (
              <Flex key={t} gap="2" align="center"><span className="tick" aria-hidden="true" /><Text size="2">{t}</Text></Flex>
            ))}
            <Box mt="2">
              <Button asChild size="3" variant="outline" color="gray"><RouterLink to="/register">Create a free account <Chevron /></RouterLink></Button>
            </Box>
          </Flex>
        </div>
      </section>

      {/* ---------------- how it works ---------------- */}
      <section className="l-band" id="how">
        <div className="l-wrap l-pad-top">
          <SectionTitle eyebrow="How it works" lead="From sign-up to offer." rest="Three steps, at your own pace." />
        </div>
        <div className="l-wrap l-cells l-cells-3 l-steps">
          {[["Create your account", "Pick your career domain, skill level and goal. It takes a minute."],
            ["Prepare with real material", "Work through your roadmap, practise real questions and design systems in the sandbox."],
            ["Apply with confidence", "Read company reviews before you interview and track every application to the offer."],
          ].map(([t, b], i) => (
            <div key={t} className="l-cell">
              <code className="l-step-num">0{i + 1}</code>
              <Heading size="4" mt="4" mb="2">{t}</Heading>
              <Text as="p" size="2" color="gray">{b}</Text>
            </div>
          ))}
        </div>
      </section>

      {/* ---------------- CTA ---------------- */}
      <section className="l-band">
        <div className="l-wrap l-pad">
          <div className="cta-band">
            <Heading size={{ initial: "7", sm: "8" }} mb="3">Your next interview starts here.</Heading>
            <Text as="p" size="4" mb="5" className="cta-sub">Create a free account and start preparing today.</Text>
            <Flex gap="3" justify="center" wrap="wrap">
              <Button asChild size="3" className="cta-dark"><RouterLink to="/register">Sign up free <Chevron /></RouterLink></Button>
              <Button asChild size="3" variant="outline" className="cta-outline"><RouterLink to="/login">Log in</RouterLink></Button>
            </Flex>
          </div>
        </div>
      </section>

      <footer className="l-wrap l-footer">
        <div>
          <RouterLink to="/" className="landing-brand">
            <img className="logo-mark l-logo" src="/logo.png" alt="" />
            <span>Gradenture</span>
          </RouterLink>
          <Text as="p" size="2" color="gray" mt="3">Interview prep for students in Pakistan and South Asia.</Text>
        </div>
        <div className="l-footer-cols">
          <div>
            <div className="l-footer-head">Product</div>
            <a href="#features">Features</a><a href="#how">How it works</a><a href="#trust">Trust</a>
          </div>
          <div>
            <div className="l-footer-head">Account</div>
            <RouterLink to="/login">Log in</RouterLink><RouterLink to="/register">Sign up</RouterLink>
          </div>
        </div>
        <Text as="p" size="1" color="gray" className="l-copy">© {new Date().getFullYear()} Gradenture</Text>
      </footer>
    </div>
  );
}

function SectionTitle({ eyebrow, lead, rest }: { eyebrow: string; lead: string; rest: string }) {
  return (
    <Box mb="6" style={{ maxWidth: 680 }}>
      <Text as="div" size="1" className="accent-text eyebrow" mb="3">{eyebrow}</Text>
      <Heading size={{ initial: "7", sm: "8" }} className="l-two-tone">{lead} <span>{rest}</span></Heading>
    </Box>
  );
}

function Bento({ span, title, body, children }: { span?: "wide" | "half"; title: string; body: string; children: ReactNode }) {
  return (
    <Card size="3" className={"bento-card" + (span ? ` bento-${span}` : "")}>
      <div className="bento-art" aria-hidden="true">{children}</div>
      <Heading size="4" mb="1">{title}</Heading>
      <Text as="p" size="2" color="gray">{body}</Text>
    </Card>
  );
}

/* ---------- small UI illustrations (static, decorative) ---------- */

function QuestionsArt() {
  return (
    <div className="art-stack">
      {[["hard", "Design a rate limiter for a public API."], ["medium", "Second highest fare per city, in SQL."], ["easy", "Tell me about a disagreement with a teammate."]].map(([d, q], i) => (
        <div key={q} className="art-row" style={{ marginLeft: i * 18 }}>
          <Tag value={d} /><span className="art-text">{q}</span><code className="art-meta">▲ {14 - i * 4}</code>
        </div>
      ))}
    </div>
  );
}

function ReviewsArt() {
  return (
    <div className="art-col">
      <div className="art-row"><Tag value="offer" /><span className="art-text">3 rounds · Medium</span></div>
      <div className="art-row"><span className="art-text">Post anonymously</span><span className="art-toggle" /></div>
    </div>
  );
}

function PrepArt() {
  return (
    <div className="art-col">
      {[["Data structures", true], ["Databases & SQL", true], ["System design", false]].map(([t, done]) => (
        <div key={t as string} className="art-check"><span className={"art-box" + (done ? " on" : "")} /><span className={done ? "art-done" : ""}>{t}</span></div>
      ))}
      <Progress value={66} size="1" mt="2" />
    </div>
  );
}

function SandboxArt() {
  return (
    <div className="art-flow">
      {["Client", "Load balancer", "Service"].map((b, i) => (
        <div key={b} className="art-node-wrap">
          <span className={"art-node" + (i === 1 ? " hot" : "")}>{b}</span>
          <span className="art-arrow" />
        </div>
      ))}
      <div className="art-node-col">
        <span className="art-node">Cache</span>
        <span className="art-node">Database</span>
      </div>
    </div>
  );
}

function TrackerArt() {
  return (
    <div className="art-kanban">
      {[["Applied", 2], ["Interview", 1], ["Offer", 1]].map(([c, n]) => (
        <div key={c as string} className="art-lane">
          <code>{c}</code>
          {Array.from({ length: n as number }, (_, i) => <span key={i} className={"art-card" + (c === "Offer" ? " hot" : "")} />)}
        </div>
      ))}
    </div>
  );
}

function ResumeArt() {
  return (
    <div className="art-col">
      <div className="art-row"><span className="art-score">8/10</span><span className="art-text">Strong projects, weak metrics</span></div>
      <div className="art-row"><code className="art-meta">missing</code><Tag>Docker</Tag><Tag>SQL</Tag><Tag>REST</Tag></div>
    </div>
  );
}

/* ---------- hero preview: a slice of the app, bleeding off the right edge ---------- */

function AppPreview() {
  const nav = [["home", "Dashboard"], ["sandbox", "Sandbox"], ["questions", "Questions"], ["reviews", "Reviews"], ["tracker", "Tracker"], ["resume", "Resume AI"]];
  return (
    <div className="l-preview rise" style={delay(200)} aria-hidden="true">
      <div className="lp-side">
        <div className="lp-brand"><img src="/logo.png" alt="" /> Gradenture</div>
        {nav.map(([icon, label], i) => (
          <div key={label} className={"lp-link" + (i === 0 ? " active" : "")}><Icon name={icon} size={14} /> {label}</div>
        ))}
      </div>
      <div className="lp-main">
        <code className="lp-eyebrow">Interview prep</code>
        <div className="lp-title">Welcome back, Hamza</div>
        <div className="lp-sub">2 of 5 roadmap topics done this week</div>
        <div className="lp-stats">
          {[["4", "Applied"], ["2", "Interviews"], ["1", "Offer"]].map(([v, l]) => (
            <div key={l} className="lp-stat"><b>{v}</b><span>{l}</span></div>
          ))}
          <div className="lp-stat hl"><b>68%</b><span>Preparedness</span></div>
        </div>
        <div className="lp-q">
          <Flex gap="2" mb="2"><Tag>Software Engineering</Tag><Tag value="hard" /></Flex>
          <div>Design a rate limiter for a public API. What breaks with three servers?</div>
        </div>
        <div className="lp-q">
          <Flex gap="2" mb="2"><Tag>Data Science</Tag><Tag value="medium" /></Flex>
          <div>Write a SQL query for the second highest fare per city.</div>
        </div>
      </div>
    </div>
  );
}
