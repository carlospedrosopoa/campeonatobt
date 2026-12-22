"use client";

import { useState } from "react";
import { ChevronDown, Trophy } from "lucide-react";
import { cn, formatarDataOnly } from "@/lib/utils";
import type { LinhaRankingPublico, RankingPublico } from "@/services/liga-publica.service";

const TOPO = 10;

type Visao = "temporada" | "entrada" | "permanente";
const VISAO_LABEL: Record<Visao, string> = { temporada: "Temporada", entrada: "Entrada", permanente: "Permanente" };

function Avatar({ nome, fotoUrl }: { nome: string; fotoUrl: string | null }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (fotoUrl) return <img src={fotoUrl} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-full object-cover" />;
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-bold text-slate-500">
      {nome.slice(0, 1).toUpperCase()}
    </span>
  );
}

const MEDALHA: Record<number, string> = {
  1: "bg-amber-400 text-amber-950",
  2: "bg-slate-300 text-slate-800",
  3: "bg-orange-300 text-orange-950",
};

/** Ranking da liga: categoria, visao (temporada, entrada, permanente) e o historico de cada atleta. */
export function LigaRanking({ ranking }: { ranking: RankingPublico }) {
  const { categorias, temporadas } = ranking;
  const [categoriaId, setCategoriaId] = useState(() => {
    const comAtletas = categorias.find((c) => c.permanente.length > 0);
    return (comAtletas ?? categorias[0])?.id ?? "";
  });
  const [visao, setVisao] = useState<Visao>("temporada");
  const [temporadaId, setTemporadaId] = useState(temporadas[temporadas.length - 1]?.id ?? "");
  const [aberto, setAberto] = useState<number | null>(null);
  const [todos, setTodos] = useState(false);
  const categoria = categorias.find((c) => c.id === categoriaId);
  if (!categoria) return null;

  function recolher() {
    setAberto(null);
    setTodos(false);
  }

  const linhas: LinhaRankingPublico[] = visao === "temporada" ? (categoria.temporadas[temporadaId] ?? []) : categoria[visao];
  const janela = ranking.janelaEtapas
    ? ranking.janelaEtapas === 1
      ? "a última etapa"
      : `as últimas ${ranking.janelaEtapas} etapas`
    : ranking.janelaMeses === 1
      ? "o último mês"
      : `os últimos ${ranking.janelaMeses} meses`;
  const explicacao: Record<Visao, string> = {
    temporada: "Soma todas as etapas da temporada. É esta classificação que define os campeões.",
    entrada: `Soma ${janela} da categoria, mesmo que sejam de temporadas diferentes.`,
    permanente: "Soma tudo o que o atleta já pontuou na Liga, desde a primeira etapa.",
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="space-y-4 border-b border-slate-200 p-4 sm:p-6">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Categoria">
          {categorias.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={c.id === categoria.id}
              onClick={() => {
                setCategoriaId(c.id);
                recolher();
              }}
              className={cn(
                "h-10 shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors",
                c.id === categoria.id ? "border-[#0c2340] bg-[#0c2340] text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50"
              )}
            >
              {c.nome}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-lg bg-slate-100 p-1" role="group" aria-label="Classificação">
            {(Object.keys(VISAO_LABEL) as Visao[]).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={visao === v}
                onClick={() => {
                  setVisao(v);
                  recolher();
                }}
                className={cn(
                  "h-9 rounded-md px-3 text-sm font-semibold sm:px-4",
                  visao === v ? "bg-white text-[#0c2340] shadow-sm" : "text-slate-600 hover:text-slate-900"
                )}
              >
                {VISAO_LABEL[v]}
              </button>
            ))}
          </div>
          {visao === "temporada" && temporadas.length > 1 && (
            <select
              aria-label="Temporada"
              value={temporadaId}
              onChange={(e) => {
                setTemporadaId(e.target.value);
                recolher();
              }}
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700"
            >
              {temporadas.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome}
                </option>
              ))}
            </select>
          )}
        </div>
        <p className="text-sm text-slate-600">{explicacao[visao]}</p>
      </div>

      {linhas.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <Trophy className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-3 font-semibold text-slate-800">Ainda sem pontos em {categoria.nome}</p>
          <p className="mt-1 text-sm text-slate-600">Os atletas entram aqui quando a etapa termina e os pontos são lançados.</p>
        </div>
      ) : (
        <ol className="divide-y divide-slate-100">
          {(todos ? linhas : linhas.slice(0, TOPO)).map((l, i) => (
            <li key={`${categoria.id}-${visao}-${temporadaId}-${i}`}>
              <button
                type="button"
                aria-expanded={aberto === i}
                onClick={() => setAberto(aberto === i ? null : i)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 sm:px-6"
              >
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums",
                    MEDALHA[l.posicao] ?? "text-slate-500"
                  )}
                >
                  {l.posicao}
                </span>
                <Avatar nome={l.nome} fotoUrl={l.fotoUrl} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-slate-900">{l.nome}</span>
                  <span className="block text-xs text-slate-500">
                    {l.etapas} {l.etapas === 1 ? "etapa" : "etapas"}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="text-lg font-bold tabular-nums text-[#0c2340]">{l.pontos}</span>
                  <span className="ml-1 text-xs text-slate-500">pts</span>
                </span>
                <ChevronDown className={cn("h-4 w-4 shrink-0 text-slate-400 transition-transform", aberto === i && "rotate-180")} />
              </button>
              {aberto === i && (
                <ul className="space-y-2 bg-slate-50 px-4 py-3 sm:pl-[4.75rem] sm:pr-6">
                  {l.historico.map((h, j) => (
                    <li key={j} className="flex items-start justify-between gap-3 text-sm">
                      <span className="min-w-0">
                        <span className="block text-slate-800">{h.titulo}</span>
                        <span className="block text-xs text-slate-500">
                          {[formatarDataOnly(h.data), h.colocacao].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-slate-800">{h.pontos > 0 ? `+${h.pontos}` : h.pontos}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
      {!todos && linhas.length > TOPO && (
        <button
          type="button"
          onClick={() => setTodos(true)}
          className="w-full border-t border-slate-200 px-4 py-3.5 text-sm font-semibold text-[#0c2340] hover:bg-slate-50"
        >
          Ver os {linhas.length} atletas
        </button>
      )}
    </div>
  );
}
