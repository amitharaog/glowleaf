"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Email = { id: string; at: string; to: string; subject: string; body: string; invite_id: string | null; kind: string; delivery: string; delivery_note?: string };
type Hist = { at: string; from: "system" | "creator"; text: string; action?: string };
type Inv = {
  invite_id: string; creator_name: string; creator_email: string; campaign: string; status: string; fee: number | null;
  standard_fee: number; max_fee: number; current_offer: number; reason: string; history: Hist[];
};
type View = {
  campaign_id: string; file_name: string; created_at: string; clock: string; status: string;
  counts: Record<string, number>; invitations: Inv[]; summary: { subject: string; lines: string[]; text: string } | null; emails: Email[];
};
type Problem = { sheet: string; row: number | null; message: string };
type CampaignRow = { campaign_id: string; file_name: string; created_at: string; status: string; counts: Record<string, number> };

const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
const OPEN = ["INVITED", "AWAITING_CLARIFICATION", "COUNTER_OFFERED"];

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [fast, setFast] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ error: string; errors?: Problem[]; manager_notified?: string[] } | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [view, setView] = useState<View | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [tab, setTab] = useState<"all" | "manager" | "creators">("all");
  const [list, setList] = useState<CampaignRow[]>([]);
  const [health, setHealth] = useState<{ storage: string; ai_reader: boolean; real_email: boolean } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadList = useCallback(async () => {
    try {
      const r = await fetch("/api/campaigns", { cache: "no-store" });
      const j = await r.json();
      if (j.ok) setList(j.campaigns);
    } catch {}
  }, []);

  const load = useCallback(async (id: string) => {
    const r = await fetch(`/api/campaigns/${id}`, { cache: "no-store" });
    const j = await r.json();
    if (j.ok) setView(j);
  }, []);

  useEffect(() => {
    loadList();
    fetch("/api/health").then((r) => r.json()).then(setHealth).catch(() => {});
    const id = new URLSearchParams(window.location.search).get("c");
    if (id) load(id);
  }, [load, loadList]);

  // Timers (reminders / closing) are evaluated whenever the campaign is read, so poll while it runs.
  useEffect(() => {
    if (!view || view.status === "COMPLETE") return;
    const t = setInterval(() => load(view.campaign_id), 15000);
    return () => clearInterval(t);
  }, [view, load]);

  function select(id: string) {
    history.replaceState(null, "", `?c=${id}`);
    setErr(null);
    setWarnings([]);
    setOpen(null);
    load(id);
  }

  async function upload() {
    if (!file) return;
    setBusy(true);
    setErr(null);
    setWarnings([]);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (fast) fd.append("fast_forward", "1");
      const r = await fetch("/api/campaigns", { method: "POST", body: fd });
      const j = await r.json();
      if (!j.ok) {
        setErr(j);
        setView(null);
        history.replaceState(null, "", "/");
      } else {
        setWarnings(j.warnings ?? []);
        setView(j);
        history.replaceState(null, "", `?c=${j.campaign_id}`);
        loadList();
      }
    } catch {
      setErr({ error: "Could not reach the server. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function sendReply(inviteId: string) {
    if (!view || !draft.trim()) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/campaigns/${view.campaign_id}/replies`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ invite_id: inviteId, body: draft }),
      });
      const j = await r.json();
      if (!j.ok) alert(j.error);
      setDraft("");
      await load(view.campaign_id);
      loadList();
    } finally {
      setBusy(false);
    }
  }

  async function advance(minutes?: number) {
    if (!view) return;
    setBusy(true);
    try {
      await fetch(`/api/campaigns/${view.campaign_id}/advance`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(minutes ? { minutes } : { to_end: true }),
      });
      await load(view.campaign_id);
      loadList();
    } finally {
      setBusy(false);
    }
  }

  const emails = (view?.emails ?? [])
    .filter((e) => (tab === "all" ? true : tab === "manager" ? ["escalation", "summary", "validation_error"].includes(e.kind) : !["escalation", "summary", "validation_error"].includes(e.kind)))
    .slice()
    .reverse();
  const elapsed = view ? Math.max(0, Math.round((Date.parse(view.clock) - Date.parse(view.created_at)) / 60000)) : 0;

  return (
    <div className="wrap">
      <header className="top">
        <div className="logo"><span className="leaf" aria-hidden /> Glowleaf · Creator Outreach</div>
        <div className="row small muted">
          {health && (
            <>
              <span>Reply reader: {health.ai_reader ? "AI + rules" : "rules"}</span>·
              <span>Email: {health.real_email ? "real + outbox" : "simulated outbox"}</span>·
              <span>Storage: {health.storage}</span>
            </>
          )}
        </div>
      </header>

      <div className="grid">
        <main>
          <section className="card">
            <h2>1. Upload the campaign roster</h2>
            <div
              className={`drop ${over ? "over" : ""}`}
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setOver(true); }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]); }}
            >
              <input ref={inputRef} type="file" accept=".xlsx,.xls" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              {file ? <strong>{file.name}</strong> : <span>Drop the roster .xlsx here, or click to choose</span>}
              <div className="small muted">Sheets: <code>Creators</code> and <code>Invitations</code> (an optional <code>Replies</code> sheet plays creator replies for a test run)</div>
            </div>
            <div className="row" style={{ marginTop: 12, justifyContent: "space-between" }}>
              <label className="chk"><input type="checkbox" checked={fast} onChange={(e) => setFast(e.target.checked)} /> Fast-forward the clock (settle silent creators now)</label>
              <div className="row">
                <a className="btn" href="/api/template">Template</a>
                <a className="btn" href="/api/template?demo=1">Demo roster</a>
                <button className="btn primary" disabled={!file || busy} onClick={upload}>{busy ? "Working…" : "Upload & start outreach"}</button>
              </div>
            </div>
          </section>

          {err && (
            <section className="card">
              <div className="alert bad"><strong>{err.error}</strong></div>
              {err.errors && err.errors.length > 0 && (
                <ul className="errors">
                  {err.errors.map((p, i) => (
                    <li key={i}><strong>{p.sheet}{p.row ? `, row ${p.row}` : ""}:</strong> {p.message}</li>
                  ))}
                </ul>
              )}
              <p className="small muted">
                {err.manager_notified?.length ? `The manager was emailed these problems (${err.manager_notified.join(", ")}). ` : ""}
                No email was sent to any creator.
              </p>
            </section>
          )}

          {view && (
            <>
              <section className="card">
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <h2 style={{ margin: 0 }}>2. Outreach · {view.file_name}</h2>
                  <span className={`badge ${view.status === "COMPLETE" ? "b-CONFIRMED" : "b-INVITED"}`}>{view.status === "COMPLETE" ? "Complete" : "In progress"}</span>
                </div>
                <div className="small muted">Campaign <code>{view.campaign_id}</code> · campaign clock: {elapsed} min since upload (everything settles by 110 min)</div>
                {warnings.length > 0 && <div className="alert warn small" style={{ marginTop: 10 }}>{warnings.map((w, i) => <div key={i}>⚠ {w}</div>)}</div>}
                <div className="stats">
                  {Object.entries(view.counts).map(([k, v]) => <span key={k} className={`badge b-${k}`}>{k.replace(/_/g, " ")}: {v}</span>)}
                </div>
                {view.status !== "COMPLETE" && (
                  <div className="row" style={{ marginBottom: 10 }}>
                    <button className="btn" disabled={busy} onClick={() => advance(30)}>Skip ahead 30 min</button>
                    <button className="btn" disabled={busy} onClick={() => advance()}>Settle everything now</button>
                    <button className="btn" disabled={busy} onClick={() => load(view.campaign_id)}>Refresh</button>
                  </div>
                )}
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Invite</th><th>Creator</th><th>Std / Max</th><th>Status</th><th>Fee</th><th>What happened</th></tr></thead>
                    <tbody>
                      {view.invitations.map((i) => (
                        <FragmentRow key={i.invite_id} i={i} open={open === i.invite_id} onToggle={() => { setOpen(open === i.invite_id ? null : i.invite_id); setDraft(""); }}
                          draft={draft} setDraft={setDraft} busy={busy} onSend={() => sendReply(i.invite_id)} />
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="small muted">Click a row to see the thread and reply as that creator.</p>
              </section>

              <section className="card">
                <h2>3. Manager summary</h2>
                {view.summary ? (
                  <>
                    <div className="small muted" style={{ marginBottom: 6 }}>Subject: <strong>{view.summary.subject}</strong></div>
                    <pre className="summary">{view.summary.text}</pre>
                  </>
                ) : (
                  <p className="muted">Sent automatically once every invitation is confirmed, declined, escalated or marked no response.</p>
                )}
              </section>

              <section className="card">
                <h2>Outbox ({view.emails.length})</h2>
                <div className="tabs">
                  {(["all", "manager", "creators"] as const).map((t) => (
                    <button key={t} className={`btn ${tab === t ? "on" : ""}`} onClick={() => setTab(t)}>{t === "all" ? "All" : t === "manager" ? "To manager" : "To creators"}</button>
                  ))}
                </div>
                {emails.map((e) => (
                  <details key={e.id} className="email">
                    <summary>
                      <span className="subj">{e.subject}</span>
                      <span className="small muted">to {e.to} · {new Date(e.at).toLocaleTimeString()} · {e.delivery}{e.delivery_note ? ` (${e.delivery_note})` : ""}</span>
                    </summary>
                    <pre>{e.body}</pre>
                  </details>
                ))}
              </section>
            </>
          )}
        </main>

        <aside>
          <section className="card">
            <h2>Recent campaigns</h2>
            {list.length === 0 && <p className="small muted">None yet.</p>}
            {list.map((c) => (
              <a key={c.campaign_id} href={`?c=${c.campaign_id}`} className={`camp ${view?.campaign_id === c.campaign_id ? "on" : ""}`}
                onClick={(e) => { e.preventDefault(); select(c.campaign_id); }}>
                <div className="small"><strong>{c.file_name}</strong></div>
                <div className="small muted">{new Date(c.created_at).toLocaleString()} · {c.status === "COMPLETE" ? "complete" : "in progress"}</div>
              </a>
            ))}
          </section>
          <section className="card small">
            <h2>Rules the system follows</h2>
            <ul style={{ paddingLeft: 18, margin: 0 }}>
              <li>Offer the standard fee on file.</li>
              <li>Agree to any ask up to the approved max.</li>
              <li>Above max: offer the max once, never more; then a polite no.</li>
              <li>Exclusivity / ad usage not in the brief → <code>ESCALATION [INV-…]</code> to the manager.</li>
              <li>Unclear → ask once; still unclear → no.</li>
              <li>Silent → one reminder at 30 min; then no response at 60 min.</li>
              <li>"Don't email me" is always honoured.</li>
              <li>Bad file → manager is told, no creator is emailed.</li>
            </ul>
          </section>
          <section className="card small">
            <h2>API</h2>
            <div><code>POST /api/campaigns</code> roster .xlsx (field <code>file</code>) or JSON</div>
            <div><code>POST /api/campaigns/:id/replies</code> <code>{"{invite_id, body}"}</code></div>
            <div><code>POST /api/campaigns/:id/advance</code> <code>{"{minutes}"}</code></div>
            <div><code>GET /api/campaigns/:id</code> · <code>/summary</code></div>
            <div style={{ marginTop: 6 }}>Details in the <a href="https://github.com/amitharaog/glowleaf#api">README</a>.</div>
          </section>
        </aside>
      </div>
    </div>
  );
}

function FragmentRow({ i, open, onToggle, draft, setDraft, busy, onSend }: {
  i: Inv; open: boolean; onToggle: () => void; draft: string; setDraft: (s: string) => void; busy: boolean; onSend: () => void;
}) {
  const live = OPEN.includes(i.status);
  return (
    <>
      <tr className="inv" onClick={onToggle}>
        <td><strong>{i.invite_id}</strong></td>
        <td>{i.creator_name}<div className="small muted">{i.creator_email}</div></td>
        <td className="small">{inr(i.standard_fee)} / {inr(i.max_fee)}</td>
        <td><span className={`badge b-${i.status}`}>{i.status.replace(/_/g, " ")}</span></td>
        <td>{i.fee !== null ? inr(i.fee) : "–"}</td>
        <td className="small">{i.reason}</td>
      </tr>
      {open && (
        <tr>
          <td colSpan={6}>
            {i.history.map((h, k) => (
              <div key={k} className={`msg ${h.from}`}>
                <div className="small muted">{h.from === "creator" ? "Creator replied" : `Glowleaf (${h.action})`} · {new Date(h.at).toLocaleTimeString()}</div>
                {h.text}
              </div>
            ))}
            <div style={{ marginTop: 10 }}>
              <textarea placeholder={live ? `Type ${i.creator_name || "the creator"}'s reply…` : "This invitation is settled; further replies are recorded but change nothing."} value={draft} onChange={(e) => setDraft(e.target.value)} />
              <div className="row" style={{ marginTop: 6 }}>
                <button className="btn primary" disabled={busy || !draft.trim()} onClick={onSend}>Send as creator</button>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
