"use client";

import { useRef } from "react";

const CHAPTERS: [number, string][] = [
  [0, "Landing page and creator cards"],
  [18, "Opening a creator's conversation"],
  [33, "Uploading a roster with mistakes: rejected, nothing sent"],
  [46, "Valid roster: everyone invited at their standard fee"],
  [56, "Ask within the max: confirmed instantly"],
  [73, "Ask above the max: one best offer, then a polite no"],
  [103, "Exclusivity request: escalated, manager approves"],
  [135, "Unclear reply: one clarification"],
  [153, "Silence: reminder, then no response; campaign settles"],
  [163, "The 'Creator outreach summary' email"],
  [172, "Manager inbox, budget and export"],
];

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function Player() {
  const ref = useRef<HTMLVideoElement>(null);
  return (
    <div className="dm-wrap">
      <div className="dm-screen">
        <video ref={ref} controls playsInline preload="metadata" poster="/demo/poster.jpg" width={1440} height={900}>
          <source src="/demo/lumera-demo.mp4" type="video/mp4" />
          <source src="/demo/lumera-demo.webm" type="video/webm" />
          Your browser can&apos;t play this video. <a href="/demo/lumera-demo.mp4">Download it instead</a>.
        </video>
      </div>
      <ol className="dm-chapters">
        {CHAPTERS.map(([t, label]) => (
          <li key={t}>
            <button
              onClick={() => {
                const v = ref.current;
                if (!v) return;
                v.currentTime = t;
                void v.play();
                v.scrollIntoView({ behavior: "smooth", block: "center" });
              }}
            >
              <span className="dm-time">{fmt(t)}</span>
              {label}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
