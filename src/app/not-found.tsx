import Link from "next/link";
import { Logo } from "@/components/logo";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-8">
      <Logo />
      <h1 className="mt-20 text-4xl font-semibold tracking-tight">Board atau halaman ini tidak ada</h1>
      <p className="mt-3 text-lg text-muted">Tautannya mungkin salah, board-nya sudah dihapus, atau pemiliknya belum membagikannya kepadamu.</p>
      <p className="mt-6"><Link href="/dashboard" className="font-medium underline underline-offset-4">Ke dashboard</Link></p>
    </main>
  );
}
