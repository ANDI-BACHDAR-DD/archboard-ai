import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

const site = process.env.APP_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
const description = "Papan tulis multiplayer untuk diagram arsitektur sistem dan ERD. Gambar bersama tim secara langsung, lalu kompilasi diagramnya jadi SQL, Drizzle, atau docker-compose.";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: "ArchBoard AI: diagram arsitektur dan ERD bersama tim", template: "%s | ArchBoard AI" },
  description,
  openGraph: { type: "website", locale: "id_ID", siteName: "ArchBoard AI", description },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="id"><body>{children}</body></html>;
}
