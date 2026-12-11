import Link from "next/link";
import { Caveat } from "next/font/google";
import Ribbon from "../landing/Ribbon";
import Tilt from "../landing/Tilt";
import { Icon } from "../icons";
import { Logo } from "../brand";
import "../landing.css";

const hand = Caveat({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-hand" });

const STATS = [
  { big: "<2 hrs", small: "to lock a campaign, down from 9 days", tone: "peach" },
  { big: "0", small: "deals above the approved rate, down from 1 in 4", tone: "mint" },
  { big: "1 email", small: "to the manager, with every creator accounted for", tone: "cream" },
];

export default function Landing() {
  return (
    <div className={`lp ${hand.variable}`}>
      <div className="lp-frame">
        <header className="lp-nav">
          <Link href="/welcome" className="lp-logo" aria-label="Luméra home">
            <Logo size={30} />
          </Link>
          <Link className="lp-btn dark sm" href="/app">Open console</Link>
        </header>

        <section className="lp-hero">
          <span className="lp-badge">Creator outreach for Glowleaf Skincare</span>
          <h1 className="lp-title">
            Lock creator deals <span className="lp-nowrap">in a day, not nine</span>
          </h1>
          <div className="lp-note" aria-hidden>
            <span>never above max!</span>
            <svg viewBox="0 0 90 70" width="78" height="60"><path d="M8 6 C50 6 80 22 70 58" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><path d="M60 50 L70 60 L78 48" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </div>
          <svg className="lp-spark" viewBox="0 0 30 30" width="26" height="26" aria-hidden><path d="M6 24 L12 10 M14 26 L22 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          <p className="lp-sub">
            Upload the roster. Glowleaf invites every creator, negotiates within the fee you approved, and reports back once.
          </p>
          <div className="lp-ctas">
            <Link className="lp-btn dark" href="/app">Upload a roster <span aria-hidden>→</span></Link>
            <Link className="lp-btn light" href="/demo">▶ Watch the demo</Link>
            <a className="lp-btn light" href="/api/template?demo=1"><Icon name="download" size={15} />Demo roster</a>
          </div>
        </section>

        <Ribbon />

        <Tilt className="lp-stats">
          {STATS.map((s) => (
            <div key={s.big} className={`lp-tile ${s.tone}`}>
              <b>{s.big}</b>
              <span>{s.small}</span>
            </div>
          ))}
        </Tilt>

        <footer className="lp-foot">
          <span className="lp-lockup">
            <Logo size={34} tagline="Creator partnerships" className="stacked" />
            <i className="lp-rule" />
          </span>
          <span>Built for Glowleaf Skincare · Mumbai</span>
        </footer>
      </div>
    </div>
  );
}
