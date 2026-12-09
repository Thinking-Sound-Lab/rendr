/**
 * What the dashboard says when a top-up couldn't start. Only these codes go in the address, never a message, so a
 * link someone sends can't make rendr's dashboard say what they like.
 */
export const TOP_UP_ERRORS: Record<string, string> = {
  amount: "A top-up is whole dollars from $10 to $1,000.",
  email: "Your sign-in has no email address, which the payment needs. Sign in with email instead.",
  provider: "The payment page couldn't be opened. Try again in a minute.",
};
