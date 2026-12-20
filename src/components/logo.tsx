import Link from "next/link";
import { cn } from "@/lib/utils";

/** Two nodes and the edge between them: the smallest possible diagram. */
export const LogoMark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden>
    <rect x="2" y="4" width="13" height="10" rx="2.5" fill="#17212b" />
    <rect x="17" y="18" width="13" height="10" rx="2.5" fill="#0b6b53" />
    <path d="M8.5 14 V23 H17" fill="none" stroke="#17212b" strokeWidth="2.2" />
  </svg>
);

export const Logo = ({ href = "/", className }: { href?: string; className?: string }) => (
  <Link href={href} className={cn("inline-flex items-center gap-2 text-xl font-semibold tracking-tight", className)}>
    <LogoMark />
    <span>ArchBoard<span className="ml-1 text-sm font-medium text-marker">AI</span></span>
  </Link>
);
