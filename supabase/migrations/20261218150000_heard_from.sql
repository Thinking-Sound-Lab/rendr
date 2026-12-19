-- Where each person heard of rendr, asked once after their first sign-in (apps/site/app/(account)/welcome), before
-- they choose a plan. Null until they answer. The choices are HEARD_FROM in packages/core/src/account/onboarding.ts:
-- change both together.
alter table public.accounts
  add column heard_from text check (heard_from in ('instagram', 'tiktok', 'youtube', 'x', 'google', 'other'));
