import { CSSProperties, ReactNode, useEffect } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Box, Button, Flex, Heading, Text } from "@radix-ui/themes";
import Icon from "../components/Icon";
import { RLink, Tag } from "../components/ui";
import { device, isApp } from "../pwa";
import { ThemeToggle } from "../theme";
import { InstallQr } from "./Install";

// Public home page for logged-out visitors (App.tsx renders it at "/").
// Layout follows a Mintlify-style framed column: full-width bands separated by
// hairlines, with vertical rails on the content column. Features are
// alternating rows (copy one side, animated illustration the other) that
// animate when scrolled into view. Facts only — no invented user counts or testimonials.

const delay = (ms: number) => ({ animationDelay: `${ms}ms` }) as CSSProperties;
// stagger index for the illustration animations (read by CSS as --i)
const nth = (i: number) => ({ "--i": i }) as CSSProperties;

const Chevron = () => <Icon name="chevron" size={16} strokeWidth={2.2} />;

export default function Landing() {
  // .reveal elements fade up, and start their illustration animations, once on screen
  useEffect(() => {
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    }), { threshold: 0.2 });
    document.querySelectorAll(".landing .reveal").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <div className="landing">
      <header className="l-nav">
        <div className="l-wrap l-nav-inner">
          <RouterLink to="/" className="landing-brand">
            <img className="logo-mark l-logo" src="/logo.svg" alt="" />
            <span>Gradenture</span>
          </RouterLink>
          <nav className="l-nav-links" aria-label="Sections">
            <a href="#features">Features</a>
            <a href="#how">How it works</a>
            <a href="#trust">Trust</a>
          </nav>
          <Flex gap="2" align="center">
            <ThemeToggle />
            <Button asChild variant="outline" color="gray" className="l-nav-login"><RouterLink to="/login">Log in</RouterLink></Button>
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
          <div className="l-hero-art">
            <AppPreview />
            <div className="l-float f1" aria-hidden="true">
              <Tag value="offer" /><span>Software Engineer Intern</span>
            </div>
            <div className="l-float f2" aria-hidden="true">
              <span className="accent-text"><Icon name="up" size={14} strokeWidth={2.4} /></span>
              <b>14</b><span className="art-meta">upvotes · rate limiter question</span>
            </div>
          </div>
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

      {/* ---------------- features: alternating copy / illustration rows ---------------- */}
      <section className="l-band" id="features">
        <div className="l-wrap l-pad-top">
          <SectionTitle eyebrow="Features" lead="Everything between applied and hired."
                        rest="Six tools in one account, built around how hiring actually works here." />
        </div>
        <div className="l-wrap">
          <Feature eyebrow="Interview questions" title="Know what they'll ask before they ask it."
            body="Questions asked at real companies, shared by people who sat the interview."
            points={["Filter by company, role and difficulty", "Upvote the ones that helped you", "Search every question from any page"]}>
            <QuestionsArt />
          </Feature>
          <Feature flip eyebrow="Company reviews" title="Know the process before you walk in."
            body="Rounds, difficulty and outcome from candidates who have been there."
            points={["How many rounds, and how hard", "The outcome, offer or not", "Post anonymously if you like"]}>
            <ReviewsArt />
          </Feature>
          <Feature eyebrow="Prep roadmaps" title="A roadmap for your field, and a score to beat."
            body="A checklist of topics for your career domain, with practice questions to match."
            points={["Tick topics off as you study", "Preparedness score on your dashboard", "Practice questions for your domain"]}>
            <PrepArt />
          </Feature>
          <Feature flip eyebrow="System design sandbox" title="Design systems on a real whiteboard."
            body="Enterprise scenarios from intern to architect level, each with a board to design it on."
            points={["20 scenarios, filtered by level", "Building blocks ready to drag in", "Your board saves as you draw"]}>
            <SandboxArt />
          </Feature>
          <Feature eyebrow="Opportunity tracker" title="Every application on one board."
            body="Move each application from applied to offer and see where you stand at a glance."
            points={["One column per stage, applied to offer", "Job links kept with each application", "Private to you"]}>
            <TrackerArt />
          </Feature>
          <Feature flip eyebrow="AI resume feedback" title="Find out what your resume is missing."
            body="Upload your resume and get a score, strengths, gaps and the keywords a job expects."
            points={["A score for your resume", "Strengths and gaps, in plain words", "Keywords to add for the role"]}>
            <ResumeArt />
          </Feature>
        </div>
      </section>

      {/* ---------------- statement ---------------- */}
      <section className="l-band" id="trust">
        <div className="l-wrap l-pad l-statement reveal">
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
            <div key={t} className="l-cell reveal" style={{ transitionDelay: `${i * 120}ms` }}>
              <code className="l-step-num">0{i + 1}</code>
              <Heading size="4" mt="4" mb="2">{t}</Heading>
              <Text as="p" size="2" color="gray">{b}</Text>
            </div>
          ))}
        </div>
      </section>

      {/* ---------------- install the app (a phone can't scan its own screen: it gets a button) ---------------- */}
      {!isApp() && (
        <section className="l-band" id="app">
          <div className="l-wrap l-pad l-install reveal">
            <div>
              <Text as="div" size="1" className="accent-text eyebrow" mb="3">On your phone</Text>
              <Heading size={{ initial: "7", sm: "8" }} className="l-two-tone">
                Keep it on your home screen. <span>Android and iPhone, no app store needed.</span>
              </Heading>
            </div>
            {device() === "desktop" ? <InstallQr />
              : <Box><Button asChild size="3"><RouterLink to="/install">Get the app <Chevron /></RouterLink></Button></Box>}
          </div>
        </section>
      )}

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
            <img className="logo-mark l-logo" src="/logo.svg" alt="" />
            <span>Gradenture</span>
          </RouterLink>
          <Text as="p" size="2" color="gray" mt="3">Interview prep for students in Pakistan and South Asia.</Text>
        </div>
        <div className="l-footer-cols">
          <div>
            <div className="l-footer-head">Product</div>
            <a href="#features">Features</a><a href="#how">How it works</a><a href="#trust">Trust</a><RouterLink to="/install">Get the app</RouterLink>
          </div>
          <div>
            <div className="l-footer-head">Account</div>
            <RouterLink to="/login">Log in</RouterLink><RouterLink to="/register">Sign up</RouterLink>
          </div>
          <div>
            <div className="l-footer-head">Legal</div>
            <RouterLink to="/privacy">Privacy</RouterLink><RouterLink to="/terms">Terms</RouterLink>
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

function Feature({ flip, eyebrow, title, body, points, children }: {
  flip?: boolean; eyebrow: string; title: string; body: string; points: string[]; children: ReactNode;
}) {
  return (
    <div className={"l-feature reveal" + (flip ? " flip" : "")}>
      <div>
        <code className="l-feature-eyebrow">{eyebrow}</code>
        <Heading size={{ initial: "6", sm: "7" }} mt="3" mb="3" className="l-two-tone">{title}</Heading>
        <Text as="p" size="3" color="gray" mb="5">{body}</Text>
        <Flex direction="column" gap="3" mb="5">
          {points.map((t) => (
            <Flex key={t} gap="2" align="center"><span className="tick" aria-hidden="true" /><Text size="2">{t}</Text></Flex>
          ))}
        </Flex>
        <RLink to="/register" size="2" weight="medium">Get started <Chevron /></RLink>
      </div>
      <div className="l-stage" aria-hidden="true">{children}</div>
    </div>
  );
}

/* ---------- feature illustrations (decorative; CSS-animated once their row is .in) ---------- */

export function QuestionsArt() {
  return (
    <div className="art-stack">
      {[["hard", "Design a rate limiter for a public API."], ["medium", "Second highest fare per city, in SQL."], ["easy", "Tell me about a disagreement with a teammate."]].map(([d, q], i) => (
        <div key={q} className="art-row a-in" style={{ ...nth(i), marginLeft: i * 18 }}>
          <Tag value={d} /><span className="art-text">{q}</span>
          <code className={"art-meta" + (i === 0 ? " pulse" : "")}>▲ {14 - i * 4}</code>
        </div>
      ))}
    </div>
  );
}

function ReviewsArt() {
  return (
    <div className="art-col">
      <div className="art-row a-in" style={nth(0)}><Tag value="offer" /><span className="art-text">Software Engineer Intern · 3 rounds</span></div>
      <div className="art-row a-in" style={nth(1)}>
        <span className="art-text">Difficulty</span>
        {[0, 1, 2, 3, 4].map((i) => <span key={i} className={"art-dot" + (i < 3 ? " on" : "")} style={nth(i)} />)}
      </div>
      <div className="art-row a-in" style={nth(2)}><span className="art-text">Post anonymously</span><span className="art-toggle" /></div>
    </div>
  );
}

export function PrepArt() {
  return (
    <div className="art-col">
      {[["Data structures", true], ["Databases & SQL", true], ["System design", false]].map(([t, done], i) => (
        <div key={t as string} className="art-row" style={nth(i)}>
          <span className={"art-box" + (done ? " on" : "")} />
          <span className={"art-text" + (done ? " art-done" : "")}>{t}</span>
        </div>
      ))}
      <div className="art-progress">
        <div className="art-bar"><i /></div>
        <code className="art-meta">66% prepared</code>
      </div>
    </div>
  );
}

export function SandboxArt() {
  return (
    <div className="art-flow">
      {["Client", "Load balancer", "Service"].map((b, i) => (
        <div key={b} className="art-node-wrap">
          <span className={"art-node a-pop" + (i === 1 ? " hot" : "")} style={nth(i)}>{b}</span>
          <span className="art-arrow" style={nth(i)} />
        </div>
      ))}
      <div className="art-node-col">
        <span className="art-node a-pop" style={nth(3)}>Cache</span>
        <span className="art-node a-pop" style={nth(4)}>Database</span>
      </div>
    </div>
  );
}

export function TrackerArt() {
  // each lane starts with an empty slot; the moving card travels through those slots
  return (
    <div className="art-kanban">
      {[["Applied", 1], ["Interview", 1], ["Offer", 0]].map(([c, n]) => (
        <div key={c as string} className="art-lane">
          <code>{c}</code>
          <span className="art-slot" />
          {Array.from({ length: n as number }, (_, i) => <span key={i} className="art-card" />)}
        </div>
      ))}
      <span className="art-mover" />
    </div>
  );
}

export function ResumeArt() {
  return (
    <div className="art-resume">
      <div className="art-doc">
        {["60%", "100%", "85%", "92%", "40%", "100%", "78%", "88%", "55%"].map((w, i) => <i key={i} style={{ width: w }} />)}
        <span className="art-scan" />
      </div>
      <div className="art-col">
        <div className="art-row a-pop" style={nth(0)}><span className="art-score">8/10</span><span className="art-text">Strong projects</span></div>
        <div className="art-row a-pop" style={nth(1)}><code className="art-meta">gap</code><span className="art-text">Results lack numbers</span></div>
        <div className="art-row a-pop" style={nth(2)}>
          <code className="art-meta">missing</code><Tag>Docker</Tag><Tag>SQL</Tag>
        </div>
      </div>
    </div>
  );
}

/* ---------- hero preview: a slice of the app, bleeding off the right edge ---------- */

function AppPreview() {
  const nav = [["home", "Dashboard"], ["sandbox", "Sandbox"], ["questions", "Questions"], ["reviews", "Reviews"], ["tracker", "Tracker"], ["resume", "Resume AI"]];
  return (
    <div className="l-preview rise" style={delay(200)} aria-hidden="true">
      <div className="lp-side">
        <div className="lp-brand"><img src="/logo.svg" alt="" /> Gradenture</div>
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
