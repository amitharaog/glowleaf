"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../icons";
import { Logo } from "../brand";
import { SHOWCASE_AVATARS } from "@/lib/showcase-data";

// ---------- types (mirror the API) ----------
type Email = { id: string; at: string; to: string; subject: string; body: string; invite_id: string | null; kind: string; delivery: string; delivery_note?: string };
type Hist = { at: string; from: "system" | "creator"; text: string; action?: string };
type Inv = {
  invite_id: string; creator_name: string; creator_email: string; campaign: string; status: string; fee: number | null;
  standard_fee: number; max_fee: number; current_offer: number; reason: string; history: Hist[];
  manager_decision: { decision: "approved" | "declined"; fee: number | null; note: string; at: string } | null;
};
type View = {
  campaign_id: string; file_name: string; created_at: string; clock: string; status: string;
  counts: Record<string, number>; invitations: Inv[];
  budget: { committed: number; standard_total: number; max_total: number; saved_vs_max: number; over_max_deals: number };
  awaiting_decision: string[]; summary: { subject: string; lines: string[]; text: string } | null; emails: Email[];
};
type Problem = { sheet: string; row: number | null; message: string };
type UploadError = { error: string; errors?: Problem[]; manager_notified?: string[] };
type CampaignRow = { campaign_id: string; file_name: string; created_at: string; status: string; counts: Record<string, number> };
type Health = { storage: string; ai_reader: boolean; real_email: boolean };
type Mail = { mode: "gmail" | "smtp" | "simulated"; oauth_configured: boolean; connected_as: string | null; sends_to: string | null; allowed_sender: string | null };
type Toast = { id: number; title: string; body?: string; err?: boolean };

// ---------- helpers ----------
const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
const OPEN = ["INVITED", "AWAITING_CLARIFICATION", "COUNTER_OFFERED"];
const MANAGER_KINDS = ["escalation", "summary", "validation_error"];
const WINDOW_MIN = 120;
const LABEL: Record<string, string> = {
  CONFIRMED: "Confirmed",
  DECLINED: "Declined",
  ESCALATED: "Escalated",
  NO_RESPONSE: "No response",
  INVITED: "Awaiting reply",
  AWAITING_CLARIFICATION: "Clarifying",
  COUNTER_OFFERED: "Counter-offered",
};
const KIND: Record<string, string> = {
  invite: "Invite",
  reminder: "Reminder",
  clarification: "Clarification",
  counter_offer: "Counter-offer",
  confirmation: "Confirmation",
  decline: "Close-out",
  holding: "Holding reply",
  escalation: "Escalation",
  summary: "Summary",
  validation_error: "File rejected",
};
const QUICK = ["Yes, count me in!", "Could you do 12000?", "My rate is 25k.", "Hmm, maybe?", "Yes, but I'd want exclusivity.", "Not interested, thanks.", "Please stop emailing me."];

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const dateTime = (iso: string) => new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const fmtSize = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`);

// Floating isometric stack: roster → creator reply → summary.
function LayerStack() {
  return (
    <div className="layers" aria-hidden>
      <div className="layers-rig">
        <div className="layer l1">
          <div className="l-title"><Icon name="sheet" size={11} />roster.xlsx</div>
          {[0, 1, 2, 3].map((r) => (
            <div key={r} className="l-row"><i /><i /><i /><i /></div>
          ))}
        </div>
        <div className="layer l2">
          <div className="l-msg">
            <img src="/creators/c01.jpg" alt="" width={28} height={28} />
            <div><b>@riya.glows</b><span>Could you do ₹12,000?</span></div>
          </div>
          <div className="l-chip ok">Confirmed · ₹12,000</div>
        </div>
        <div className="layer l3">
          <div className="l-title"><Icon name="mail" size={11} />Creator outreach summary</div>
          <div className="l-line"><span>INV-001</span><em className="ok">CONFIRMED</em></div>
          <div className="l-line"><span>INV-002</span><em className="bad">DECLINED</em></div>
          <div className="l-line"><span>INV-004</span><em className="warn">ESCALATED</em></div>
        </div>
      </div>
    </div>
  );
}

// Pointer-driven 3D tilt for raised tiles.
function tilt(e: React.PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  el.style.setProperty("--tx", `${((e.clientY - r.top) / r.height - 0.5) * -10}deg`);
  el.style.setProperty("--ty", `${((e.clientX - r.left) / r.width - 0.5) * 12}deg`);
  el.style.setProperty("--lift", "1");
}
function untilt(e: React.PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  el.style.setProperty("--tx", "0deg");
  el.style.setProperty("--ty", "0deg");
  el.style.setProperty("--lift", "0");
}

function Avatar({ email, name, lg }: { email: string; name: string; lg?: boolean }) {
  const photo = SHOWCASE_AVATARS[email.toLowerCase()];
  if (photo) return <img className={`avatar photo ${lg ? "lg" : ""}`} src={photo} alt="" width={lg ? 40 : 30} height={lg ? 40 : 30} />;
  return <span className={`avatar ${lg ? "lg" : ""}`}>{initials(name || email)}</span>;
}

function Badge({ status }: { status: string }) {
  return (
    <span className={`badge b-${status}`}>
      <span className={`dot d-${status}`} />
      {LABEL[status] ?? status}
    </span>
  );
}

// ---------- page ----------
export default function Console() {
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [fast, setFast] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<UploadError | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [view, setView] = useState<View | null>(null);
  const [showUpload, setShowUpload] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [tab, setTab] = useState<"all" | "manager" | "creators">("all");
  const [list, setList] = useState<CampaignRow[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);
  const [mail, setMail] = useState<Mail | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const toast = useCallback((t: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setToasts((x) => [...x, { ...t, id }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), 4200);
  }, []);

  const loadList = useCallback(async () => {
    try {
      const j = await (await fetch("/api/campaigns", { cache: "no-store" })).json();
      if (j.ok) setList(j.campaigns);
    } catch {}
  }, []);

  const load = useCallback(async (id: string) => {
    try {
      const j = await (await fetch(`/api/campaigns/${id}`, { cache: "no-store" })).json();
      if (j.ok) {
        setView(j);
        setShowUpload(false);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadList();
    fetch("/api/health").then((r) => r.json()).then(setHealth).catch(() => {});
    fetch("/api/mail/status").then((r) => r.json()).then((j) => j.ok && setMail(j)).catch(() => {});
    const mp = new URLSearchParams(window.location.search);
    if (mp.get("mail") === "connected") toast({ title: "Gmail connected", body: "Emails now go out from your account." });
    if (mp.get("mail") === "error") toast({ title: "Gmail not connected", body: mp.get("reason") ?? "Sign-in failed.", err: true });
    if (mp.get("mail")) history.replaceState(null, "", window.location.pathname);
    const params = new URLSearchParams(window.location.search);
    const creator = params.get("creator");
    const id = params.get("c");
    if (creator) {
      // Arrived from a creator card on the landing page: open that creator's conversation.
      fetch(`/api/showcase?card=${encodeURIComponent(creator)}`, { cache: "no-store" })
        .then((r) => r.json())
        .then(async (j) => {
          if (!j.ok) return;
          history.replaceState(null, "", `${window.location.pathname}?c=${j.campaign_id}`);
          await load(j.campaign_id);
          if (j.invite_id) setOpenId(j.invite_id);
          loadList();
        })
        .catch(() => {});
    } else if (id) load(id);
  }, [load, loadList]);

  // With Gmail connected, check the inbox for creator replies while the console is open.
  useEffect(() => {
    if (mail?.mode !== "gmail") return;
    const run = () =>
      fetch("/api/mail/poll", { method: "POST" })
        .then((r) => r.json())
        .then((j) => {
          if (j.applied?.length) {
            for (const a of j.applied) toast({ title: `Email reply · ${a.invite_id}`, body: `"${a.reply.slice(0, 60)}" → ${LABEL[a.status] ?? a.status}` });
            if (view) load(view.campaign_id);
            loadList();
          }
        })
        .catch(() => {});
    run();
    const t = setInterval(run, 20000);
    return () => clearInterval(t);
  }, [mail?.mode, view?.campaign_id, load, loadList, toast]);

  // Reminders and closures are evaluated whenever the campaign is read, so poll while it runs.
  useEffect(() => {
    if (!view || view.status === "COMPLETE") return;
    const t = setInterval(() => load(view.campaign_id), 15000);
    return () => clearInterval(t);
  }, [view, load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function select(id: string) {
    history.replaceState(null, "", `?c=${id}`);
    setErr(null);
    setWarnings([]);
    setOpenId(null);
    load(id);
  }

  function newUpload() {
    setShowUpload(true);
    setFile(null);
    setErr(null);
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 0);
  }

  async function upload() {
    if (!file) return;
    setErr(null);
    setWarnings([]);
    if (file.size > 4 * 1024 * 1024) {
      setErr({ error: `"${file.name}" is larger than 4 MB. A roster should be well under 1 MB; please check you picked the right file.` });
      return;
    }
    setBusy("upload");
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (fast) fd.append("fast_forward", "1");
      const res = await fetch("/api/campaigns", { method: "POST", body: fd });
      const j = await res.json().catch(() => ({ ok: false, error: res.status === 413 ? "The file is too large to upload." : `The server returned an unexpected response (${res.status}). Please try again.` }));
      if (!j.ok) {
        setErr(j);
        setView(null);
        history.replaceState(null, "", window.location.pathname);
      } else {
        setWarnings(j.warnings ?? []);
        setView(j);
        setShowUpload(false);
        setFile(null);
        history.replaceState(null, "", `?c=${j.campaign_id}`);
        loadList();
        if (j.mode !== "live" && mail?.mode === "gmail")
          toast({ title: "Simulation: no real emails sent", body: j.mode === "scripted_replies" ? "This file has a Replies sheet of pretend replies, so it ran in the console only." : "Fast-forward runs stay in the console only." });
        else
          toast({ title: "Outreach started", body: `${j.invitations.length} invitation${j.invitations.length === 1 ? "" : "s"} sent${mail?.mode === "gmail" ? ` by email to ${mail.sends_to}` : ""}.` });
      }
    } catch {
      setErr({ error: "Could not reach the server. Please try again." });
    } finally {
      setBusy(null);
    }
  }

  async function sendReply(inviteId: string, body: string) {
    if (!view || !body.trim()) return false;
    setBusy("reply");
    try {
      const j = await (
        await fetch(`/api/campaigns/${view.campaign_id}/replies`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ invite_id: inviteId, body }),
        })
      ).json();
      if (!j.ok) toast({ title: "Reply not processed", body: j.error, err: true });
      else toast({ title: `${inviteId} · ${LABEL[j.status] ?? j.status}`, body: j.reason });
      await load(view.campaign_id);
      loadList();
      return Boolean(j.ok);
    } finally {
      setBusy(null);
    }
  }

  async function decide(inviteId: string, decision: "approve" | "decline", fee: number | null, note: string) {
    if (!view) return false;
    setBusy("decide");
    try {
      const j = await (
        await fetch(`/api/campaigns/${view.campaign_id}/escalations/${inviteId}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ decision, fee, note }),
        })
      ).json();
      if (!j.ok) toast({ title: "Decision not saved", body: j.error, err: true });
      else toast({ title: `${inviteId} · ${decision === "approve" ? "Approved" : "Declined"}`, body: "The creator has been emailed." });
      await load(view.campaign_id);
      return Boolean(j.ok);
    } finally {
      setBusy(null);
    }
  }

  async function advance(minutes?: number) {
    if (!view) return;
    setBusy(minutes ? "skip" : "settle");
    try {
      const j = await (
        await fetch(`/api/campaigns/${view.campaign_id}/advance`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(minutes ? { minutes } : { to_end: true }),
        })
      ).json();
      if (j.ok) toast({ title: minutes ? `Skipped ahead ${minutes} min` : "Campaign settled", body: `${j.new_emails.length} email${j.new_emails.length === 1 ? "" : "s"} sent.` });
      await load(view.campaign_id);
      loadList();
    } finally {
      setBusy(null);
    }
  }

  const opened = view?.invitations.find((i) => i.invite_id === openId) ?? null;

  return (
    <div className="console">
      <div className="console-frame">
      <header className="appbar">
        <div className="appbar-in">
          <a className="brand" href="/welcome" aria-label="About Luméra">
            <Logo size={28} />
          </a>
          <span className="brand-sep" />
          <span className="brand-sub">Creator partnerships · Glowleaf Skincare</span>
          <div className="appbar-right">
            {health && (
              <>
                <span className="sys" title="How creator replies are read"><i className="on" />Reader: {health.ai_reader ? "AI + rules" : "Rules"}</span>
                {mail?.mode === "gmail" ? (
                  <span className="sys" title={`Sending from ${mail.connected_as} to ${mail.sends_to}; replies are read from the inbox`}><i className="on" />Gmail: {mail.connected_as} → {mail.sends_to}</span>
                ) : mail?.oauth_configured ? (
                  <a className="sys" href="/api/mail/connect" title={mail.allowed_sender ? `Sign in as ${mail.allowed_sender}` : "Connect a Gmail account"}><i />Email: simulated · Connect Gmail</a>
                ) : (
                  <span className="sys" title="Email delivery"><i className={health.real_email ? "on" : ""} />Email: {health.real_email ? "Live" : "Simulated"}</span>
                )}
                <span className="sys" title="Where campaigns are stored"><i className={health.storage === "postgres" ? "on" : ""} />{health.storage === "postgres" ? "Database" : "In-memory"}</span>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="page">
        <div className="page-head">
          <div>
            <div className="eyebrow">Campaign outreach</div>
            <h1>{view && !showUpload ? view.invitations[0]?.campaign ?? view.file_name : "Lock creator deals in a day"}</h1>
            <p className="lede">
              {view && !showUpload
                ? "Every invitation below is handled within the approved fee range. You'll get one summary email when they're all settled."
                : "Upload the roster. Glowleaf invites each creator, negotiates within the approved fee, escalates what needs your call, and reports back once."}
            </p>
          </div>
          <LayerStack />
          <div className="btn-row head-actions">
            <a className="btn" href="/api/template?demo=1"><Icon name="sheet" />Demo roster</a>
            {view && !showUpload && <button className="btn primary" onClick={newUpload}><Icon name="plus" />New upload</button>}
          </div>
        </div>

        <div className="layout">
          <main className="stack">
            {showUpload && (
              <section className="panel upload slab-tilt" aria-label="Upload roster" onPointerMove={tilt} onPointerLeave={untilt}>
                <div className="upload-main">
                  {file ? (
                    <div className="file-chip">
                      <span className="ficon"><Icon name="sheet" size={18} /></span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="fname">{file.name}</div>
                        <div className="fmeta">{fmtSize(file.size)} · ready to upload</div>
                      </div>
                      <button className="btn ghost sm icon" onClick={() => setFile(null)} aria-label="Remove file"><Icon name="x" size={14} /></button>
                    </div>
                  ) : (
                    <div
                      onPointerMove={tilt}
                      onPointerLeave={untilt}
                      className={`drop ${over ? "over" : ""}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => inputRef.current?.click()}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
                      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
                      onDragLeave={() => setOver(false)}
                      onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files[0]) { setFile(e.dataTransfer.files[0]); setErr(null); } }}
                    >
                      <div className="drop-icon"><Icon name="upload" size={20} /></div>
                      <div className="drop-title">Drop the roster here, or browse</div>
                      <div className="drop-hint">Excel workbook (.xlsx) with Creators and Invitations sheets</div>
                    </div>
                  )}
                  <input ref={inputRef} type="file" accept=".xlsx,.xls" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setErr(null); e.target.value = ""; }} />
                  <div className="upload-actions">
                    <label className="check">
                      <input type="checkbox" checked={fast} onChange={(e) => setFast(e.target.checked)} />
                      Fast-forward the clock (test mode)
                    </label>
                    <div className="btn-row">
                      {view && <button className="btn ghost" onClick={() => setShowUpload(false)}>Cancel</button>}
                      <button className="btn primary" disabled={!file || busy === "upload"} onClick={upload}>
                        {busy === "upload" ? <Icon name="loader" className="spin" /> : <Icon name="send" />}
                        {busy === "upload" ? "Validating…" : "Upload & start outreach"}
                      </button>
                    </div>
                  </div>
                </div>
                <aside className="upload-side">
                  <div className="panel-title">What happens next</div>
                  <ol className="steps">
                    <li><span className="step-n">1</span><div><b>File is checked first</b>If anything is missing or doesn&apos;t add up, you&apos;re told what. No creator is contacted.</div></li>
                    <li><span className="step-n">2</span><div><b>Creators are invited</b>Each one is offered their standard fee by email.</div></li>
                    <li><span className="step-n">3</span><div><b>Replies are negotiated</b>Within the approved maximum, never above it. Exclusivity and ad-usage requests come to you.</div></li>
                    <li><span className="step-n">4</span><div><b>One summary, within two hours</b>Every creator confirmed or clearly accounted for.</div></li>
                  </ol>
                </aside>
              </section>
            )}

            {err && <UploadErrorPanel err={err} />}

            {view && !showUpload && (
              <>
                {warnings.length > 0 && (
                  <div className="alert warn">
                    <Icon name="alert" size={18} />
                    <div>
                      <div className="alert-title">Started, with {warnings.length} note{warnings.length === 1 ? "" : "s"}</div>
                      {warnings.map((w, i) => <div className="alert-body" key={i}>{w}</div>)}
                    </div>
                  </div>
                )}
                {view.awaiting_decision?.length > 0 && (
                  <div className="alert warn attention">
                    <Icon name="alert" size={18} style={{ flex: "none", marginTop: 1 }} />
                    <div style={{ flex: 1 }}>
                      <div className="alert-title">{view.awaiting_decision.length} request{view.awaiting_decision.length === 1 ? " needs" : "s need"} your decision</div>
                      <div className="alert-body">Creators asked for terms the brief doesn&apos;t cover. Nothing has been agreed or refused on your behalf.</div>
                    </div>
                    <div className="btn-row">
                      {view.awaiting_decision.map((id) => (
                        <button key={id} className="btn sm" onClick={() => setOpenId(id)}>Review {id}</button>
                      ))}
                    </div>
                  </div>
                )}
                <CampaignHeader view={view} busy={busy} onAdvance={advance} onRefresh={() => load(view.campaign_id)} />
                <InvitationsTable view={view} openId={openId} onOpen={setOpenId} />
                <div className="split">
                  <SummaryPanel view={view} onCopy={() => toast({ title: "Summary copied" })} />
                  <OutboxPanel emails={view.emails} tab={tab} setTab={setTab} />
                </div>
              </>
            )}
          </main>

          <aside className="stack">
            <section className="panel">
              <div className="panel-head"><h3 className="panel-title">Recent campaigns</h3><span className="faint" style={{ fontSize: 12 }}>{list.length}</span></div>
              {list.length === 0 ? (
                <div className="empty"><div className="ic"><Icon name="inbox" /></div>No campaigns yet</div>
              ) : (
                <div className="rail-list">
                  {(showAll ? list : list.slice(0, 5)).map((c) => {
                    const total = Object.values(c.counts).reduce((a, b) => a + b, 0);
                    return (
                      <button key={c.campaign_id} className={`rail-item ${view?.campaign_id === c.campaign_id && !showUpload ? "on" : ""}`} onClick={() => select(c.campaign_id)}>
                        <span className={`dot ${c.status === "COMPLETE" ? "d-CONFIRMED" : "d-OPEN"}`} />
                        <span className="ri-main">
                          <span className="ri-name" style={{ display: "block" }}>{c.file_name}</span>
                          <span className="ri-meta">{dateTime(c.created_at)} · {total} invite{total === 1 ? "" : "s"}</span>
                        </span>
                        <Icon name="chevron" size={14} className="chev" />
                      </button>
                    );
                  })}
                  {list.length > 5 && (
                    <button className="btn ghost sm show-all" onClick={() => setShowAll(!showAll)}>
                      {showAll ? "Show fewer" : `Show all ${list.length}`}
                    </button>
                  )}
                </div>
              )}
            </section>

            <section className="panel">
              <div className="panel-head"><h3 className="panel-title"><Icon name="shield" size={15} />Negotiation policy</h3></div>
              <ul className="policy">
                <li><Icon name="check" size={14} />Every creator is offered the standard fee on file.</li>
                <li><Icon name="check" size={14} />Asks up to the approved maximum are agreed.</li>
                <li><Icon name="check" size={14} />Above the maximum: one offer at the maximum, then a polite no.</li>
                <li><Icon name="check" size={14} />Exclusivity or ad-usage requests not in the brief are escalated to you.</li>
                <li><Icon name="check" size={14} />Unclear replies get one clarification, then count as a no.</li>
                <li><Icon name="check" size={14} />Silence: one reminder at 30 min, closed at 60 min.</li>
                <li><Icon name="check" size={14} />&ldquo;Don&apos;t email me&rdquo; is always honoured.</li>
              </ul>
            </section>

            <section className="panel">
              <div className="panel-head"><h3 className="panel-title"><Icon name="code" size={15} />API</h3></div>
              <div className="api">
                <div>Upload a roster (multipart field <span className="mono">file</span>)<code>POST /api/campaigns</code></div>
                <div>Creator reply<code>POST /api/campaigns/:id/replies</code></div>
                <div>Advance the clock<code>POST /api/campaigns/:id/advance</code></div>
                <div>Status and summary<code>GET /api/campaigns/:id</code></div>
              </div>
            </section>
          </aside>
        </div>
      </div>
      </div>

      {opened && view && (
        <ThreadDrawer
          inv={opened}
          busy={busy === "reply"}
          onClose={() => setOpenId(null)}
          onSend={(body) => sendReply(opened.invite_id, body)}
          deciding={busy === "decide"}
          onDecide={(d, fee, note) => decide(opened.invite_id, d, fee, note)}
        />
      )}

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.err ? "err" : ""}`}>
            <Icon name={t.err ? "alert" : "check"} size={16} style={{ marginTop: 2, flex: "none" }} />
            <div><b>{t.title}</b>{t.body && <span style={{ opacity: 0.8 }}>{t.body}</span>}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- sections ----------

function UploadErrorPanel({ err }: { err: UploadError }) {
  return (
    <section className="panel">
      <div className="alert bad" style={{ borderRadius: "14px 14px 0 0", border: 0 }}>
        <Icon name="alert" size={18} style={{ flex: "none", marginTop: 1 }} />
        <div>
          <div className="alert-title">{err.error}</div>
          <div className="alert-body">
            No email was sent to any creator.
            {err.manager_notified?.length ? ` The manager (${err.manager_notified.join(", ")}) has been emailed this list.` : ""}
          </div>
        </div>
      </div>
      {err.errors && err.errors.length > 0 && (
        <div className="table-wrap">
          <table className="grid problems" style={{ minWidth: 0 }}>
            <thead><tr><th>Sheet</th><th>Row</th><th>Problem</th></tr></thead>
            <tbody>
              {err.errors.map((p, i) => (
                <tr key={i} style={{ cursor: "default" }}>
                  <td style={{ whiteSpace: "nowrap" }}>{p.sheet}</td>
                  <td className="num muted">{p.row ?? "–"}</td>
                  <td>{p.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function CampaignHeader({ view, busy, onAdvance, onRefresh }: { view: View; busy: string | null; onAdvance: (m?: number) => void; onRefresh: () => void }) {
  const done = view.status === "COMPLETE";
  const elapsed = Math.max(0, Math.round((Date.parse(view.clock) - Date.parse(view.created_at)) / 60000));
  const pct = done ? 100 : Math.min(100, (elapsed / WINDOW_MIN) * 100);
  const c = view.counts;
  const open = OPEN.reduce((a, k) => a + (c[k] ?? 0), 0);
  const committed = view.budget?.committed ?? 0;
  const kpis: { key: string; label: string; value: number | string; note?: string }[] = [
    { key: "CONFIRMED", label: "Confirmed", value: c.CONFIRMED ?? 0, note: committed ? `${inr(committed)} committed` : undefined },
    {
      key: "ESCALATED",
      label: "Needs your call",
      value: view.awaiting_decision?.length ?? c.ESCALATED ?? 0,
      note: c.ESCALATED ? `${c.ESCALATED} escalated · ${(c.ESCALATED ?? 0) - (view.awaiting_decision?.length ?? 0)} decided` : undefined,
    },
    { key: "DECLINED", label: "Declined", value: c.DECLINED ?? 0 },
    { key: "NO_RESPONSE", label: "No response", value: c.NO_RESPONSE ?? 0 },
    { key: "OPEN", label: "In progress", value: open },
  ];
  return (
    <section className="panel">
      <div className="camp-head">
        <div>
          <div className="camp-title">
            <h2>Outreach progress</h2>
            <span className={`badge ${done ? "b-COMPLETE" : "b-OPEN"}`}><span className={`dot ${done ? "d-CONFIRMED" : "d-OPEN"}`} />{done ? "Complete" : "In progress"}</span>
          </div>
          <div className="camp-meta">
            <span><Icon name="sheet" size={13} />{view.file_name}</span>
            <span><Icon name="hash" size={13} /><span className="mono">{view.campaign_id}</span></span>
            <span><Icon name="calendar" size={13} />Uploaded {dateTime(view.created_at)}</span>
            <span><Icon name="mail" size={13} />{view.emails.length} emails</span>
          </div>
        </div>
        {!done && (
          <div className="btn-row">
            <button className="btn ghost icon" onClick={onRefresh} aria-label="Refresh" title="Refresh"><Icon name="refresh" /></button>
            <button className="btn" disabled={!!busy} onClick={() => onAdvance(30)} title="Move the campaign clock forward 30 minutes">
              {busy === "skip" ? <Icon name="loader" className="spin" /> : <Icon name="clock" />}Skip 30 min
            </button>
            <button className="btn primary" disabled={!!busy} onClick={() => onAdvance()} title="Run the clock until every invitation is settled">
              {busy === "settle" ? <Icon name="loader" className="spin" /> : <Icon name="forward" />}Settle now
            </button>
          </div>
        )}
      </div>
      <div className="clock">
        <div className="clock-bar"><div className="clock-fill" style={{ width: `${pct}%` }} /></div>
        <div className="clock-labels">
          <span>{done ? `Settled ${view.emails.find((e) => e.kind === "summary") ? `at ${time(view.emails.filter((e) => e.kind === "summary").at(-1)!.at)}` : ""}` : `${elapsed} min elapsed`}</span>
          <span>2-hour window</span>
        </div>
      </div>
      <div className="kpis">
        {kpis.map((k) => (
          <div className="kpi" key={k.key} onPointerMove={tilt} onPointerLeave={untilt}>
            <div className="kpi-label"><span className={`dot d-${k.key}`} />{k.label}</div>
            <div className="kpi-value num">{k.value}</div>
            <div className="kpi-note">{k.note ?? "\u00a0"}</div>
          </div>
        ))}
      </div>
      {view.budget && <BudgetStrip b={view.budget} />}
    </section>
  );
}

function BudgetStrip({ b }: { b: View["budget"] }) {
  const pct = b.max_total ? Math.min(100, (b.committed / b.max_total) * 100) : 0;
  const stdPct = b.max_total ? Math.min(100, (b.standard_total / b.max_total) * 100) : 0;
  return (
    <div className="budget">
      <div className="budget-top">
        <div className="budget-title">Budget</div>
        <div className="budget-figs">
          <span><b className="num">{inr(b.committed)}</b> committed</span>
          <span className="muted">of <span className="num">{inr(b.max_total)}</span> approved ceiling</span>
          {b.saved_vs_max > 0 && <span className="saving"><Icon name="check" size={12} /><span className="num">{inr(b.saved_vs_max)}</span> under max on confirmed deals</span>}
          <span className="pill-ok"><Icon name="shield" size={12} />{b.over_max_deals === 0 ? "No deal above approved max" : `${b.over_max_deals} above max`}</span>
        </div>
      </div>
      <div className="budget-bar" title={`Standard fees total ${inr(b.standard_total)}`}>
        <div className="budget-fill" style={{ width: `${pct}%` }} />
        <div className="budget-mark" style={{ left: `${stdPct}%` }} />
      </div>
      <div className="clock-labels"><span>₹0</span><span>Standard total {inr(b.standard_total)} ▲</span><span>{inr(b.max_total)}</span></div>
    </div>
  );
}

function FeeRange({ i }: { i: Inv }) {
  const span = Math.max(1, i.max_fee - i.standard_fee);
  const value = i.status === "CONFIRMED" && i.fee !== null ? i.fee : i.current_offer;
  const pos = Math.min(100, Math.max(0, ((value - i.standard_fee) / span) * 100));
  return (
    <div className={`range ${i.status === "CONFIRMED" ? "ok" : OPEN.includes(i.status) ? "" : "idle"}`} title={`Standard ${inr(i.standard_fee)} · approved max ${inr(i.max_fee)}`}>
      <div className="range-track">
        <div className="range-fill" style={{ width: `${pos}%` }} />
        <div className="range-pin" style={{ left: `${pos}%` }} />
      </div>
      <div className="range-labels num"><span>{inr(i.standard_fee)}</span><span>{inr(i.max_fee)}</span></div>
    </div>
  );
}

const FILTERS: { key: string; label: string; match: (s: string) => boolean }[] = [
  { key: "all", label: "All", match: () => true },
  { key: "open", label: "In progress", match: (s) => OPEN.includes(s) },
  { key: "CONFIRMED", label: "Confirmed", match: (s) => s === "CONFIRMED" },
  { key: "ESCALATED", label: "Escalated", match: (s) => s === "ESCALATED" },
  { key: "DECLINED", label: "Declined", match: (s) => s === "DECLINED" },
  { key: "NO_RESPONSE", label: "No response", match: (s) => s === "NO_RESPONSE" },
];

function InvitationsTable({ view, openId, onOpen }: { view: View; openId: string | null; onOpen: (id: string) => void }) {
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const f = FILTERS.find((x) => x.key === filter) ?? FILTERS[0];
  const needle = q.trim().toLowerCase();
  const rows = view.invitations.filter(
    (i) => f.match(i.status) && (!needle || `${i.invite_id} ${i.creator_name} ${i.creator_email}`.toLowerCase().includes(needle)),
  );
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h3 className="panel-title">Invitations</h3>
          <div className="panel-sub">Select a creator to see the thread or reply on their behalf.</div>
        </div>
        <a className="btn sm" href={`/api/campaigns/${view.campaign_id}/export`}><Icon name="download" size={13} />Export CSV</a>
      </div>
      <div className="toolbar">
        <div className="seg" role="tablist" aria-label="Filter by status">
          {FILTERS.map((x) => {
            const n = view.invitations.filter((i) => x.match(i.status)).length;
            if (x.key !== "all" && n === 0) return null;
            return (
              <button key={x.key} role="tab" aria-selected={filter === x.key} className={filter === x.key ? "on" : ""} onClick={() => setFilter(x.key)}>
                {x.label} <span className="faint num">{n}</span>
              </button>
            );
          })}
        </div>
        <label className="search">
          <Icon name="search" size={14} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search creator or invite" aria-label="Search invitations" />
        </label>
      </div>
      <div className="table-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th>Invite</th>
              <th>Creator</th>
              <th>Status</th>
              <th>Fee range</th>
              <th className="r">Agreed fee</th>
              <th>Latest</th>
              <th aria-label="Open" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr style={{ cursor: "default" }}><td colSpan={7}><div className="empty" style={{ padding: 18 }}>No invitations match.</div></td></tr>
            )}
            {rows.map((i) => (
              <tr
                key={i.invite_id}
                className={openId === i.invite_id ? "sel" : ""}
                onClick={() => onOpen(i.invite_id)}
                tabIndex={0}
                onKeyDown={(e) => e.key === "Enter" && onOpen(i.invite_id)}
              >
                <td><span className="inv-id">{i.invite_id}</span></td>
                <td>
                  <div className="who">
                    <Avatar email={i.creator_email} name={i.creator_name} />
                    <div style={{ minWidth: 0 }}>
                      <div className="who-name">{i.creator_name || "—"}</div>
                      <div className="who-mail">{i.creator_email}</div>
                    </div>
                  </div>
                </td>
                <td><Badge status={i.status} /></td>
                <td><FeeRange i={i} /></td>
                <td className="r num" style={{ fontWeight: 600 }}>
                  {i.fee !== null ? inr(i.fee) : i.manager_decision?.decision === "approved" && i.manager_decision.fee ? <span title="Approved by you after escalation">{inr(i.manager_decision.fee)}<span className="faint" style={{ fontWeight: 400 }}> · approved</span></span> : i.manager_decision?.decision === "declined" ? <span className="faint" style={{ fontWeight: 400 }}>you declined</span> : <span className="faint">—</span>}
                </td>
                <td><div className="reason" title={i.reason}>{i.reason}</div></td>
                <td className="r"><Icon name="chevron" className="chev" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function SummaryPanel({ view, onCopy }: { view: View; onCopy: () => void }) {
  const summaries = view.emails.filter((e) => e.kind === "summary");
  const last = summaries.at(-1);
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h3 className="panel-title"><Icon name="mail" size={15} />Manager summary</h3>
          <div className="panel-sub">Sent once every invitation is settled</div>
        </div>
        {view.summary && (
          <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(view.summary!.text); onCopy(); }}>
            <Icon name="copy" size={13} />Copy
          </button>
        )}
      </div>
      {view.summary ? (
        <>
          <dl className="mail-head">
            <dt>Subject</dt><dd><strong>{view.summary.subject}</strong></dd>
            <dt>To</dt><dd>{summaries.map((s) => s.to).join(", ")}</dd>
            {last && (<><dt>Sent</dt><dd>{dateTime(last.at)}</dd></>)}
          </dl>
          <div>
            {view.invitations.map((i, k) => (
              <div className="sum-line" key={i.invite_id}>
                <span className="mono" style={{ fontSize: 12.5 }}>{view.summary!.lines[k]}</span>
                <span />
                <Badge status={i.status} />
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="empty">
          <div className="ic"><Icon name="clock" /></div>
          Waiting on {view.invitations.filter((i) => OPEN.includes(i.status)).length} invitation(s).
          <br />The summary goes out automatically when they&apos;re settled.
        </div>
      )}
    </section>
  );
}

function OutboxPanel({ emails, tab, setTab }: { emails: Email[]; tab: "all" | "manager" | "creators"; setTab: (t: "all" | "manager" | "creators") => void }) {
  const shown = useMemo(
    () =>
      emails
        .filter((e) => (tab === "all" ? true : tab === "manager" ? MANAGER_KINDS.includes(e.kind) : !MANAGER_KINDS.includes(e.kind)))
        .slice()
        .reverse(),
    [emails, tab],
  );
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h3 className="panel-title"><Icon name="inbox" size={15} />Outbox</h3>
          <div className="panel-sub">{emails.length} emails · newest first</div>
        </div>
        <div className="seg" role="tablist">
          {(["all", "manager", "creators"] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
              {t === "all" ? "All" : t === "manager" ? "Manager" : "Creators"}
            </button>
          ))}
        </div>
      </div>
      <div className="log">
        {shown.length === 0 && <div className="empty">Nothing here yet.</div>}
        {shown.map((e) => (
          <details key={e.id} className="log-item">
            <summary>
              <span className="log-subj">{e.subject}</span>
              <span className="log-time">{time(e.at)}</span>
              <span className="log-meta">
                <span className={`tag ${MANAGER_KINDS.includes(e.kind) ? "mgr" : ""}`}>{KIND[e.kind] ?? e.kind}</span>
                <span className="to">to {e.to}</span>
                {e.delivery !== "simulated" && <span className={e.delivery === "failed" ? "err-text" : "faint"} title={e.delivery_note}>· {e.delivery}{e.delivery_note ? ` · ${e.delivery_note}` : ""}</span>}
              </span>
            </summary>
            <pre>{e.body}</pre>
          </details>
        ))}
      </div>
    </section>
  );
}

function DecisionPanel({ inv, busy, onDecide }: { inv: Inv; busy: boolean; onDecide: (d: "approve" | "decline", fee: number | null, note: string) => Promise<boolean> }) {
  const asked = [...inv.history].reverse().find((h) => h.from === "creator");
  const [fee, setFee] = useState(String(inv.current_offer));
  const [note, setNote] = useState("");
  const n = Number(fee.replace(/[^0-9.]/g, ""));
  const over = Number.isFinite(n) && n > inv.max_fee;
  if (inv.manager_decision) {
    const d = inv.manager_decision;
    return (
      <div className={`decided ${d.decision}`}>
        <Icon name={d.decision === "approved" ? "check" : "x"} size={14} style={{ flex: "none", marginTop: 2 }} />
        <div>
          <b>You {d.decision} this request{d.fee ? ` at ${inr(d.fee)}` : ""}</b> · {dateTime(d.at)}
          {d.note && <div className="muted">&ldquo;{d.note}&rdquo;</div>}
        </div>
      </div>
    );
  }
  return (
    <div className="decide">
      <div className="decide-head"><Icon name="alert" size={14} />Your decision is needed</div>
      {asked && <div className="decide-quote">&ldquo;{asked.text.length > 220 ? asked.text.slice(0, 220) + "…" : asked.text}&rdquo;</div>}
      <div className="decide-grid">
        <label>
          <span>Fee to approve</span>
          <div className={`money ${over ? "bad" : ""}`}><span>₹</span><input inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} aria-label="Fee to approve" /></div>
          <small className={over ? "err-text" : "faint"}>{over ? `Above the approved max of ${inr(inv.max_fee)}` : `Up to ${inr(inv.max_fee)} (approved max)`}</small>
        </label>
        <label>
          <span>Note to the creator (optional)</span>
          <input className="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. 3-month category exclusivity is fine" />
        </label>
      </div>
      <div className="btn-row" style={{ justifyContent: "flex-end" }}>
        <button className="btn" disabled={busy} onClick={() => onDecide("decline", null, note)}><Icon name="x" size={14} />Decline request</button>
        <button className="btn primary" disabled={busy || over || !(n > 0)} onClick={() => onDecide("approve", n, note)}>
          {busy ? <Icon name="loader" className="spin" /> : <Icon name="check" size={14} />}Approve at {Number.isFinite(n) && n > 0 ? inr(n) : "—"}
        </button>
      </div>
    </div>
  );
}

function ThreadDrawer({ inv, busy, onClose, onSend, deciding, onDecide }: {
  inv: Inv; busy: boolean; onClose: () => void; onSend: (body: string) => Promise<boolean>;
  deciding: boolean; onDecide: (d: "approve" | "decline", fee: number | null, note: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState("");
  const live = OPEN.includes(inv.status);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [inv.history.length]);
  async function submit() {
    if (await onSend(draft)) setDraft("");
  }
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label={`Thread with ${inv.creator_name}`}>
        <div className="drawer-head">
          <Avatar email={inv.creator_email} name={inv.creator_name} lg />
          <div className="grow">
            <div className="drawer-name">{inv.creator_name || inv.creator_email}</div>
            <div className="muted" style={{ fontSize: 12.5 }}>{inv.creator_email} · <span className="mono">{inv.invite_id}</span></div>
            <div style={{ marginTop: 8 }}><Badge status={inv.status} /></div>
          </div>
          <button className="btn ghost icon" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
        <div className="terms">
          <div><span>Standard</span><b className="num">{inr(inv.standard_fee)}</b></div>
          <div><span>Approved max</span><b className="num">{inr(inv.max_fee)}</b></div>
          <div><span>On the table</span><b className="num">{inr(inv.fee ?? inv.current_offer)}</b></div>
          <div><span>Agreed</span><b className="num">{inv.fee !== null ? inr(inv.fee) : inv.manager_decision?.fee ? inr(inv.manager_decision.fee) : "—"}</b></div>
        </div>
        <div className="decision"><Icon name="shield" size={14} style={{ flex: "none", marginTop: 2, color: "var(--accent-2)" }} />{inv.reason}</div>
        {inv.status === "ESCALATED" && <DecisionPanel key={inv.invite_id} inv={inv} busy={deciding} onDecide={onDecide} />}
        <div className="thread">
          {inv.history.map((h, k) => {
            const me = h.from === "system";
            const [subject, ...rest] = h.text.split("\n\n");
            return (
              <div key={k} className={`bubble ${me ? "me" : "them"}`}>
                <div className="bubble-meta">
                  {me ? <>Glowleaf · {KIND[h.action ?? ""] ?? h.action}</> : <>{inv.creator_name?.split(" ")[0] || "Creator"}</>}
                  <span>· {time(h.at)}</span>
                </div>
                <div className="bubble-body">
                  {me ? (<><div className="bubble-subj">{subject}</div>{rest.join("\n\n")}</>) : h.text}
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>
        {live ? (
          <div className="composer">
            <div className="quick">
              {QUICK.map((q) => <button key={q} className="chip" onClick={() => setDraft(q)}>{q}</button>)}
            </div>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === "Enter" && submit()}
              placeholder={`Write ${inv.creator_name?.split(" ")[0] || "the creator"}'s reply…`}
            />
            <div className="composer-foot">
              <span>Simulates an email reply from the creator · ⌘/Ctrl + Enter to send</span>
              <button className="btn primary" disabled={busy || !draft.trim()} onClick={submit}>
                {busy ? <Icon name="loader" className="spin" /> : <Icon name="send" />}Send reply
              </button>
            </div>
          </div>
        ) : (
          <div className="composer" style={{ fontSize: 12.5, color: "var(--muted)", display: "flex", gap: 8, alignItems: "center" }}>
            <Icon name="check" size={14} />This invitation is settled. Any further replies are logged but don&apos;t change the outcome.
          </div>
        )}
      </aside>
    </>
  );
}
