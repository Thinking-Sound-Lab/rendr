# rendr pricing for India

Customers in India pay for monthly plans in rupees. Everyone else pays in US dollars, as before. Exchange rate used
below: **₹92.5 = $1** (early December 2026).

## Prices

| Plan (monthly) | Rest of the world | **India** | Credits (India) | Per credit vs dollars | Margin, all credits used |
| --- | --- | --- | --- | --- | --- |
| Creator | $19 + tax, 400 credits | **₹849 + GST** (₹1,002) | 300 | 36% cheaper | 45% |
| Pro | $49 + tax, 1,200 credits | **₹2,099 + GST** (₹2,477) | 800 | 31% cheaper | 44% |
| Studio | $119 + tax, 3,000 credits | **₹4,999 + GST** (₹5,899) | 2,000 | 32% cheaper | 43% |

GPUs, credits per hour and GPUs at once are the plan's own, whatever it's paid in. Prices are before tax, as the dollar
plans are; Dodo, the merchant of record, adds 18% GST at checkout and pays it to the government. Margin is after
payment fees, with customers using every credit. If they use about 65% of their credits (unused credits expire), margin
is about **61%** on every plan, close to what the dollar plans make with every credit used.

The prices live in `PRICES` (`packages/core/src/account/subscriptions.ts`), and the database checks payments against
the same numbers in `public.plan_price` (`supabase/migrations/20261218120000_rupee_plans.sql`). Change both together.

## Why it still makes money

rendr's costs are in dollars and don't change for an Indian customer, so the rupee plans are sized from cost:

- **A credit costs rendr at most $0.0134**: an L4 (g6.xlarge, $0.8048 an hour) at 60 credits an hour. An A10G costs the
  same, an L40S and an RTX PRO 6000 slightly less. Narration costs about the same: 5 credits per 600 characters, at
  about $0.10 per 1,000 characters from ElevenLabs.
- **Payment fees are modelled at the worst case**: 5.5% + $0.40 a payment (4% + 40¢, plus a possible 1.5%
  international fee). Dodo lists 4% + 15¢ for domestic INR cards and UPI; at that rate margins are 2–4 points higher.

Creator, worked through:

| | USD |
| --- | --- |
| Customer pays ₹1,002 | $10.83 |
| GST to the government | −$1.65 |
| Revenue (₹849) | $9.18 |
| Dodo fee | −$1.00 |
| AWS, all 300 credits on an L4 | −$4.02 |
| **Gross profit** | **$4.16 (45%)** |

| Margin | Creator | Pro | Studio |
| --- | --- | --- | --- |
| Worst-case fees, ₹92.5 | 45% | 44% | 43% |
| Dodo's domestic fee (4% + 15¢) | 50% | 47% | 45% |
| Rupee weakens to ₹100 | 41% | 40% | 39% |
| 65% of credits used | 61% | 61% | 60% |

**Rule:** look at the prices again whenever USD/INR moves more than 5% from ₹92.5 (above ₹97 or below ₹88). At ₹100,
cut credits by about 8% or raise prices one step. Don't absorb the change.

Machines stay in us-east-1. Mumbai costs about 20% more (g6.xlarge $0.9664 against $0.8048), and renders are batch jobs.

## Only India pays in rupees

Dodo does the deciding. Each plan is one Dodo product, priced in dollars, with a localized price for India in rupees
(pricing mode `by_country`). Dodo charges the India price to a checkout whose billing address is in India, and the
dollar price to every other. Adaptive Currency is off in rendr's Dodo account, so nobody is charged a converted price.

rendr adds three small things:

1. **What the website shows.** Rupee prices if Vercel places the visitor in India (`x-vercel-ip-country`,
   `visitorCurrency` in `apps/site/lib/currency.ts`), dollars otherwise, on the home page, `/pricing` and the dashboard alike.
   The home page and `/pricing` are built once per currency (`app/home/[currency]`), and `middleware.ts` serves each
   visitor theirs at `/` and `/pricing`, from Vercel's cache, as Vercel's own power-parity-pricing example does. Search engines and `/llms.txt` get
   both currencies. It's only for showing: the checkout charges by billing address, so an Indian customer on a VPN
   still pays in rupees.
2. **The payment check.** Credits depend on what was paid (400 credits for $19, 300 for ₹849), so the webhook credits
   only a price rendr sells: dollars at the dollar price, or rupees at the rupee price. A billing address is whatever
   the buyer types, so a rupee payment also needs an Indian billing address and, if by card, a card issued in India
   (UPI and net banking are Indian anyway). Anything else isn't credited and is logged ("check subscription payment")
   so it can be refunded in Dodo.
3. **One currency per subscription.** Renewals and upgrades are in the first payment's currency; the database refuses
   any other. Moving between rupees and dollars means cancelling and choosing a plan again.

All three rupee plans are under ₹15,000 a charge, the RBI limit for automatic card and UPI AutoPay renewals without
asking the customer again.

## Turning it on

1. Merge: the release applies the migration and deploys the website. Until step 2, Indian customers keep paying dollars.
2. Right after the release, give the three plan products their price for India: `pnpm --filter @rendr/site dodo:india`
   says what it would change, and `--yes` changes it (pricing mode `by_country`, and India at ₹849, ₹2,099 and ₹4,999,
   from `PRICES`). It uses the Dodo settings in `apps/site/.env.local`. Don't run it before the release: today's website
   credits only dollars. Run it again whenever `PRICES` changes. It refuses localized prices for other countries, since
   rendr credits only dollars and India's rupees.

## Before launch, confirm

In Dodo's test mode, with a subscription billed to India:

- It's charged ₹849, and the subscription reports `currency: "INR"` and `recurring_pre_tax_amount: 84900`, which is
  what the webhook checks.
- Its renewal is in rupees, and upgrading it (`change-plan`) charges the rupee difference (₹1,250 to Pro).
- A dollar checkout billed to another country is charged the dollar price, not a converted one.

Also:

- Dodo's actual fee on INR cards and UPI for rendr, and whether the 1.5% international fee applies: it's the difference
  between about 44% and 48% margin.
- That Dodo fills in `card_issuing_country` for Indian cards. A card payment without it is treated as Indian.
- Whether Dodo renews subscriptions with UPI AutoPay mandates, or only by card.
- How India's UPI merchant fee from 15 October 2026 applies to payments Dodo collects.

## Left out for now

- **Rupee top-ups** (prepaid dollars bought in rupees). Plans are all rendr sells.
- **A ₹499 plan.** The fixed part of the payment fee eats a small plan; try it later as an annual plan.
