import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Glowleaf Creator Outreach",
  description: "Upload a creator roster; Glowleaf invites, negotiates within approved fees and reports back once.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
