// Original still-life illustrations for the landing carousel (skincare props + creator portraits).

export type ArtKind = "dropper" | "jar" | "citrus" | "tube" | "leaf" | "drops" | "portrait" | "sun" | "portrait2" | "soap";

export function Art({ kind, id }: { kind: ArtKind; id: string }) {
  const g = (n: string) => `${id}-${n}`;
  switch (kind) {
    case "dropper":
      return (
        <svg viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id={g("bg")} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f6d9c4" /><stop offset="1" stopColor="#e9b593" /></linearGradient>
            <linearGradient id={g("glass")} x1="0" x2="1"><stop offset="0" stopColor="#c77d3e" /><stop offset=".5" stopColor="#e7a560" /><stop offset="1" stopColor="#b66c30" /></linearGradient>
          </defs>
          <rect width="200" height="280" fill={`url(#${g("bg")})`} />
          <ellipse cx="100" cy="236" rx="70" ry="12" fill="#c98f6b" opacity=".45" />
          <rect x="66" y="118" width="68" height="118" rx="14" fill={`url(#${g("glass")})`} />
          <rect x="74" y="130" width="10" height="92" rx="5" fill="#fff" opacity=".35" />
          <rect x="72" y="160" width="56" height="40" rx="4" fill="#fbf3ea" />
          <text x="100" y="178" textAnchor="middle" fontSize="9" fontFamily="sans-serif" fontWeight="700" fill="#7a4a24">GLOW</text>
          <text x="100" y="190" textAnchor="middle" fontSize="6" fontFamily="sans-serif" fill="#7a4a24">vitamin C serum</text>
          <rect x="84" y="96" width="32" height="24" rx="4" fill="#2b2b2b" />
          <path d="M88 96 C88 62 112 62 112 96 Z" fill="#3a3a3a" />
          <circle cx="150" cy="70" r="16" fill="#f3b04a" opacity=".85" />
          <circle cx="44" cy="58" r="8" fill="#fff" opacity=".6" />
        </svg>
      );
    case "jar":
      return (
        <svg viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id={g("bg")} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#dfe9dc" /><stop offset="1" stopColor="#b9d1b6" /></linearGradient>
            <radialGradient id={g("cream")} cx=".4" cy=".35"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#ece6dc" /></radialGradient>
          </defs>
          <rect width="200" height="280" fill={`url(#${g("bg")})`} />
          <path d="M20 40 C60 20 90 60 70 100 C50 130 10 110 20 40Z" fill="#9fc29a" opacity=".6" />
          <ellipse cx="100" cy="226" rx="66" ry="12" fill="#86a883" opacity=".5" />
          <rect x="44" y="150" width="112" height="76" rx="12" fill="#f4efe7" />
          <rect x="44" y="150" width="112" height="16" rx="6" fill="#d9cfbf" />
          <ellipse cx="100" cy="150" rx="56" ry="14" fill={`url(#${g("cream")})`} />
          <path d="M84 146 q16 -18 32 0" stroke="#e3dccf" strokeWidth="5" fill="none" strokeLinecap="round" />
          <text x="100" y="200" textAnchor="middle" fontSize="10" fontFamily="sans-serif" fontWeight="700" fill="#4c6b49">barrier cream</text>
          <ellipse cx="160" cy="112" rx="22" ry="14" fill="#f4efe7" transform="rotate(-20 160 112)" />
          <rect x="142" y="82" width="36" height="22" rx="6" fill="#d9cfbf" transform="rotate(-20 160 92)" />
        </svg>
      );
    case "citrus":
      return (
        <svg viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
          <defs>
            <radialGradient id={g("pulp")}><stop offset="0" stopColor="#ffb08a" /><stop offset="1" stopColor="#ef6b4a" /></radialGradient>
          </defs>
          <rect width="200" height="280" fill="#f2ece4" />
          <path d="M0 200 L200 160 L200 280 L0 280Z" fill="#e6ddd0" />
          <circle cx="96" cy="120" r="64" fill="#f7e7c8" />
          <circle cx="96" cy="120" r="56" fill={`url(#${g("pulp")})`} />
          {Array.from({ length: 10 }).map((_, k) => {
            const a = (k / 10) * Math.PI * 2;
            return <line key={k} x1="96" y1="120" x2={96 + Math.cos(a) * 56} y2={120 + Math.sin(a) * 56} stroke="#fde1cf" strokeWidth="3" />;
          })}
          <circle cx="96" cy="120" r="7" fill="#fde1cf" />
          <circle cx="150" cy="210" r="26" fill="#f0c43c" />
          <circle cx="150" cy="210" r="20" fill="#f6d35a" />
          <circle cx="56" cy="222" r="18" fill="#8fb44a" />
          <ellipse cx="146" cy="202" rx="6" ry="3" fill="#fff" opacity=".5" />
        </svg>
      );
    case "tube":
      return (
        <svg viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id={g("bg")} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#cfe0f2" /><stop offset="1" stopColor="#9ebfe0" /></linearGradient>
          </defs>
          <rect width="200" height="280" fill={`url(#${g("bg")})`} />
          <path d="M0 210 C50 190 150 230 200 200 L200 280 L0 280Z" fill="#88aed4" opacity=".6" />
          <g transform="rotate(-18 100 140)">
            <path d="M70 60 L130 60 L124 200 L76 200 Z" fill="#fdfdfd" />
            <rect x="70" y="56" width="60" height="10" rx="2" fill="#e6eef6" />
            <rect x="86" y="200" width="28" height="26" rx="4" fill="#2f5d8a" />
            <text x="100" y="120" textAnchor="middle" fontSize="11" fontFamily="sans-serif" fontWeight="700" fill="#2f5d8a">GEL</text>
            <text x="100" y="134" textAnchor="middle" fontSize="6" fontFamily="sans-serif" fill="#2f5d8a">hydra cleanser</text>
          </g>
          <circle cx="40" cy="60" r="6" fill="#fff" opacity=".7" />
          <circle cx="56" cy="80" r="3" fill="#fff" opacity=".7" />
          <circle cx="160" cy="236" r="10" fill="#fff" opacity=".5" />
        </svg>
      );
    case "leaf":
      return (
        <svg viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
          <rect width="200" height="280" fill="#2f4a3a" />
          {[
            [40, 60, -30, "#5f8f63"], [140, 50, 25, "#7aa874"], [90, 130, -10, "#4f7d54"], [30, 190, 35, "#86b07c"], [160, 170, -40, "#6a9a66"], [100, 240, 10, "#5f8f63"],
          ].map(([x, y, r, c], k) => (
            <g key={k} transform={`translate(${x} ${y}) rotate(${r})`}>
              <path d="M0 -40 C28 -20 28 20 0 40 C-28 20 -28 -20 0 -40Z" fill={c as string} />
              <path d="M0 -36 L0 36" stroke="#2f4a3a" strokeWidth="1.5" opacity=".5" />
            </g>
          ))}
          <circle cx="110" cy="96" r="5" fill="#e8f2c8" />
        </svg>
      );
    case "drops":
      return (
        <svg viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id={g("bg")} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f6dfe4" /><stop offset="1" stopColor="#e8b9c4" /></linearGradient>
            <radialGradient id={g("drop")} cx=".35" cy=".3"><stop offset="0" stopColor="#ffffff" /><stop offset=".5" stopColor="#f7d3dc" stopOpacity=".7" /><stop offset="1" stopColor="#d993a6" stopOpacity=".5" /></radialGradient>
          </defs>
          <rect width="200" height="280" fill={`url(#${g("bg")})`} />
          {[[60, 70, 26], [140, 110, 34], [80, 170, 20], [150, 220, 16], [50, 236, 12], [116, 40, 10]].map(([x, y, r], k) => (
            <g key={k}>
              <circle cx={x} cy={y} r={r} fill={`url(#${g("drop")})`} />
              <ellipse cx={x - r * 0.35} cy={y - r * 0.4} rx={r * 0.25} ry={r * 0.14} fill="#fff" opacity=".9" />
            </g>
          ))}
        </svg>
      );
    case "sun":
      return (
        <svg viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id={g("bg")} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffd98a" /><stop offset="1" stopColor="#f6a65b" /></linearGradient>
          </defs>
          <rect width="200" height="280" fill={`url(#${g("bg")})`} />
          <circle cx="150" cy="64" r="34" fill="#fff3c4" />
          <path d="M0 200 C60 180 140 210 200 190 L200 280 L0 280Z" fill="#f2c189" />
          <rect x="60" y="110" width="56" height="120" rx="20" fill="#fffaf0" />
          <rect x="74" y="92" width="28" height="22" rx="5" fill="#e0703a" />
          <text x="88" y="168" textAnchor="middle" fontSize="12" fontFamily="sans-serif" fontWeight="800" fill="#e0703a">SPF</text>
          <text x="88" y="184" textAnchor="middle" fontSize="16" fontFamily="sans-serif" fontWeight="800" fill="#e0703a">50</text>
          <ellipse cx="150" cy="236" rx="30" ry="8" fill="#e59a52" opacity=".6" />
        </svg>
      );
    case "soap":
      return (
        <svg viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
          <rect width="200" height="280" fill="#ece5f3" />
          <path d="M0 170 L200 150 L200 280 L0 280Z" fill="#d9cfe6" />
          <rect x="40" y="130" width="120" height="64" rx="22" fill="#b89bd6" />
          <rect x="48" y="136" width="104" height="20" rx="10" fill="#cdb6e6" />
          <text x="100" y="178" textAnchor="middle" fontSize="11" fontFamily="sans-serif" fontWeight="700" fill="#fff">lavender</text>
          {[[60, 90, 14], [92, 70, 9], [130, 96, 18], [150, 60, 8]].map(([x, y, r], k) => (
            <circle key={k} cx={x} cy={y} r={r} fill="none" stroke="#fff" strokeWidth="2" opacity=".8" />
          ))}
        </svg>
      );
    case "portrait":
    case "portrait2": {
      const p = kind === "portrait"
        ? { bg1: "#e9d6c3", bg2: "#d7b99b", skin: "#c98d64", hair: "#2a1d17", top: "#1f2a24", accent: "#f0c43c" }
        : { bg1: "#cfe3e0", bg2: "#9fc6c0", skin: "#8d5a3b", hair: "#1a1310", top: "#e9e2d6", accent: "#ef6b4a" };
      return (
        <svg viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id={g("bg")} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={p.bg1} /><stop offset="1" stopColor={p.bg2} /></linearGradient>
          </defs>
          <rect width="200" height="280" fill={`url(#${g("bg")})`} />
          <circle cx="160" cy="50" r="22" fill={p.accent} opacity=".5" />
          <path d="M40 280 C40 210 70 190 100 190 C130 190 160 210 160 280Z" fill={p.top} />
          <rect x="88" y="160" width="24" height="36" rx="10" fill={p.skin} />
          <ellipse cx="100" cy="128" rx="38" ry="46" fill={p.skin} />
          <path d={kind === "portrait" ? "M60 130 C52 70 148 64 140 130 C136 98 120 88 100 88 C80 88 64 98 60 130Z" : "M58 120 C58 76 142 70 142 120 C150 160 140 190 134 196 C138 150 130 108 100 104 C70 108 62 150 66 196 C60 190 50 160 58 120Z"} fill={p.hair} />
          <ellipse cx="86" cy="130" rx="4" ry="3" fill={p.hair} />
          <ellipse cx="114" cy="130" rx="4" ry="3" fill={p.hair} />
          <path d="M90 152 q10 8 20 0" stroke={p.hair} strokeWidth="3" fill="none" strokeLinecap="round" />
          <ellipse cx="76" cy="146" rx="7" ry="4" fill="#e88" opacity=".25" />
          <ellipse cx="124" cy="146" rx="7" ry="4" fill="#e88" opacity=".25" />
        </svg>
      );
    }
  }
}
