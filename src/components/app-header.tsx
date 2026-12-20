import { logout } from "@/app/auth/actions";
import type { User } from "@/lib/auth";
import { Logo } from "./logo";
import { Button } from "./ui/button";

export const AppHeader = ({ user, name }: { user: User; name: string }) => (
  <header className="border-b bg-paper">
    <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3.5">
      <Logo href="/dashboard" />
      <div className="flex items-center gap-3">
        {user.isDemo && <span className="rounded-full bg-marker-soft px-3 py-1 text-sm font-medium text-marker-dark">Akun demo</span>}
        <span className="hidden text-sm text-muted sm:inline">{name}</span>
        <form action={logout}><Button size="sm" variant="ghost">Keluar</Button></form>
      </div>
    </div>
  </header>
);
