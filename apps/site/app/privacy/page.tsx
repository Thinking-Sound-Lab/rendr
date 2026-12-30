import type { Metadata } from "next";

import { JOB_FILE_DAYS, LOG_DAYS } from "../../components/facts";
import { Contact, LegalPage, OPERATOR, Section } from "../../components/legal";

export const metadata: Metadata = {
  title: "Privacy Policy · rendr",
  description: "What rendr collects, why, who processes it, how long it's kept, and how to see or delete it.",
  alternates: { canonical: "/privacy" },
};

const contents = [
  { id: "who", title: "Who we are" },
  { id: "collect", title: "What we collect" },
  { id: "not", title: "What we don't collect" },
  { id: "use", title: "How we use it" },
  { id: "processors", title: "Who processes it" },
  { id: "cookies", title: "Cookies" },
  { id: "retention", title: "How long we keep it" },
  { id: "security", title: "Security" },
  { id: "rights", title: "Your choices and rights" },
  { id: "children", title: "Children" },
  { id: "changes", title: "Changes" },
  { id: "contact", title: "Contact" },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated="December 30, 2026"
      contents={contents}
      summary={
        <p>
          In short: we keep your email, your balance and its history, your signed-in devices, and the files your agent works with, so rendr
          can run your GPU work and charge for it. We never see your card or your agent&apos;s sign-in. We don&apos;t sell your data, show you
          other companies&apos; ads, or use your files to train AI models. We may email you news about rendr, which you can stop at any time.
          Write to us to see or delete what we hold.
        </p>
      }
    >
      <Section id="who" title="1. Who we are">
        <p>
          rendr is operated by {OPERATOR} (&ldquo;we&rdquo;, &ldquo;us&rdquo;), which is responsible for the personal information described here.
          This policy covers this website, the rendr command, its MCP server and app, and the cloud GPU machines they start. Write to us at{" "}
          <Contact /> about anything in it.
        </p>
      </Section>

      <Section id="collect" title="2. What we collect">
        <ul>
          <li>
            <b>Your account.</b> Your email address, the name Google shares with us when you sign in, and where you told us you heard
            about rendr.
          </li>
          <li>
            <b>Signed-in devices.</b> For each rendr command you sign in: the name it gives itself, when it signed in and was last used, and the
            network the sign-in started from (an IPv4 address, or the first half of an IPv6 address). We keep only a one-way hash of each
            command&apos;s key, never the key itself.
          </li>
          <li>
            <b>Your balance.</b> Your balance and its history: top-ups, GPU time charged, refunds and disputes. For each top-up, its amount and
            Dodo Payments&apos; references for the checkout and the payment.
          </li>
          <li>
            <b>The 3D animation skill.</b> We use your account id to check Dodo Payments for an existing purchase before offering checkout or a download.
            If you buy the skill, we also give Dodo your email address. It collects your billing details, emails your receipt and hosts the download. The skill&apos;s files send us nothing.
          </li>
          <li>
            <b>Your GPU work.</b> The machines you start: their type, when they started and stopped, and what they cost.
          </li>
          <li>
            <b>Your files.</b> The scenes, textures, scripts, frames, videos and other files you or your agent upload, and the files your machines
            make.
          </li>
          <li>
            <b>Generated audio.</b> When you request audio, we process the narration text or sound prompt, the generated clips, word timings
            and usage records.
          </li>
          <li>
            <b>Website visits.</b> We use PostHog to count visitors and see which pages they visit, without cookies or anything stored in your
            browser. Each visit records the page, the referring site, any campaign tags in the link (such as utm_source), approximate location,
            browser and device type. We remove query strings and fragments from page URLs before sending them. PostHog tells visitors apart
            with a code made from your IP address and browser that changes every day, so it can&apos;t follow you from one day to the next.
          </li>
          <li>
            <b>How you use rendr.</b> Our servers record product usage events with your account id, email and name: when you sign up or
            sign in, tell us where you heard about rendr, choose or change a plan, buy the 3D animation skill, top up, connect an agent, start or stop a machine or request audio, and which part of rendr
            (the rendr command, the MCP server or the app) and which AI agent (such as Claude Code or Codex) made the request. We
            don&apos;t record what your scripts, prompts or files contain.
          </li>
          <li>
            <b>Technical information.</b> Like most websites, our servers and hosting providers log requests, including IP addresses and browser
            or command versions. Our sign-in provider keeps records of sign-ins.
          </li>
        </ul>
      </Section>

      <Section id="not" title="3. What we don't collect">
        <ul>
          <li>Your card or bank details. Dodo Payments collects and processes them; we never see them.</li>
          <li>
            Your sign-in to Claude, Codex or any other agent, or your conversations with it. We only receive what your agent sends rendr through
            the rendr command, such as commands, scripts and files.
          </li>
          <li>Advertising identifiers. The site uses no tracking cookies.</li>
        </ul>
      </Section>

      <Section id="use" title="4. How we use it">
        <ul>
          <li>To run rendr: sign you in, start and stop your machines, and store and return your files.</li>
          <li>To generate the audio you request, reuse completed clips and apply usage limits.</li>
          <li>To charge your balance for GPU time, add your top-ups, and handle refunds and disputes.</li>
          <li>
            To keep rendr and its customers safe: for example, a one-click sign-in approval works only from the network the sign-in came from,
            and we limit how many sign-ins one network can start.
          </li>
          <li>To understand how rendr is used, such as how many people sign up, which plans they choose and which agents they use, and to improve it.</li>
          <li>To notify you of important changes to your account or the service.</li>
          <li>
            To email you news about rendr, such as new features. Every one of these emails has a link that stops them. Before December 30,
            2026 this policy said we don&apos;t send marketing email. If you signed up while it said so, we&apos;ll first write to tell you
            about this change, and you can say no before we send you any news.
          </li>
          <li>To meet our legal, tax and accounting obligations.</li>
        </ul>
        <p>We don&apos;t sell your information, share it with advertisers, or use your files to train AI models.</p>
      </Section>

      <Section id="processors" title="5. Who processes it">
        <p>We use these providers to run rendr. Each handles your information only to provide its service to us.</p>
        <ul>
          <li>
            <b>Supabase</b>: our database and sign-in, in the United States (us-east-1).
          </li>
          <li>
            <b>Amazon Web Services</b>: the GPU machines, file storage and the server that runs them, in the United States (us-east-1).
          </li>
          <li>
            <b>ElevenLabs</b> receives the spoken text or sound prompt through rendr&apos;s account to generate requested narration,
            sound effects or instrumental music.
          </li>
          <li>
            <b>Vercel</b> hosts this website.
          </li>
          <li>
            <b>PostHog</b> receives the product usage events described above from our servers, and website visits from your browser
            through our website&apos;s address, in the United States, to show us how rendr is used.
          </li>
          <li>
            <b>Resend</b> sends our emails, by way of Japan. In the United States it keeps your email address, the emails we send you and
            whether you&apos;ve stopped our news.
          </li>
          <li>
            <b>Dodo Payments</b>: the merchant of record for payments to rendr. It handles payment, tax and receipts under its own privacy policy.
          </li>
        </ul>
        <p>
          Your information is therefore stored in the United States, and processed there except for sending email. We may also share
          information when the law requires it, or to protect rendr, our customers or the public from harm.
        </p>
      </Section>

      <Section id="cookies" title="6. Cookies">
        <p>The site uses only the cookies that keep you signed in. It sets no advertising or analytics cookies. If you
          close an offer on the home page, your browser remembers that so it isn&apos;t shown again, and tells us nothing.</p>
      </Section>

      <Section id="retention" title="7. How long we keep it">
        <ul>
          <li>We cache generated audio, word timings and audio usage records on rendr for {JOB_FILE_DAYS} days.</li>
          <li>Account information, for as long as your account is open.</li>
          <li>Balance and payment records, for as long as tax and accounting law requires, even after an account is closed.</li>
          <li>
            A render&apos;s files, {JOB_FILE_DAYS} days from when they&apos;re made. A project&apos;s files, until you remove them or close your
            account. Unfinished uploads, up to 7 days.
          </li>
          <li>Our server&apos;s logs, {LOG_DAYS} days.</li>
          <li>Your choice to stop our news, for as long as we send it, so that we don&apos;t write to you again.</li>
          <li>Records of signed-in devices and sign-ins, for as long as needed to keep accounts secure.</li>
        </ul>
      </Section>

      <Section id="security" title="8. Security">
        <ul>
          <li>Everything travels over encrypted connections (HTTPS), and our storage and database are encrypted at rest.</li>
          <li>
            Each account&apos;s files are kept in their own folder. A GPU machine gets access only to its own account&apos;s files, and accepts no
            incoming connections.
          </li>
          <li>Keys and sign-in codes are stored only as one-way hashes.</li>
        </ul>
        <p>No system is perfectly secure. If we learn of a breach that affects your information, we&apos;ll tell you as the law requires.</p>
      </Section>

      <Section id="rights" title="9. Your choices and rights">
        <ul>
          <li>
            Stop news about rendr with the link in any of those emails, or by writing to us. We&apos;ll still email you when something important
            changes in your account or the service.
          </li>
          <li>Sign out any rendr command from the dashboard&apos;s Devices tab, and remove project files with the rendr command.</li>
          <li>
            Write to us to see the information we hold about you, correct it, get a copy, or have it deleted with your account. We&apos;ll answer
            within 30 days.
          </li>
          <li>
            Depending on where you live, laws such as India&apos;s Digital Personal Data Protection Act or the EU&apos;s GDPR may give you more
            rights, including to complain to a data protection authority. Write to us first and we&apos;ll do our best to help.
          </li>
        </ul>
      </Section>

      <Section id="children" title="10. Children">
        <p>rendr is for adults. It isn&apos;t meant for anyone under 18, and we don&apos;t knowingly collect information about children.</p>
      </Section>

      <Section id="changes" title="11. Changes">
        <p>
          We may update this policy. We&apos;ll change the date at the top, and tell you by email or on the dashboard before a significant change
          takes effect.
        </p>
      </Section>

      <Section id="contact" title="12. Contact">
        <p>
          Privacy questions and requests: <Contact />.
        </p>
      </Section>
    </LegalPage>
  );
}
