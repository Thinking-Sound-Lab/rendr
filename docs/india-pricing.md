# rendr pricing for India

Proposal, December 2026. Exchange rate used throughout: **₹92.5 = $1** (early December 2026 average).

## The short version

| Plan (monthly) | Global today | **India** (GST included) | Credits | Per credit vs global | Gross margin (all credits used, worst-case fees) |
| --- | --- | --- | --- | --- | --- |
| Creator | $19 + tax ≈ ₹2,074 | **₹999** | 300 | 36% cheaper | 45% |
| Pro | $49 + tax ≈ ₹5,348 | **₹2,499** | 800 | 30% cheaper | 45% |
| Studio | $119 + tax ≈ ₹12,989 | **₹5,999** | 2,000 | 31% cheaper | 44% |

The GPUs, credits per hour and GPUs at once are the same as the global plan of the same name. If customers use about 65% of
their credits, which is usual when unused credits expire, margin is about **60%**. The global plans make about 60% with
every credit used.

Prepaid top-ups in rupees, for people without a plan, cost the same in rupees as they do in dollars, so prepaid margins
stay as they are today:

| Pay (GST included) | Balance credited |
| --- | --- |
| ₹1,099 | $10 (enough to start a GPU) |
| ₹2,699 | $25 |
| ₹5,399 | $50 |
| ₹10,599 | $100 |

What India gets is cheaper plans, UPI and rupee billing. Indian cards are often declined on USD charges, or add
a ~3.5% forex markup. Machines stay in us-east-1 (see "Where the machines run").

## Why it still makes money

rendr's costs are in dollars and don't change for an Indian customer. A discount only comes out of margin, so the plans
are sized from cost:

- **Cost of a credit.** The dearest GPU credit for rendr is an L4 (g6.xlarge): $0.8048 / 60 credits = **$0.0134**. An
  A10G costs the same per credit; an L40S ($0.0133) and an RTX PRO 6000 ($0.0132) cost slightly less. Audio comes out
  about the same: narration is 5 credits per 600 characters, and ElevenLabs charges about $0.10 per 1,000
  characters on Multilingual, so about $0.012 a credit.
- **GST.** 18%, included in the rupee price as Indian buyers expect. Dodo, as merchant of record, collects it and pays
  it to the government, so revenue is the price ÷ 1.18.
- **Payment fees.** Modelled at the worst case, 5.5% + $0.40 a payment (4% + 40¢, plus a possible 1.5% international
  fee). Dodo lists 4% + 15¢ for domestic INR cards and UPI; at that rate margins are 2–5 points higher.

Worked example, India Creator at ₹999:

| | USD |
| --- | --- |
| Paid by customer | $10.80 |
| GST (18%, passed to the government) | −$1.65 |
| Revenue | $9.15 |
| Dodo fee (worst case) | −$0.99 |
| AWS, all 300 credits used on L4 | −$4.02 |
| **Gross profit** | **$4.13 (45%)** |

### Sensitivity

| | Creator ₹999 | Pro ₹2,499 | Studio ₹5,999 |
| --- | --- | --- | --- |
| Worst-case fees, ₹92.5 | 45% | 45% | 44% |
| Dodo domestic fee (4% + 15¢) | 50% | 48% | 46% |
| Rupee weakens to ₹100 | 41% | 41% | 40% |
| 65% of credits used | 61% | 61% | 61% |

**Rule:** look at the prices again whenever USD/INR moves more than 5% from ₹92.5 (above ₹97 or below ₹88). The rupee
has been weakening by a few percent a year. At ₹100 the fix is to cut credits by about 8%, or to raise the price one step
(Creator ₹1,099), not to absorb the change.

### Options considered and left out

- **A ₹499 Starter (140 credits, L4 only).** Margin is 44% at worst. The fixed part of the payment fee eats a small
  plan, and 1.4 Shorts a month is weak value. Try it later as an annual-only plan or a one-off pack.
- **Bigger discounts paid for with spot machines.** Spot g6.xlarge costs ~40% less than on-demand, but rendr launches
  only on-demand today, and a reclaimed machine would break a render. That's engineering work first, so it's left out
  of these prices.
- **Running Indian customers' machines in Mumbai (ap-south-1).** It costs about 20% more: g6.xlarge $0.9664 vs
  $0.8048, g6e.xlarge $2.235 vs $1.861. Renders are batch jobs, so latency doesn't matter. Only the upload is slower,
  and resumable uploads already handle that.

## Where it sits in the Indian market

Raw L4 time from Indian clouds is about ₹49/hour + GST (E2E Networks). India Creator works out to about ₹200/hour of L4.
rendr shouldn't compete on GPU-hours: the pitch is that Claude or Codex builds and renders the Blender scene for you,
with no server to set up, billing by the second, and machines that switch themselves off. Show **Shorts a month**
(Creator ≈ 3, Pro ≈ 8, Studio ≈ 20) as the headline on the Indian plans page, not hours.

## Keeping it to Indian customers

A cheaper price book invites people abroad to buy it. Guardrails:

1. Offer rupee plans only through a rupee checkout (`billing_currency: "INR"`, Indian billing address). The webhook
   credits a payment only if its currency is INR and the amount matches the plan's rupee price, as it does for USD
   today. UPI needs an Indian bank account anyway.
2. An account stays in the price book of its first paid plan. Moving between INR and USD is cancel and buy again,
   never an upgrade across books.
3. Keep every rupee plan under ₹15,000 a charge, the RBI limit for automatic card and UPI AutoPay renewals without
   asking the customer again. All three plans are under it, and Studio leaves room for one price rise.

## How to implement it

Credits are already currency-neutral: the meter charges `GPU_CREDITS` per hour whatever the customer paid. So most of the
change is in billing, and the meter and the machines don't change.

1. **`packages/core/src/account/subscriptions.ts`.** Add a price book to each plan, e.g.
   `PRICES = { usd: { creator: { amount: 1900, credits: 400 }, … }, inr: { creator: { amount: 99900, credits: 300 }, … } }`
   (cents and paise, GST-inclusive for INR). Keep `PLANS` for the parts both books share (name, GPUs, machines). Put
   the price book on `Subscription` and `publicPlan`.
2. **Migration.** `apply_subscription_payment` and the upgrade function hard-code `1900/4900/11900` and the credit
   amounts (`supabase/migrations/20261215180000_subscriptions.sql:117`,
   `20261216110000_upgrade_billing_period.sql:12`). Add a `currency` column to `subscriptions` and
   `subscription_checkouts` (default `'USD'`), and pick the price and credits by `(plan, currency)`. Refuse an upgrade
   across currencies. The machine rules (`s.plan='creator'` → L4 only) don't change. Extend
   `test/account/supabase-sql.test.ts`.
3. **`apps/site/lib/subscriptions.ts`.** Three more Dodo products in INR (`DODO_CREATOR_INR_PRODUCT_ID`, …). Today
   `paid()` refuses anything but `currency === "USD"` and `!tax_inclusive`. Accept INR with `tax_inclusive` for the INR
   products, and compare `recurring_pre_tax_amount` and `netCents` with the INR price book. `checkout()` sends
   `billing_currency: "INR"` for an Indian checkout.
4. **Top-ups (`apps/site/lib/dodo.ts`, `core/src/account/top-ups.ts`).** Add an INR pack product with fixed amounts (the
   table above). `PaymentEvent` matching accepts INR only for those exact amounts, and credits the fixed USD balance.
   The ledger stays in USD micros.
5. **Site (`components/plans.tsx`, `prices.tsx`).** Choose the price book from Vercel's `x-vercel-ip-country` header
   (`lib/site.ts` already reads Vercel's headers) for display only. Charging is decided by the checkout's currency,
   never by the header. Show ₹ prices with "incl. GST" and Shorts a month first.
6. **Agents.** `planSummary`, `formatAudioRates` and the CLI and MCP messages already speak in credits, so plans need no
   change there. Prepaid accounts still see USD balances (₹ packs credit dollars), which keeps "credits or dollars,
   never both" true.

Start with plans only (steps 1–3 and 5). Add rupee top-ups (step 4) once plans are live and the actual Dodo fee on INR
payments is known.

## Before launch, confirm

- Dodo's actual fee on INR cards and UPI for rendr's entity, and whether the 1.5% international fee applies. It decides
  between 45% and 50% margin.
- Whether Dodo supports UPI AutoPay mandates for subscriptions, or only cards renew automatically.
- How the new UPI merchant fee from 15 October 2026 affects payments Dodo collects.
- The live USD/INR rate on the day of launch.
