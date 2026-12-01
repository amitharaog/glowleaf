"use client";

// Tilts its children in 3D toward the pointer (a gentle "floating glass" effect).

import { useEffect, useRef } from "react";

export default function Tilt({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let tx = 0, ty = 0, cx = 0, cy = 0;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      tx = ((e.clientY - (r.top + r.height / 2)) / window.innerHeight) * -10;
      ty = ((e.clientX - (r.left + r.width / 2)) / window.innerWidth) * 14;
    };
    const loop = () => {
      cx += (tx - cx) * 0.08;
      cy += (ty - cy) * 0.08;
      el.style.setProperty("--rx", `${12 + cx}deg`);
      el.style.setProperty("--ry", `${cy}deg`);
      raf = requestAnimationFrame(loop);
    };
    window.addEventListener("pointermove", onMove);
    raf = requestAnimationFrame(loop);
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <div className="lp-stage3d">
      <div ref={ref} className={className}>{children}</div>
    </div>
  );
}
