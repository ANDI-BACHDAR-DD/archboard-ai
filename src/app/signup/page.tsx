import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/components/auth-card";
import { GoogleButton, SignupForm } from "@/components/auth-forms";

export const metadata: Metadata = { title: "Daftar" };

export default function SignupPage() {
  return (
    <AuthCard title="Buat akun">
      <p className="text-muted">Akun dipakai untuk menyimpan board dan membagikannya ke tim. Untuk sekadar melihat-lihat, board demo tidak perlu akun baru.</p>
      <GoogleButton />
      <SignupForm />
      <p className="text-muted">Sudah punya akun? <Link href="/login" className="font-medium text-ink underline underline-offset-4">Masuk</Link></p>
    </AuthCard>
  );
}
