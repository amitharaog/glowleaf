import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "../brand";
import Player from "./Player";
import "../landing.css";

export const metadata: Metadata = {
  title: "Demo · Luméra",
  description: "A 3-minute walkthrough of Luméra, creator outreach for Glowleaf Skincare.",
};

export default function Demo() {
  return (
    <div className="lp">
      <div className="lp-frame">
        <header className="lp-nav">
          <Link href="/welcome" className="lp-logo" aria-label="Luméra home">
            <Logo size={30} />
          </Link>
          <Link className="lp-btn dark sm" href="/app">Open console</Link>
        </header>
        <section className="dm-head">
          <span className="lp-badge">Demo · 3 min</span>
          <h1 className="dm-title">See a campaign locked end to end</h1>
          <p className="lp-sub">Upload, invitations, negotiation within the approved fee, an escalation decided by the manager, and the single summary email, recorded on the live app.</p>
        </section>
        <Player />
        <footer className="lp-foot">
          <span>Try it yourself: <Link href="/app" style={{ textDecoration: "underline" }}>glowleaf-eta.vercel.app/app</Link></span>
          <a href="/demo/lumera-demo.mp4" download style={{ textDecoration: "underline" }}>Download the video (MP4)</a>
        </footer>
      </div>
    </div>
  );
}
