import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Console · Glowleaf Creator Partnerships",
  description: "Upload a creator roster and watch Glowleaf invite, negotiate and report back.",
};

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return children;
}
