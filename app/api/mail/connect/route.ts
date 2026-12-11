import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { authUrl, oauthConfigured } from "@/lib/gmail";

export const dynamic = "force-dynamic";

/** Starts "Connect Gmail": sends the manager to Google's sign-in and consent screen. */
export async function GET(req: Request) {
  if (!oauthConfigured()) {
    return NextResponse.json(
      { ok: false, error: "Gmail sign-in isn't set up yet: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are missing in the Vercel project's environment variables." },
      { status: 503 },
    );
  }
  const origin = new URL(req.url).origin;
  const state = randomBytes(16).toString("hex");
  const res = NextResponse.redirect(authUrl(origin, state));
  res.cookies.set("mail_oauth_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/mail" });
  return res;
}
