"use client";

// A continuously scrolling, concave 3D ribbon of creator cards (like looking along the inside of a cylinder).

import { useEffect, useRef } from "react";
import Link from "next/link";

type Card = { img: string; name: string; niche: string; status: string; tone: "ok" | "info" | "warn" | "grey" };

// Photos: Unsplash (Unsplash License), resized and self-hosted in /public/creators.
const CARDS: Card[] = [
  { img: "c01", name: "@riya.glows", niche: "Skincare · 82k", status: "Confirmed · ₹12,000", tone: "ok" },
  { img: "c02", name: "@smileswithsam", niche: "Lifestyle · 64k", status: "Invite sent", tone: "info" },
  { img: "c03", name: "@dev.grooms", niche: "Men's grooming · 41k", status: "Best offer · ₹9,000", tone: "info" },
  { img: "c04", name: "@spa.sundays", niche: "Self-care · 57k", status: "Needs your call", tone: "warn" },
  { img: "c05", name: "@melanin.routine", niche: "Beauty · 120k", status: "Confirmed · ₹14,000", tone: "ok" },
  { img: "c06", name: "@outdoors.ana", niche: "Travel · 38k", status: "Reminder sent", tone: "grey" },
  { img: "c07", name: "@golden.hour.skin", niche: "Skincare · 73k", status: "Confirmed · ₹11,000", tone: "ok" },
  { img: "c08", name: "@makeup.drawer", niche: "Makeup · 95k", status: "Clarifying", tone: "info" },
  { img: "c09", name: "@clean.mira", niche: "Wellness · 29k", status: "Confirmed · ₹8,500", tone: "ok" },
  { img: "c10", name: "@redhead.rituals", niche: "Beauty · 66k", status: "Declined politely", tone: "grey" },
  { img: "c11", name: "@studio.lin", niche: "Minimal skin · 47k", status: "Confirmed · ₹10,000", tone: "ok" },
  { img: "c12", name: "@arjun.daily", niche: "Lifestyle · 52k", status: "Invite sent", tone: "info" },
];

const CARD_W = 168;
const GAP = 18;

export default function Ribbon() {
  const wrap = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLAnchorElement | null)[]>([]);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let cardW = CARD_W;
    let step = CARD_W + GAP;
    let total = CARDS.length * 2 * step; // track is the list twice
    let offset = 0;
    let speed = 0.45; // px per frame
    let target = speed;
    let raf = 0;
    let width = el.clientWidth;
    let hovered = -1;
    const lift = new Array(CARDS.length * 2).fill(0);
    let tiltX = 0, tiltY = 0, curX = 0, curY = 0;

    const measure = () => {
      width = el.clientWidth;
      cardW = items.current[0]?.offsetWidth || CARD_W;
      step = cardW + (width < 640 ? 12 : GAP);
      total = CARDS.length * 2 * step;
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);

    const layout = () => {
      const half = Math.max(width / 2, 320);
      const depth = Math.min(150, width * 0.12);
      items.current.forEach((node, i) => {
        if (!node) return;
        let x = i * step - offset;
        x = ((x % total) + total) % total; // wrap 0..total
        x -= total / 2; // centre the track
        const n = Math.max(-1.5, Math.min(1.5, (x + cardW / 2) / half));
        const a = Math.abs(n);
        const z = a * a * depth; // edges come forward
        const rot = -n * 26; // edges turn to face the centre
        lift[i] += ((i === hovered ? 1 : 0) - lift[i]) * 0.15;
        const y = -a * a * 10 - lift[i] * 18;
        node.style.transform = `translate3d(${x}px, ${y}px, ${z + lift[i] * 60}px) rotateY(${rot * (1 - lift[i] * 0.6)}deg)`;
        node.style.opacity = a > 1.4 ? String(Math.max(0, (1.5 - a) * 10)) : "1";
        node.style.zIndex = String(Math.round(a * 100));
      });
    };

    const tick = () => {
      speed += (target - speed) * 0.06;
      offset += speed;
      curX += (tiltX - curX) * 0.06;
      curY += (tiltY - curY) * 0.06;
      if (stage.current) stage.current.style.transform = `rotateX(${curX}deg) rotateY(${curY}deg)`;
      layout();
      raf = requestAnimationFrame(tick);
    };

    const slow = () => (target = 0.08);
    const go = () => {
      target = 0.45;
      hovered = -1;
    };
    const onMove = (e: PointerEvent) => {
      tiltX = (e.clientY / window.innerHeight - 0.5) * -10;
      tiltY = (e.clientX / window.innerWidth - 0.5) * 12;
    };
    const onOver = (e: Event) => {
      const card = (e.target as HTMLElement).closest(".rcard");
      hovered = card ? items.current.indexOf(card as HTMLAnchorElement) : -1;
    };
    el.addEventListener("mouseenter", slow);
    el.addEventListener("mouseleave", go);
    el.addEventListener("pointerover", onOver);
    window.addEventListener("pointermove", onMove);

    if (reduce) layout();
    else raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener("mouseenter", slow);
      el.removeEventListener("mouseleave", go);
      el.removeEventListener("pointerover", onOver);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  const list = [...CARDS, ...CARDS];
  return (
    <div className="ribbon" ref={wrap} aria-label="Creators in a Glowleaf campaign. Select one to open the conversation.">
      <div className="ribbon-stage" ref={stage}>
        {list.map((c, i) => (
          <Link
            key={i}
            href={`/app?creator=${c.img}`}
            className="rcard"
            ref={(n) => {
              items.current[i] = n;
            }}
            aria-label={`${c.name}, ${c.status}. Open the conversation`}
            aria-hidden={i >= CARDS.length || undefined}
            tabIndex={i >= CARDS.length ? -1 : undefined}
            draggable={false}
          >
            <img className="rcard-art" src={`/creators/${c.img}.jpg`} alt="" width={336} height={476} loading={i < 8 ? "eager" : "lazy"} decoding="async" draggable={false} />
            <span className={`rchip ${c.tone}`}><i />{c.status}</span>
            <div className="rcard-foot">
              <b>{c.name}</b>
              <span>{c.niche}</span>
            </div>
            <span className="rcard-cta">Open chat →</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
