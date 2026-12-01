import Link from "next/link";
import { Caveat } from "next/font/google";
import Ribbon from "./landing/Ribbon";
import { Icon } from "./icons";
import "./landing.css";

const hand = Caveat({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-hand" });

const STEPS = [
  { n: "01", t: "Upload the roster", d: "One Excel file: the creators and this campaign's invitations. It's checked before anything goes out, and if something's wrong you hear exactly what. No creator is contacted." },
  { n: "02", t: "Everyone is invited", d: "Each creator gets an email at the standard fee on file, with the campaign, deliverables and posting deadline. Every subject starts with its invite ID." },
  { n: "03", t: "Replies are negotiated", d: "Asks within the approved range are agreed on the spot. Above it, one best offer at the max, then a polite no. Requests the brief doesn't cover come to you." },
  { n: "04", t: "You hear back once", d: "Inside two hours, one summary email: every creator confirmed, declined, escalated or marked no response. Nobody left in limbo." },
];

const RULES = [
  ["Never above the approved max", "Whatever a creator says about followers or other offers, the fee can't go past what you approved."],
  ["One best offer, then a polite no", "Above max, the system comes back once with the maximum and never haggles further."],
  ["Your call on the unusual", "Exclusivity and ad-usage requests are neither agreed nor refused. They're escalated to you."],
  ["One clarification", "An unclear reply gets a single follow-up question. If it's still unclear, it counts as a no."],
  ["One reminder", "Silence gets one nudge at 30 minutes. Still nothing, and the creator is marked no response."],
  ["'Don't email me' is final", "A creator who opts out is never contacted again."],
];

export default function Landing() {
  return (
    <div className={`lp ${hand.variable}`}>
      <div className="lp-frame">
        <header className="lp-nav">
          <Link href="/" className="lp-logo" aria-label="Glowleaf home">
            <span className="lp-mark"><Icon name="leaf" size={15} /></span>
            Glowleaf
          </Link>
          <nav className="lp-links" aria-label="Sections">
            <a href="#how">How it works</a>
            <a href="#rules">Guardrails</a>
            <a href="#summary">Reporting</a>
            <a href="#api">API</a>
          </nav>
          <div className="lp-nav-cta">
            <a className="lp-ghost" href="https://github.com/amitharaog/glowleaf" target="_blank" rel="noreferrer">GitHub</a>
            <Link className="lp-dark sm" href="/app">Open console</Link>
          </div>
        </header>

        <section className="lp-hero">
          <span className="lp-badge">Built for 4 campaigns a month, 12–15 creators each</span>
          <h1 className="lp-title">
            Lock creator deals <span className="lp-nowrap">in a day, not nine</span>
          </h1>
          <div className="lp-note lp-note-r" aria-hidden>
            <span>never above max!</span>
            <svg viewBox="0 0 90 70" width="78" height="60"><path d="M8 6 C50 6 80 22 70 58" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><path d="M60 50 L70 60 L78 48" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </div>
          <svg className="lp-spark" viewBox="0 0 30 30" width="26" height="26" aria-hidden><path d="M6 24 L12 10 M14 26 L22 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          <p className="lp-sub">
            Upload the roster. Glowleaf invites every creator, negotiates within the fee you approved, escalates what needs your call, and reports back once.
          </p>
          <div className="lp-ctas">
            <Link className="lp-dark" href="/app">Upload a roster <span aria-hidden>→</span></Link>
            <a className="lp-light" href="/api/template?demo=1"><Icon name="download" size={15} />Demo roster</a>
          </div>
        </section>

        <Ribbon />

        <section className="lp-stats" aria-label="Results">
          <div><b>9 days → &lt;2 hrs</b><span>to lock a full campaign</span></div>
          <div><b>1 in 4 → 0</b><span>deals closing above the approved rate</span></div>
          <div><b>1 email</b><span>to the manager, with every creator accounted for</span></div>
        </section>

        <section className="lp-sec" id="how">
          <div className="lp-eyebrow">How it works</div>
          <h2>From spreadsheet to signed-off in four steps</h2>
          <div className="lp-steps">
            {STEPS.map((s) => (
              <article key={s.n} className="lp-step">
                <span className="lp-step-n">{s.n}</span>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="lp-sec" id="rules">
          <div className="lp-eyebrow">Guardrails</div>
          <h2>The AI reads replies. Fixed rules make every call.</h2>
          <p className="lp-lede">Creators write in their own words, and the reader turns each reply into plain signals. Every fee decision is made by fixed rules checked against your approved maximum, so no wording can talk the system past it.</p>
          <div className="lp-rules">
            {RULES.map(([t, d]) => (
              <div key={t} className="lp-rule">
                <span className="lp-tick"><Icon name="check" size={14} /></span>
                <div><b>{t}</b><p>{d}</p></div>
              </div>
            ))}
          </div>
        </section>

        <section className="lp-sec lp-split" id="summary">
          <div>
            <div className="lp-eyebrow">Reporting</div>
            <h2>One email. Everyone accounted for.</h2>
            <p className="lp-lede">When every invitation is settled, the manager gets a single summary with one line per invitation. Anything that needs a decision arrives separately as <code>ESCALATION [INV-004]</code>, and you can approve or decline it from the console.</p>
            <Link className="lp-dark" href="/app">See it with your roster <span aria-hidden>→</span></Link>
          </div>
          <div className="lp-mail" aria-label="Example summary email">
            <div className="lp-mail-bar"><i /><i /><i /></div>
            <div className="lp-mail-head">
              <div><span>From</span>Glowleaf outreach</div>
              <div><span>Subject</span><b>Creator outreach summary</b></div>
            </div>
            <pre className="lp-mail-body">
              {["INV-001 | CONFIRMED | 12000", "INV-002 | DECLINED | -", "INV-003 | NO_RESPONSE | -", "INV-004 | ESCALATED | -"].map((l, i) => (
                <span key={l} style={{ animationDelay: `${0.4 + i * 0.35}s` }}>{l}{"\n"}</span>
              ))}
            </pre>
          </div>
        </section>

        <section className="lp-sec" id="api">
          <div className="lp-eyebrow">For developers</div>
          <h2>A small, predictable API</h2>
          <div className="lp-code">
            <pre>{`# start outreach
curl -F "file=@roster.xlsx" https://glowleaf-eta.vercel.app/api/campaigns

# a creator replies
curl -X POST .../api/campaigns/{id}/replies \\
  -H 'content-type: application/json' \\
  -d '{"invite_id":"INV-001","body":"Could you do 12000?"}'

# summary, one line per invitation
curl .../api/campaigns/{id}/summary`}</pre>
          </div>
        </section>

        <section className="lp-band">
          <h2>Your next campaign could be locked by lunch.</h2>
          <div className="lp-ctas">
            <Link className="lp-dark" href="/app">Open the console <span aria-hidden>→</span></Link>
            <a className="lp-light" href="/api/template"><Icon name="sheet" size={15} />Roster template</a>
          </div>
        </section>

        <footer className="lp-foot">
          <span className="lp-logo sm"><span className="lp-mark"><Icon name="leaf" size={13} /></span>Glowleaf</span>
          <span>Creator partnerships for a Mumbai skincare brand · built for the Mesa mid-term</span>
        </footer>
      </div>
    </div>
  );
}
