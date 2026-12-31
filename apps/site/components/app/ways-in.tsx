"use client";

import { useSignedIn } from "../use-signed-in.ts";
import css from "./shell.module.css";

/** The end of the public pages' header: the ways in, or the way back for someone signed in. */
export function WaysIn() {
  if (useSignedIn()) return <a className={css.start} href="/dashboard">Dashboard</a>;
  return <><a className={css.signin} href="/login">Sign in</a><a className={css.start} href="/dashboard">Get started</a></>;
}
