import { ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Flex, Heading, Text } from "@radix-ui/themes";
import { RLink } from "../components/ui";
import { ThemeToggle } from "../theme";

// Public /privacy and /terms (linked from the landing footer, the auth pages and Google's consent
// screen). Plain statements of what the app actually does; update them whenever data handling changes.
const UPDATED = "20 December 2026";

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="legal">
      <Flex justify="between" align="center" mb="7">
        <RouterLink to="/" className="landing-brand">
          <img className="logo-mark" src="/logo.svg" alt="" />
          Gradenture
        </RouterLink>
        <ThemeToggle />
      </Flex>
      <Heading as="h1" size="8" weight="light">{title}</Heading>
      <Text as="p" size="2" color="gray" mt="2" mb="6">Last updated {UPDATED}</Text>
      {children}
      <Text as="p" size="2" color="gray" mt="8">
        <RLink to="/privacy">Privacy Policy</RLink> · <RLink to="/terms">Terms of Service</RLink> · <RLink to="/">Home</RLink>
      </Text>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <Heading as="h2" size="4" mt="6" mb="2">{title}</Heading>
      {children}
    </section>
  );
}

const P = ({ children }: { children: ReactNode }) => <Text as="p" size="3" mb="3">{children}</Text>;

export function Privacy() {
  return (
    <Shell title="Privacy Policy">
      <P>
        Gradenture helps students in Pakistan and South Asia prepare for interviews and track job
        applications. This page explains what we collect, why, and what you can do about it.
      </P>

      <Section title="What we collect">
        <ul>
          <li><b>Account details:</b> your email address and password (stored by our authentication
            provider, never readable by us). If you sign in with Google, we receive your email address,
            name and profile picture from Google; we use the email address to identify your account.</li>
          <li><b>Profile:</b> the name, university, field, skill level and goal you give us during onboarding. If you take
            the optional starting test, its result: your interview plans, score and the topics you missed.</li>
          <li><b>What you add:</b> interview questions, company reviews, roadmap topics and companies you
            submit; your job applications tracker; system design drawings; feedback and bug reports.</li>
          <li><b>Progress:</b> roadmap and prep progress, and which days you were active (for your streak).</li>
          <li><b>Resumes:</b> when you use the resume analyzer, the text of your resume (and any job
            description you paste) is sent to Google's Gemini AI to produce the analysis. We do not store
            your resume file or its text.</li>
          <li><b>Mock interviews:</b> your answers, and the scores and feedback on them. Each answer is sent
            to Google's Gemini AI to be graded. We keep them so you can see your past interviews.</li>
          <li><b>Usage data:</b> pages visited, performance, errors and session recordings, through PostHog.
            Recordings hide everything you type. Analytics are linked to your account ID, not your name or email.</li>
          <li><b>Technical logs:</b> server errors, with email addresses and access tokens removed.</li>
        </ul>
      </Section>

      <Section title="How we use it">
        <P>
          To run your account and show you your own data; to publish community questions and reviews after
          a moderator approves them; to email you about your account (verification, password resets,
          moderation decisions, application deadline reminders); to find and fix problems; and to
          understand which features help students. We do not sell your data and do not show ads.
        </P>
      </Section>

      <Section title="What other people can see">
        <P>
          Questions, reviews and roadmap topics you submit become public only after a moderator approves
          them, and they are shown without your name or email. Your profile, applications tracker,
          drawings, progress and feedback are private to you (and to our administrators, who can see
          account details to moderate and support the service). Mock interview answers are private to you too.
        </P>
      </Section>

      <Section title="Services we rely on">
        <P>
          Supabase (database and sign-in), Render and Vercel (hosting), Google (Sign in with Google and
          the Gemini AI used for resume analysis, mock interviews and search), Resend (email) and PostHog (analytics).
          They process data only to provide their service to us. Some of them store data outside Pakistan.
        </P>
      </Section>

      <Section title="How long we keep it">
        <P>
          We keep your account and data while your account exists. When an account is deleted, its
          profile, applications, drawings, progress, mock interviews and feedback are deleted with it; questions, reviews
          and roadmap topics you submitted are kept, without any link to you.
        </P>
      </Section>

      <Section title="Your choices">
        <P>
          You can edit your profile and delete your applications at any time in the app. To get a copy of
          your data or have your account deleted, send us a request through the Feedback button in the app
          and we will handle it within 30 days.
        </P>
      </Section>

      <Section title="Children">
        <P>Gradenture is meant for university students and graduates, and is not intended for anyone under 16.</P>
      </Section>

      <Section title="Changes and contact">
        <P>
          If we change this policy we will update the date above, and tell you in the app or by email when
          the change matters. Questions? Use the Feedback button in the app.
        </P>
      </Section>
    </Shell>
  );
}

export function Terms() {
  return (
    <Shell title="Terms of Service">
      <P>
        By creating an account or using Gradenture you agree to these terms. If you do not agree, please
        do not use the service.
      </P>

      <Section title="Your account">
        <P>
          Give accurate details, keep your password to yourself, and tell us if you think someone else has
          used your account. You are responsible for what happens under your account.
        </P>
      </Section>

      <Section title="What you post">
        <P>
          You keep ownership of the questions, reviews and other content you submit. By submitting it you
          let us store it, edit it for clarity, and show it to other users once approved. Everything is
          moderated, and we may reject or remove content at any time.
        </P>
        <Text as="p" size="3" mb="2">Please do not post:</Text>
        <ul>
          <li>anything false, or reviews of companies you did not interview with;</li>
          <li>information you promised to keep confidential, such as questions covered by an NDA;</li>
          <li>personal details about other people, harassment, hate or spam;</li>
          <li>anything that breaks the law or someone else's rights.</li>
        </ul>
      </Section>

      <Section title="Acceptable use">
        <P>
          Do not try to break, overload or get around the security of the service, scrape it, or access
          other people's data. We may warn, suspend or close accounts that break these terms.
        </P>
      </Section>

      <Section title="No guarantees">
        <P>
          Interview questions and reviews come from other students, and roadmaps, resume feedback, mock
          interview grades and search use AI and community content; any of it can be incomplete or wrong. Use your own
          judgement. Gradenture does not guarantee interviews, offers or jobs, and is not affiliated with
          the companies listed on it. The service is provided free and "as is", and may change or be
          unavailable at times.
        </P>
      </Section>

      <Section title="Liability">
        <P>
          To the extent the law allows, we are not liable for indirect losses, or for decisions you make
          based on content in the service.
        </P>
      </Section>

      <Section title="Changes">
        <P>
          We may update these terms. We will change the date above and, for important changes, tell you in
          the app or by email. Using the service after a change means you accept the new terms.
        </P>
      </Section>

      <Section title="Contact">
        <P>Questions about these terms? Use the Feedback button in the app.</P>
      </Section>
    </Shell>
  );
}
