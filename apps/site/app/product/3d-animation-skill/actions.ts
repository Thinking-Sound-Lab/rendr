"use server";

import { redirect } from "next/navigation";

import { siteOrigin } from "../../../lib/site.ts";
import { skillCheckout } from "../../../lib/skill.ts";

/** Sends the buyer to Dodo's checkout, or says why it can't. */
export async function buySkill(): Promise<string> {
  let url: string;
  try {
    url = await skillCheckout(await siteOrigin());
  } catch (error) {
    console.error("rendr: couldn't start a skill checkout", error);
    return "We couldn’t open the checkout. Nothing was charged. Try again in a minute, or write to support@thinkingsoundlab.com.";
  }
  redirect(url);
}
