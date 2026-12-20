import Link from "next/link";
import { DemoButton } from "@/components/auth-forms";
import { HeroScene } from "@/components/hero-scene";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { currentUser } from "@/lib/auth";

const sql = `create table orders (
  id              uuid primary key,
  user_id         uuid not null references users (id),
  total_idr       bigint not null,
  idempotency_key varchar unique not null
);`;

export default async function Home() {
  const user = await currentUser();
  return (
    <div className="min-h-dvh bg-paper">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <nav className="flex items-center gap-2">
          {user ? (
            <Button asChild size="sm"><Link href="/dashboard">Buka dashboard</Link></Button>
          ) : (
            <>
              <Button asChild size="sm" variant="ghost"><Link href="/login">Masuk</Link></Button>
              <Button asChild size="sm" variant="outline"><Link href="/signup">Daftar</Link></Button>
            </>
          )}
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pt-8 pb-16 lg:grid-cols-[1fr_1.05fr] lg:pt-14">
          <div>
            <h1 className="text-4xl leading-[1.08] font-semibold tracking-tight sm:text-5xl">
              Gambar arsitekturnya bersama tim. Ambil SQL-nya dari diagram yang sama.
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted">
              Papan tulis untuk diagram sistem dan ERD. Semua orang di board melihat kursor dan perubahan yang lain
              saat itu juga, dan diagram yang sudah jadi bisa dikompilasi menjadi PostgreSQL, Drizzle, atau
              docker-compose.yml.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <DemoButton size="lg" />
              <Button asChild size="lg" variant="outline"><Link href="/signup">Buat akun</Link></Button>
            </div>
            <p className="mt-3 max-w-md text-sm text-muted">Tanpa daftar. Kamu masuk ke board arsitektur flash sale yang sudah berisi microservices dan ERD 6 tabel.</p>
          </div>
          <HeroScene />
        </section>

        <section className="border-t bg-board/60">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-5 py-16 md:grid-cols-3">
            <article className="min-w-0">
              <h2 className="text-xl font-semibold">Dua orang mengubah kotak yang sama, tidak ada yang tertimpa</h2>
              <p className="mt-3 text-muted">
                Setiap perubahan dicatat sebagai operasi CRDT (Yjs), bukan sebagai &ldquo;versi terakhir menang&rdquo;. Saat
                satu orang menggeser tabel dan yang lain mengganti namanya pada detik yang sama, kedua perubahan
                bertahan dan semua layar berakhir di hasil yang sama.
              </p>
            </article>
            <article className="min-w-0">
              <h2 className="text-xl font-semibold">Kursor lewat jalur cepat, diagram lewat jalur aman</h2>
              <p className="mt-3 text-muted">
                Posisi kursor bergerak puluhan kali per detik, jadi dikirim langsung antarpengguna dan tidak pernah
                disimpan. Bentuk, kolom, dan garis disimpan dulu di browser (IndexedDB), lalu ke PostgreSQL 2,5 detik
                setelah perubahan terakhir.
              </p>
            </article>
            <article className="min-w-0">
              <h2 className="text-xl font-semibold">Diagram yang bisa dibaca mesin</h2>
              <p className="mt-3 text-muted">
                Kotak di kanvas tahu dirinya PostgreSQL, Redis, atau tabel dengan kolom bertipe. Dari situ ArchBoard
                menyusun DDL, skema Drizzle, dan docker-compose yang valid.
              </p>
              <pre className="mt-4 overflow-x-auto rounded-lg bg-ink p-4 font-code text-[13px] leading-relaxed text-[#e6edf3]"><code>{sql}</code></pre>
            </article>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-sm text-muted">
        <span>ArchBoard AI, proyek portofolio Andi Bachdar.</span>
        <a href="https://github.com/ANDI-BACHDAR-DD/archboard-ai" className="underline underline-offset-4 hover:text-ink">Kode sumber di GitHub</a>
      </footer>
    </div>
  );
}
