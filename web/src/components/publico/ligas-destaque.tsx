import Link from "next/link";
import { ArrowRight, Trophy } from "lucide-react";
import { listarLigasPublicas } from "@/services/liga-publica.service";

/** Chamada para as ligas publicadas (inicio e lista de torneios). Sem liga, nao aparece. */
export async function LigasDestaque() {
  const ligas = await listarLigasPublicas();
  if (!ligas.length) return null;
  return (
    <div className="grid gap-4">
      {ligas.map((l) => (
        <Link
          key={l.slug}
          href={`/ligas/${l.slug}`}
          className="group flex items-center gap-4 rounded-xl bg-[#0c2340] p-4 text-left text-white transition-colors hover:bg-[#12305a] sm:p-5"
        >
          {l.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={l.logoUrl} alt="" className="h-14 w-14 shrink-0 rounded-lg bg-white object-contain" />
          ) : (
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-white/10">
              <Trophy className="h-7 w-7 text-[#ff8a4c]" />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-bold">{l.nome}</span>
            <span className="block text-sm text-slate-300">Calendário, arenas e ranking individual</span>
          </span>
          <ArrowRight className="h-5 w-5 shrink-0 transition-transform group-hover:translate-x-1" />
        </Link>
      ))}
    </div>
  );
}
