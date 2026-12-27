import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { LigasDestaque } from "@/components/publico/ligas-destaque";
import { LinkSecao, SecaoTorneios, SITUACOES } from "@/components/publico/torneios-por-situacao";
import { cn } from "@/lib/utils";
import { torneioResultadosService } from "@/services/torneio-resultados.service";
import { listarTorneiosPublicos, type SituacaoTorneio } from "@/services/torneios-publicos.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Torneios | Play Na Quadra",
  description: "Torneios com inscrições abertas, em andamento e resultados.",
};

/** Encerrados na visao geral; o restante fica no filtro. */
const ENCERRADOS_NA_CAPA = 6;

type Filtros = { q?: string; situacao?: string; esporte?: string };

function url(f: Filtros) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `/torneios?${s}` : "/torneios";
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const texto = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");
function Filtro({ href, ativo, children }: { href: string; ativo: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={ativo ? "page" : undefined}
      className={cn(
        "inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border px-3.5 text-sm font-semibold transition-colors",
        ativo ? "border-[#0c2340] bg-[#0c2340] text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
      )}
    >
      {children}
    </Link>
  );
}

export default async function TorneiosPage({
  searchParams,
}: {
  searchParams: Promise<Record<keyof Filtros, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const q = texto(params.q);
  const todos = await listarTorneiosPublicos();
  const esportes = [...new Set(todos.flatMap((t) => t.esporte ?? []))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const esporte = esportes.find((e) => e === texto(params.esporte));
  const situacao = SITUACOES.find((s) => s.param === texto(params.situacao));
  const filtros: Filtros = { q, situacao: situacao?.param, esporte };

  const busca = semAcento(q);
  const achados = todos.filter(
    (t) => (!esporte || t.esporte === esporte) && (!busca || semAcento(`${t.nome} ${t.local}`).includes(busca))
  );
  const quantos = (id: SituacaoTorneio) => achados.filter((t) => t.situacao === id).length;

  const secoes = SITUACOES.filter((s) => !situacao || s.id === situacao.id).map((s) => {
    const lista = achados.filter((t) => t.situacao === s.id);
    const resumir = s.id === "ENCERRADO" && !situacao && !q && lista.length > ENCERRADOS_NA_CAPA;
    return { ...s, total: lista.length, resumir, lista: resumir ? lista.slice(0, ENCERRADOS_NA_CAPA) : lista };
  });
  // "nada aberto agora" responde a duvida de quem chega; as outras situacoes vazias so somem
  const visiveis = secoes.filter((s) => s.total > 0 || (s.id === "INSCRICOES" && !q && !situacao));

  const encerrados = visiveis.find((s) => s.id === "ENCERRADO")?.lista ?? [];
  const podios = await torneioResultadosService.listarPodiosPorTorneioIds(encerrados.map((t) => t.id));

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="container mx-auto space-y-8 px-4 py-8 md:px-6 md:py-10">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-[#0c2340]">Torneios</h1>
            <p className="mt-1 text-slate-600">Inscreva-se, acompanhe os jogos e veja os resultados.</p>
          </div>
          <form action="/torneios" className="relative w-full md:w-80">
            {situacao && <input type="hidden" name="situacao" value={situacao.param} />}
            {esporte && <input type="hidden" name="esporte" value={esporte} />}
            <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-slate-400" />
            <input
              key={q}
              type="search"
              name="q"
              defaultValue={q}
              aria-label="Buscar por nome ou local"
              placeholder="Buscar por nome ou local"
              className="h-11 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3 text-base text-slate-900 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-[#0c2340] md:text-sm"
            />
          </form>
        </div>

        <LigasDestaque />

        <nav aria-label="Filtrar torneios" className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            <Filtro href={url({ ...filtros, situacao: undefined })} ativo={!situacao}>
              Todos
            </Filtro>
            {SITUACOES.filter((s) => s.id !== "EM_BREVE" || quantos(s.id) > 0 || situacao?.id === s.id).map((s) => (
              <Filtro key={s.id} href={url({ ...filtros, situacao: s.param })} ativo={situacao?.id === s.id}>
                {s.titulo}
                <span className={cn("tabular-nums", situacao?.id === s.id ? "text-slate-300" : "text-slate-500")}>{quantos(s.id)}</span>
              </Filtro>
            ))}
          </div>
          {esportes.length > 1 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {[undefined, ...esportes].map((e) => (
                <Link
                  key={e ?? "todos"}
                  href={url({ ...filtros, esporte: e })}
                  scroll={false}
                  aria-current={esporte === e ? "page" : undefined}
                  className={cn(
                    "py-2 underline-offset-8",
                    esporte === e ? "font-semibold text-[#0c2340] underline decoration-2" : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  {e ?? "Todos os esportes"}
                </Link>
              ))}
            </div>
          )}
        </nav>

        {visiveis.map((s) => (
          <SecaoTorneios key={s.id} situacao={s} torneios={s.lista} podios={podios}>
            {s.resumir && (
              <LinkSecao href={url({ ...filtros, situacao: s.param })}>Ver todos os {s.total} encerrados</LinkSecao>
            )}
          </SecaoTorneios>
        ))}

        {visiveis.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-slate-600">
            <p>Nenhum torneio encontrado com esses filtros.</p>
            <Link href="/torneios" className="mt-3 inline-block font-semibold text-[#c2410c] hover:underline">
              Ver todos os torneios
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
