import Link from "next/link";
import Image from "next/image";
import { getSession } from "@/lib/auth";
import { getAppAtletaUrl } from "@/lib/app-atleta-url";

export async function Navbar() {
  const session = await getSession();
  const perfil = session?.user?.perfil as string | undefined;
  const isAdmin = perfil === "ADMIN" || perfil === "ORGANIZADOR";
  const appAtletaUrl = getAppAtletaUrl();

  return (
    <header className="sticky top-0 z-50 w-full border-b border-slate-200 bg-white text-slate-900">
      <div className="container mx-auto flex h-16 items-center justify-between px-4 md:px-6">
        <Link href="/" className="flex items-center gap-3">
          <Image src="/logos/play-na-quadra.png" alt="Play Na Quadra" width={480} height={269} priority className="h-11 w-auto" />
          <span className="border-l border-slate-300 pl-3 text-base font-semibold text-[#0c2340]">Competições</span>
        </Link>
        
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          <Link href="/torneios" className="transition-colors hover:text-primary">
            Torneios
          </Link>
          {isAdmin && (
            <Link href="/admin" className="transition-colors hover:text-primary">
              Admin
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-4">
          {isAdmin ? (
            <form action="/api/v1/auth/logout" method="post">
              <button type="submit" className="text-sm font-medium hover:underline underline-offset-4">
                Sair
              </button>
            </form>
          ) : (
            <>
              <Link
                href={appAtletaUrl}
                className="hidden md:inline-flex h-9 items-center justify-center rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
              >
                App do Atleta
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
