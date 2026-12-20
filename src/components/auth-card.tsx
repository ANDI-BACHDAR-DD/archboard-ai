import type { ReactNode } from "react";
import { Logo } from "./logo";

export const AuthCard = ({ title, children }: { title: string; children: ReactNode }) => (
  <main className="dot-grid min-h-dvh px-4 py-10">
    <div className="mx-auto max-w-md">
      <Logo />
      <div className="mt-8 space-y-6 rounded-xl border border-line bg-paper p-6 shadow-[0_1px_0_#cfd6dd] sm:p-8">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        {children}
      </div>
    </div>
  </main>
);
