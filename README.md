# ArchBoard AI

Papan tulis multiplayer untuk diagram arsitektur sistem dan ERD. Beberapa orang menggambar di board yang sama secara langsung, dan diagram yang sudah jadi bisa dikompilasi menjadi PostgreSQL DDL, skema Drizzle, atau `docker-compose.yml`.

Proyek ini dikerjakan per fase (lihat `CLAUDE.md`). **Status: Fase 1 selesai** (fondasi, skema, auth, demo seeder). Editor kanvas menyusul di Fase 2, multiplayer di Fase 3, kompiler AI dan deploy di Fase 4.

## Yang sudah ada di Fase 1

- Next.js 16 (App Router), TypeScript strict, Tailwind CSS 4, komponen Radix.
- Skema PostgreSQL di Supabase (`supabase/migrations`) dengan row-level security untuk pemilik, editor, dan pelihat.
- Login email dan kata sandi, Google (opsional), dan tombol **Buka board demo** tanpa daftar.
- Dashboard: buat board dari template (kosong, arsitektur, ERD), ubah judul, duplikat, hapus, dan atur akses tautan (privat, bisa melihat, bisa mengedit) beserta daftar kolaborator.
- Halaman board `/board/[id]` yang menampilkan diagram (pratinjau SVG dari server), daftar komponen, dan tabel. Tamu tanpa akun bisa membuka board yang tautannya publik.
- Seeder demo: board **High-Scale E-Commerce & Flash-Sale System** (13 komponen microservices dan ERD 6 tabel) dan board kedua tentang alur war tiket RaceGate. Board demo dibangun ulang paling sering setiap 6 jam.
- 28 tes Vitest terhadap PostgreSQL sungguhan, termasuk kebijakan RLS.

## Model data diagram

`boards.graph_data` menyimpan node dan edge dengan bentuk yang dipakai React Flow (`id`, `type`, `position`, `data`), divalidasi dengan Zod di `src/lib/graph/schema.ts`:

| Node | Isi `data` |
| --- | --- |
| `architecture` | `kind` (CLIENT, API_GATEWAY, MICROSERVICE, POSTGRES_DB, REDIS_CACHE, MESSAGE_QUEUE, EXTERNAL_API, WORKER), label, deskripsi, tag teknologi |
| `erdTable` | nama tabel (snake_case) dan kolom: nama, tipe, PK, FK, UNIQUE, NOT NULL |
| `sticky` | teks dan warna |
| `section` | judul area, dengan `width` dan `height` |

Edge `flow` menghubungkan dua komponen arsitektur. Edge `relation` menghubungkan kolom di dua tabel dengan kardinalitas `1:1`, `1:N`, atau `N:M`. Validasi juga menolak id ganda, nama tabel ganda, dan garis yang menunjuk node atau kolom yang tidak ada.

## Akses dan keamanan

| Role PostgreSQL | Dipakai untuk |
| --- | --- |
| `archboard_app` | Login server: membuka tautan bersama, reset demo, rate limit. |
| `archboard_member` | Tanpa login. Server berpindah ke role ini (`SET LOCAL ROLE`) untuk setiap query atas nama pengguna, sehingga RLS menentukan board mana yang terlihat. |

- Pemilik: semua. Editor: mengubah diagram, tidak bisa mengubah judul, akses, atau menghapus board (dijaga trigger `guard_board_update`). Pelihat: hanya membaca.
- Membuka tautan publik sambil masuk menambahkan pengunjung ke daftar kolaborator lewat `join_board()`. Tautan "bisa mengedit" memberi peran editor; tautan "bisa melihat" tidak pernah menurunkan peran yang sudah ada.
- Board privat yang tidak boleh dibuka dijawab sama seperti board yang tidak ada (404).
- Role `anon` dan `authenticated` milik Supabase tidak punya grant apa pun di schema `archboard`.

## Beda dari PRD

- **Tanpa `SUPABASE_SERVICE_ROLE_KEY`.** Server terhubung sebagai `archboard_app` lewat `DATABASE_URL`. Service role key melewati semua RLS, jadi kalau bocor seluruh proyek Supabase terbuka, termasuk aplikasi lain di proyek yang sama.
- **Supabase dipakai bersama aplikasi lain**, dengan schema `archboard` dan `archboard_private` sendiri. Karena itu tidak ada trigger pendaftaran di `auth.users`; profil dibuat oleh `ensure_profile()` saat pengguna pertama kali membuka dashboard atau board.
- **Kolom tambahan `boards.is_demo` dan `profiles.demo_reset_at`** untuk reset board demo.
- **Relasi ERD menyimpan kolom asal dan tujuan** (`sourceColumn`, `targetColumn`) di data edge, supaya kompiler tahu persis kolom mana yang menjadi `REFERENCES`.
- **Next.js 16**, versi stabil terbaru, memenuhi syarat "Next.js 15+".

## Menjalankan secara lokal

```bash
npm install
cp .env.example .env.local   # isi nilainya
npm run dev
```

Migrasi di `supabase/migrations` dijalankan berurutan di proyek Supabase, lalu `supabase/demo.sql` sekali untuk akun demo. Atur kata sandi role `archboard_app` dengan `alter role archboard_app password '...'`.

### Tes

Tes membangun database `archboard_test` dari migrasi yang sama dengan produksi.

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/archboard_test npm test
npm run typecheck && npm run lint && npm run build
```
