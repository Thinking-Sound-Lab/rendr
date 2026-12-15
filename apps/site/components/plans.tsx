import { GPU_CREDITS, PLAN_IDS, PLANS, type Subscription } from "@rendr/core/account";
import { MACHINES } from "@rendr/core/catalog";
import { manageSubscription } from "../app/(account)/dashboard/actions";
import "./plans.css";

export function Plans({ billing = false, current, selling = true }: {
  billing?: boolean;
  current?: Subscription;
  selling?: boolean;
}) {
  const active = current && (current.until > Date.now() || !["cancelled", "expired", "failed"].includes(current.status)) ? current : undefined;
  return (
    <>
      <div className="plan-grid">
        {PLAN_IDS.map(id => {
          const plan = PLANS[id];
          const upgrade = active && active.status === "active" && !active.cancelling && active.until > Date.now() && plan.usd > PLANS[active.plan].usd;
          return (
            <article key={id} className="plan-card" data-featured={id === "pro"}>
              <div className="plan-heading"><h3>{plan.name}</h3>{current?.plan === id && active && <span>Current</span>}</div>
              <p className="plan-price"><strong>${plan.usd}</strong> / month</p>
              <p><b>{plan.credits.toLocaleString("en-US")} credits</b> per month</p>
              <p>About {plan.credits / 100} standard 30s Shorts</p>
              <p>{plan.gpus === 1 ? "1 GPU at a time" : `Up to ${plan.gpus} GPUs at once`}</p>
              <ul>{plan.machines.map(type => <li key={type}>{MACHINES[type].gpu} · {GPU_CREDITS[type]} credits/h</li>)}</ul>
              {!billing ? <a className="btn btn-ink" href="/dashboard?tab=billing">See billing</a> :
                selling && (!active || upgrade) && (
                <form action={manageSubscription}>
                  <input type="hidden" name="plan" value={id} />
                  {active && <>
                    <input type="hidden" name="from" value={active.plan} />
                    <label><input type="checkbox" name="confirm" value="upgrade" required /> Pay ${plan.usd - PLANS[active.plan].usd} now plus applicable tax for {plan.credits - PLANS[active.plan].credits} extra credits. Renews at ${plan.usd}/month.</label>
                  </>}
                  <button className="btn btn-ink" type="submit">{active ? "Upgrade to" : "Choose"} {plan.name}</button>
                </form>
              )}
            </article>
          );
        })}
      </div>
      <div className="plan-details">
        <p>Use Rendr GPU and Animation together. One monthly allowance covers GPU time, voice, music and effects. Bring your own Claude or Codex account. Video counts assume about 100 credits per short on an L4. Actual usage varies with scene complexity and revisions.</p>
        <p>GPU time includes startup and idle seconds for each machine. Narration costs 5 credits per 600 characters, effects 1 per 5 seconds and music 6 per 30 seconds. Each clip rounds up. Reusing a cached clip costs no credits.</p>
        <p>Prices in USD before applicable tax. Plans renew automatically each month. Unused credits expire at renewal. No top-ups or automatic overages. Manage renewal or cancel from Billing.</p>
      </div>
    </>
  );
}
