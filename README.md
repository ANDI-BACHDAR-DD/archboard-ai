# ArchBoard AI

Papan tulis multiplayer untuk diagram arsitektur sistem dan ERD. Beberapa orang menggambar di board yang sama secara langsung, dan diagram yang sudah jadi bisa dikompilasi menjadi PostgreSQL DDL, skema Drizzle, atau `docker-compose.yml`.

Proyek ini dikerjakan per fase (lihat `CLAUDE.md`). **Status: Fase 3 selesai** (multiplayer realtime). Kompiler AI, CI, dan dokumentasi lengkap menyusul di Fase 4.

Demo: https://archboard-ai.vercel.app (tombol **Buka board demo**, tanpa daftar).

## Yang sudah ada di Fase 1

- Next.js 16 (App Router), TypeScript strict, Tailwind CSS 4, komponen Radix.
- Skema PostgreSQL di Supabase (`supabase/migrations`) dengan row-level security untuk pemilik, editor, dan pelihat.
- Login email dan kata sandi, Google (opsional), dan tombol **Buka board demo** tanpa daftar.
- Dashboard: buat board dari template (kosong, arsitektur, ERD), ubah judul, duplikat, hapus, dan atur akses tautan (privat, bisa melihat, bisa mengedit) beserta daftar kolaborator.
- Halaman board `/board/[id]` yang menampilkan diagram (pratinjau SVG dari server), daftar komponen, dan tabel. Tamu tanpa akun bisa membuka board yang tautannya publik.
- Seeder demo: board **High-Scale E-Commerce & Flash-Sale System** (13 komponen microservices dan ERD 6 tabel) dan board kedua tentang alur war tiket RaceGate. Board demo dibangun ulang paling sering setiap 6 jam.
- Tes Vitest terhadap PostgreSQL sungguhan, termasuk kebijakan RLS (58 tes setelah Fase 3, termasuk konvergensi CRDT, undo lokal, sinkronisasi setelah offline, IndexedDB, dan izin channel Realtime).

## Yang sudah ada di Fase 2: editor kanvas

Halaman `/board/[id]` sekarang editor interaktif berbasis `@xyflow/react`:

- **Kanvas:** geser dan zoom tanpa batas, peta mini, tempel ke grid 20 px (bisa dimatikan), hapus dengan Delete atau Backspace, pilih banyak dengan Shift.
- **Komponen arsitektur:** 8 jenis (Client, API Gateway, Microservice, PostgreSQL, Redis Cache, Message Queue, External API, Worker), masing-masing dengan ikon dan warna. Nama bisa diubah dengan klik dua kali; jenis, deskripsi, dan tag teknologi diubah di panel kanan.
- **Tabel ERD:** nama tabel dan kolom diedit langsung di tabelnya. Tipe kolom dipilih dari 8 tipe PRD. PK, FK, UNIQUE, dan NOT NULL diatur lewat popover per kolom. Nama otomatis jadi snake_case.
- **Garis:** tarik dari titik di tepi komponen untuk alur (dengan label), atau dari baris kolom ke kolom tabel lain untuk relasi. Arah relasi dibalik otomatis supaya selalu menunjuk ke primary key, dan kolom yang merujuk ditandai FK. Kardinalitas (1:1, 1:N, N:M) diganti dengan klik label di garisnya. Koneksi yang tidak masuk akal (tabel ke service, kolom ke dirinya sendiri) ditolak.
- **Catatan dan area:** sticky note 4 warna, dan area berlabel yang bisa diubah ukurannya.
- **Perataan:** pilih 2 node atau lebih untuk rata kiri, kanan, tengah, atas, bawah; 3 node atau lebih untuk menyebar merata.
- **Ekspor:** seluruh diagram (PNG latar putih, PNG transparan, SVG) atau tampilan sekarang (PNG). PNG dirender 2x supaya tajam.
- **Simpan otomatis:** 2,5 detik setelah perubahan terakhir, divalidasi ulang dengan Zod di server, dan RLS memastikan hanya pemilik dan editor yang bisa menyimpan. Pelihat dan tamu membuka board dalam mode baca.

## Yang sudah ada di Fase 3: multiplayer realtime

- **Dokumen CRDT (Yjs).** Setiap node adalah `Y.Map` bersarang (posisi, ukuran, dan `data` terpisah; kolom tabel `Y.Array` berisi `Y.Map`). Karena itu satu orang menggeser tabel sementara orang lain mengganti namanya, dan kedua perubahan bertahan. Perubahan lokal masuk ke dokumen sebagai diff terkecil: drag hanya menulis satu posisi, dan memilih node tidak menulis apa pun.
- **`SupabaseYjsProvider`** (`src/lib/collab/supabase-provider.ts`) di atas Supabase Realtime Broadcast. Event `yjs-update` membawa perubahan, digabung per 50 ms. Event `yjs-sync-step` bertukar state vector saat bergabung atau tersambung lagi, sehingga edit yang dibuat offline sampai ke semua orang.
- **Kursor dan kehadiran** lewat channel terpisah (Presence dan Broadcast, maksimal 30 pesan per detik, tidak pernah disimpan). Avatar orang yang sedang membuka board ada di bar atas. Kursor dan node yang mereka pilih tampil dengan warna masing-masing. Akun yang sama di dua tab terhitung dua orang, jadi uji multiplayer cukup dengan dua tab.
- **Undo lokal** dengan `Y.UndoManager` yang hanya melacak transaksi asal lokal: `Ctrl+Z`/`Ctrl+Y` (atau tombol di bar atas) tidak pernah membatalkan perubahan orang lain.
- **Offline** dengan `y-indexeddb`: dokumen disimpan di browser per board, jadi edit selamat saat halaman dimuat ulang atau koneksi putus, lalu dikirim dan disimpan setelah online.
- **Simpan ke cloud** 2,5 detik setelah perubahan terakhir. Server **menggabungkan** dokumen kiriman dengan yang tersimpan (bukan menimpa), lalu menulis ulang `graph_data` bila hasilnya valid. Status di bar atas: *Tersimpan di cloud*, *Menyinkronkan*, *Mode offline*.
- **Izin channel** lewat RLS di `realtime.messages` (migrasi `0005_realtime.sql`): pemilik dan editor boleh mengirim perubahan, pelihat hanya menerima, tamu tanpa akun hanya menonton board publik.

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
- **Tamu tanpa akun tidak bisa mengedit.** PRD menyebut "named guest". Itu butuh anonymous sign-in Supabase, yang berlaku untuk seluruh proyek Supabase (dipakai bersama aplikasi lain). Tamu bisa menonton board publik secara live; untuk mengedit, mereka masuk dulu.
- **Dua channel per board, bukan satu.** `...:doc` untuk Yjs (hanya editor yang boleh mengirim) dan `...:room` untuk kehadiran dan kursor (pelihat juga boleh). Dengan satu channel, RLS tidak bisa membedakan pesan kursor dari pesan perubahan diagram, sehingga pelihat yang ingin terlihat kursornya juga bisa mengubah diagram orang lain.
- **Simpan ke cloud menggabungkan, bukan menimpa,** dan `boards.yjs_state_base64` adalah sumber kebenaran. Kalau gabungan dua editor menghasilkan diagram yang belum valid (misalnya dua tabel bernama sama dibuat bersamaan), dokumennya tetap tersimpan, `graph_data` tetap versi valid terakhir, dan bar atas memberi tahu masalahnya.
- **Epoch board.** Salinan offline di browser dan setiap simpanan memakai `created_at` board sebagai epoch. Reset demo membuat ulang board, sehingga salinan lama di browser pengunjung tidak bisa menghidupkan kembali diagram sebelum reset.
- **Area tidak membawa isinya saat digeser.** Area hanya latar berlabel, supaya node tetap bebas dipindah antar area.
- **`@xyflow/react` 13** (React Flow), memenuhi syarat "v12+".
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
