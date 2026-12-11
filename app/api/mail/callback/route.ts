import { NextResponse } from "next/server";
import { exchangeCode } from "@/lib/gmail";
import { saveMailAccount } from "@/lib/mailstore";

export const dynamic = "force-dynamic";

/** Google redirects here after consent. Only MAIL_ALLOWED_SENDER may be connected. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (q: string) => NextResponse.redirect(new URL(`/?mail=${q}`, url.origin));
  const err = url.searchParams.get("error");
  if (err) return back(`error&reason=${encodeURIComponent(err)}`);
  const state = url.searchParams.get("state");
  const cookie = req.headers.get("cookie")?.match(/(?:^|;\s*)mail_oauth_state=([^;]+)/)?.[1];
  if (!state || !cookie || state !== cookie) return back("error&reason=state_mismatch");
  try {
    const { email, refreshToken } = await exchangeCode(url.searchParams.get("code") ?? "", url.origin);
    const allowed = process.env.MAIL_ALLOWED_SENDER?.trim().toLowerCase();
    if (allowed && email !== allowed) return back(`error&reason=${encodeURIComponent(`only ${allowed} can be connected (you signed in as ${email})`)}`);
    await saveMailAccount(email, refreshToken);
    const res = back("connected");
    res.cookies.delete("mail_oauth_state");
    return res;
  } catch (e) {
    return back(`error&reason=${encodeURIComponent(e instanceof Error ? e.message : "sign-in failed")}`);
  }
}
