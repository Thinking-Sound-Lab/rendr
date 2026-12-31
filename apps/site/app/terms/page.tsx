import { MAX_TOP_UP_CENTS, MIN_BALANCE_TO_START_MICROS, MIN_TOP_UP_CENTS } from "@rendr/core/account";
import type { Metadata } from "next";

import { DOWNLOAD_GB_PER_DAY, IDLE_MINUTES, JOB_FILE_DAYS, MAX_GPUS, MAX_HOURS, MAX_VCPUS_PER_CUSTOMER, STORAGE_GB } from "../../components/facts";
import { SKILL_PRICE } from "../../lib/skill-price.ts";
import { Contact, LegalPage, OPERATOR, Section } from "../../components/legal";

export const metadata: Metadata = {
  title: "Terms of Service · rendr",
  description: "The terms for using rendr's cloud GPUs: your account, your agent, your balance, limits, your files and acceptable use.",
  alternates: { canonical: "/terms" },
};

const dollars = (cents: number) => `$${(cents / 100).toLocaleString("en-US")}`;
const MIN_TOP_UP = dollars(MIN_TOP_UP_CENTS);
const MAX_TOP_UP = dollars(MAX_TOP_UP_CENTS);
const TO_START = dollars(MIN_BALANCE_TO_START_MICROS / 10_000);

const contents = [
  { id: "agreement", title: "This agreement" },
  { id: "account", title: "Your account" },
  { id: "agent", title: "Your agent acts for you" },
  { id: "service", title: "The service" },
  { id: "money", title: "Balance, prices and payments" },
  { id: "limits", title: "Limits" },
  { id: "content", title: "Your files" },
  { id: "use", title: "Acceptable use" },
  { id: "software", title: "Third-party software" },
  { id: "warranty", title: "No warranty" },
  { id: "liability", title: "Limitation of liability" },
  { id: "ending", title: "Suspension and closing an account" },
  { id: "changes", title: "Changes to these terms" },
  { id: "law", title: "Governing law" },
  { id: "contact", title: "Contact" },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      updated="December 31, 2026"
      contents={contents}
      summary={
        <p>
          In short: rendr rents you cloud GPUs that your AI agent runs. Your plan credits or existing prepaid balance pay by the second for each machine from the
          moment it starts until it switches off. What your agent starts is yours to pay for. Your files stay yours. Don&apos;t use rendr for
          anything illegal or to harm others. The full terms below are what count.
        </p>
      }
    >
      <Section id="agreement" title="1. This agreement">
        <p>
          rendr is operated by {OPERATOR} (&ldquo;we&rdquo;, &ldquo;us&rdquo;). These terms are an agreement between you and us about your use of
          rendr: this website, the rendr command, its MCP server and app, and the cloud GPU machines they start. By creating an account or using
          rendr, you agree to them. Our <a href="/privacy">Privacy Policy</a> explains what we do with your information.
        </p>
      </Section>

      <Section id="account" title="2. Your account">
        <ul>
          <li>You must be at least 18 years old, and able to make a binding agreement, to use rendr.</li>
          <li>Sign in with a Google account you control. We use its email address to reach you.</li>
          <li>
            You&apos;re responsible for everything done with your account, including by every rendr command you sign in. Keep your devices secure,
            and sign out any you no longer use from the dashboard&apos;s Devices tab.
          </li>
          <li>If you think someone else is using your account, sign out your devices and tell us at once.</li>
        </ul>
      </Section>

      <Section id="agent" title="3. Your agent acts for you">
        <p>
          rendr is made to be run by AI agents such as Claude, Codex or Cursor, through the rendr command. Anything an agent does with a rendr
          command you signed in, such as starting a machine, uploading files or running a render, is treated as done by you and is charged to
          your balance. rendr&apos;s guide tells agents to tell you the cost and ask before they start a GPU, but we don&apos;t control your
          agent, so review what it asks to do. Your agent and its provider are governed by their own terms; we never receive your sign-in to
          them.
        </p>
      </Section>

      <Section id="service" title="4. The service">
        <ul>
          <li>
            rendr runs NVIDIA GPU machines with Blender installed in our cloud (Amazon Web Services, us-east-1), on your instructions, and stores
            the files they need and make.
          </li>
          <li>
            GPU machines depend on what our cloud provider has free. A type you ask for may be unavailable, in which case nothing is started and
            nothing is charged for it.
          </li>
          <li>
            Features we describe as &ldquo;coming soon&rdquo;, such as open-source models, aren&apos;t part of the service until we make them
            available.
          </li>
          <li>We may change, add or remove features. We&apos;ll tell you before a change that takes away something you rely on.</li>
        </ul>
      </Section>

      <Section id="money" title="5. Balance, prices and payments">
        <ul>
          <li>
            Monthly plans renew automatically at the displayed USD price until you cancel in Dashboard → Billing. Cancel before renewal to stop the next charge. Access lasts through the paid period.
          </li>
          <li>
            GPU time and generated audio use one allowance. Unused credits expire each cycle without rollover or cash value.
            Upgrades charge the difference immediately and add the difference in credits. Existing prepaid dollars are kept separate.
            Where prepaid billing is available, top-ups range from {MIN_TOP_UP} to {MAX_TOP_UP}. Without a plan, GPU time and each new audio clip
            are charged to your prepaid balance in dollars, at the prices shown in Dashboard → Billing.
          </li>
          <li>
            You can buy our skills together once, for {SKILL_PRICE} in US dollars before tax, without a monthly plan. You sign in to buy them. They&apos;re files
            for your AI agent, and our pricing page lists the skills included. You get the version on sale when you buy them, without later updates or new skills, which monthly plans include. They come with no plan, credits, GPU time or generated audio. You may use them for as many projects as you like,
            including paid work, and what you make with them is yours. You may not share, resell or publish their files.
          </li>
          <li>
            Payments are processed by Dodo Payments, the merchant of record for these purchases, so its terms also apply to them. Tax is added at
            checkout where it applies. Your balance grows only once Dodo confirms the payment.
          </li>
          <li>
            Each GPU type has an hourly price, shown on our <a href="/pricing#gpus">pricing page</a>. A machine is charged by the second for its whole
            life, from the moment it starts until it switches off, including starting up and idle time, at the price when it started.
          </li>
          <li>Starting a machine requires one monthly credit or, on prepaid billing, at least {TO_START}. When your balance runs out, your machines are switched off.</li>
          <li>
            Your balance is credit for rendr only. It has no cash value, can&apos;t be transferred, and doesn&apos;t earn interest.
          </li>
          <li>
            If a charge looks wrong to you, write to us within 30 days. A payment that is refunded or successfully disputed is taken back off
            your balance.
          </li>
          <li>We may change prices. A change applies to machines started after it takes effect, and the home page always shows current prices.</li>
        </ul>
      </Section>

      <Section id="limits" title="6. Limits">
        <p>To keep rendr working for everyone, each account currently has these limits. We may change them, and will update this page when we do.</p>
        <ul>
          <li>
            Monthly plans allow up to one, two or four GPUs depending on tier. Prepaid accounts allow up to {MAX_VCPUS_PER_CUSTOMER} CPU cores (up to {MAX_GPUS} GPUs).
          </li>
          <li>
            A machine switches itself off after {IDLE_MINUTES} minutes with nothing to do, and after {MAX_HOURS} hours at most.
          </li>
          <li>
            Up to {STORAGE_GB} GB of stored files, and up to {DOWNLOAD_GB_PER_DAY} GB of downloads a day.
          </li>
        </ul>
      </Section>

      <Section id="content" title="7. Your files">
        <ul>
          <li>
            You keep all rights to the scenes, assets, scripts, frames, videos and other files you or your agent upload or your machines make
            (&ldquo;your content&rdquo;). You give us permission to store, copy, process and send your content only as needed to run rendr for you.
          </li>
          <li>
            You&apos;re responsible for having the rights to your content, including the licenses of any models, textures, add-ons or assets you
            use.
          </li>
          <li>
            A render&apos;s files are deleted from our storage {JOB_FILE_DAYS} days after they&apos;re made; the rendr command downloads them to
            your computer when the render is done. A project&apos;s files are kept until you remove them or close your account.
          </li>
          <li>rendr isn&apos;t a backup service. Keep your own copies of anything you need.</li>
        </ul>
      </Section>

      <Section id="use" title="8. Acceptable use">
        <p>Don&apos;t use rendr, or let your agent use it, to:</p>
        <ul>
          <li>break any law, or make, store or share content that is illegal, sexually exploits children, or infringes others&apos; rights;</li>
          <li>harm other people or systems: malware, attacks, scanning, spam, or getting into systems without permission;</li>
          <li>mine cryptocurrency;</li>
          <li>get around rendr&apos;s limits, metering, billing or isolation, or reach other customers&apos; machines or files;</li>
          <li>resell or share access to rendr without our written permission;</li>
          <li>overload or disrupt rendr or the providers it runs on.</li>
        </ul>
        <p>We may switch off machines, remove content and suspend accounts that break these rules, and report illegal activity.</p>
      </Section>

      <Section id="software" title="9. Third-party software">
        <p>
          rendr&apos;s machines include third-party software such as Blender, NVIDIA&apos;s drivers and CUDA, and other open-source tools, each
          under its own license. Blender is a trademark of the Blender Foundation; rendr isn&apos;t part of it or endorsed by it.
        </p>
      </Section>

      <Section id="warranty" title="10. No warranty">
        <p>
          rendr is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;. As far as the law allows, we make no promises about it beyond
          these terms: not that it will always be available, free of errors, or right for your purpose, or that renders will finish or look as
          you expect.
        </p>
      </Section>

      <Section id="liability" title="11. Limitation of liability">
        <p>
          As far as the law allows, we aren&apos;t liable for indirect or consequential losses, lost profits, lost revenue, or lost or damaged
          data. Our total liability for any claim about rendr is limited to what you paid us in the 12 months before the claim. Nothing in these
          terms limits liability that the law doesn&apos;t allow us to limit.
        </p>
      </Section>

      <Section id="ending" title="12. Suspension and closing an account">
        <ul>
          <li>You can stop using rendr at any time, and ask us to close your account by writing to us.</li>
          <li>
            We may suspend or close an account that breaks these terms, puts rendr or others at risk, or that the law requires us to. Where we
            can, we&apos;ll tell you first and give you a chance to fix the problem.
          </li>
          <li>When an account is closed, its machines are switched off and its files are deleted. Write to us about any balance left in it.</li>
        </ul>
      </Section>

      <Section id="changes" title="13. Changes to these terms">
        <p>
          We may update these terms. We&apos;ll change the date at the top, and tell you by email or on the dashboard before a significant change
          takes effect. If you keep using rendr after that, you accept the new terms.
        </p>
      </Section>

      <Section id="law" title="14. Governing law">
        <p>These terms are governed by the laws of India, and the courts of India have jurisdiction over any dispute about them.</p>
      </Section>

      <Section id="contact" title="15. Contact">
        <p>
          Questions about these terms, or about a charge: <Contact />.
        </p>
      </Section>
    </LegalPage>
  );
}
