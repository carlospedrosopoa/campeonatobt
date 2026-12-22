"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Alert, Badge, Button } from "@/components/admin/ui";
import { textoDaNovaEtapa } from "@/lib/etapas-liga";
import { campo, formatarData } from "@/components/admin/rankings/ranking-form";

type EtapaBase = { torneioId: string; torneio: string; nivel: string | null; dataInicio: string; numero: number; local: string; sede: string | null };
type TemporadaBase = { id: string; ordem: number; etapas: EtapaBase[] };
export type ModeloEtapa = { nivel: string | null; numero: number; torneioId: string; torneio: string; depoisDe: string | null };

/** Ultimo torneio de cada nivel da temporada (ou, se ela esta vazia, da anterior que tem etapas) e o numero da proxima etapa dele. */
export function modelosDaProximaEtapa(temporada: TemporadaBase, temporadas: TemporadaBase[]): ModeloEtapa[] {
  const base = temporada.etapas.length
    ? temporada
    : [...temporadas].sort((a, b) => b.ordem - a.ordem).find((t) => t.ordem < temporada.ordem && t.etapas.length > 0);
  if (!base) return [];
  const ultimos = new Map<string, EtapaBase>();
  for (const e of base.etapas) {
    const atual = ultimos.get(e.nivel ?? "");
    if (!atual || e.numero > atual.numero) ultimos.set(e.nivel ?? "", e);
  }
  return [...ultimos.values()].map((e) => ({
    nivel: e.nivel,
    numero: base === temporada ? e.numero + 1 : 1,
    torneioId: e.torneioId,
    torneio: e.torneio,
    depoisDe: base === temporada ? e.dataInicio : null,
  }));
}

function diaSeguinte(data: string) {
  return new Date(Date.parse(`${data}T00:00:00Z`) + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Escolhe so a arena sede e a data de cada categoria; o resto vem do ultimo torneio dela. */
export function GerarEtapa({
  modelos,
  etapas,
  onGerar,
  onCancelar,
}: {
  modelos: ModeloEtapa[];
  /** todos os torneios da liga: o texto do local de cada arena se repete, como no servidor */
  etapas: EtapaBase[];
  onGerar: (itens: { modeloId: string; arenaId: string; data: string }[]) => Promise<void>;
  onCancelar: () => void;
}) {
  const { id } = useParams<{ id: string }>();
  const [arenas, setArenas] = useState<{ id: string; nome: string }[] | null>(null);
  const [linhas, setLinhas] = useState<Record<string, { arenaId: string; data: string }>>({});
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/v1/admin/ligas/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "arenas" }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.arenas?.length) throw new Error(data?.error || "Não foi possível carregar as arenas do Play Na Quadra");
        setArenas([...data.arenas].sort((a, b) => a.nome.localeCompare(b.nome)));
      })
      .catch((e) => setErro(e.message));
  }, [id]);

  const linha = (torneioId: string) => linhas[torneioId] ?? { arenaId: "", data: "" };

  /** Mesmo nome que o servidor vai gravar (gerarEtapa). */
  function nomeNovo(m: ModeloEtapa) {
    const arena = arenas?.find((a) => a.id === linha(m.torneioId).arenaId);
    const modelo = etapas.find((e) => e.torneioId === m.torneioId);
    if (!arena || !modelo) return null;
    const maisRecente = [...etapas].sort((a, b) => b.dataInicio.localeCompare(a.dataInicio)).find((e) => e.sede === arena.id);
    const sedeAntiga = [modelo.local.trim(), arenas?.find((a) => a.id === modelo.sede)?.nome ?? ""];
    return textoDaNovaEtapa(modelo.torneio, sedeAntiga, maisRecente?.local.trim() ?? arena.nome, m.numero);
  }

  function mudar(torneioId: string, d: Partial<{ arenaId: string; data: string }>) {
    setLinhas((prev) => ({ ...prev, [torneioId]: { ...(prev[torneioId] ?? { arenaId: "", data: "" }), ...d } }));
  }

  /** As categorias costumam ser no mesmo dia: ao sair do campo, a data vai para as que estao sem data. */
  function repetirData(data: string) {
    if (!data) return;
    setLinhas((prev) =>
      Object.fromEntries(modelos.map((m) => [m.torneioId, { arenaId: prev[m.torneioId]?.arenaId ?? "", data: prev[m.torneioId]?.data || data }]))
    );
  }

  return (
    <form
      className="space-y-3 border-b border-line bg-sand p-4 sm:px-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const itens = modelos
          .map((m) => ({ modeloId: m.torneioId, ...linha(m.torneioId) }))
          // sem arena, a categoria fica de fora (a data pode ter sido preenchida sozinha)
          .filter((i) => i.arenaId);
        if (!itens.length) return setErro("Escolha a arena sede de pelo menos uma categoria");
        if (itens.some((i) => !i.data)) return setErro("Informe a data de cada torneio");
        setSalvando(true);
        setErro(null);
        try {
          await onGerar(itens);
        } catch (err: any) {
          setErro(err.message);
          setSalvando(false);
        }
      }}
    >
      <p className="text-sm text-ink-2">
        Escolha só a arena e a data. Categorias, vagas, valores, regras, Pix, banner e modelos de card são copiados do último torneio de cada
        categoria, sem as inscrições. Os novos torneios nascem em rascunho e ocultos.
      </p>
      {erro && <Alert>{erro}</Alert>}
      <ul className="space-y-3">
        {modelos.map((m) => (
          <li key={m.torneioId} className="space-y-2 rounded-[12px] border border-line bg-white p-3">
            <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">
              {m.nivel && <Badge tone="dark">Categoria {m.nivel}</Badge>}
              {m.numero}ª Etapa
            </p>
            <p className="text-[13px] text-muted">
              {nomeNovo(m) ? (
                <>
                  Nome do novo torneio: <strong className="text-ink">{nomeNovo(m)}</strong>
                </>
              ) : (
                "Escolha a arena para ver o nome do novo torneio."
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <label className="block min-w-0 flex-1 basis-56 space-y-1">
                <span className="text-[13px] font-bold text-ink">Arena sede</span>
                <select className={campo} value={linha(m.torneioId).arenaId} disabled={!arenas} onChange={(e) => mudar(m.torneioId, { arenaId: e.target.value })}>
                  <option value="">{arenas ? "Não gerar agora" : "Carregando…"}</option>
                  {arenas?.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nome}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="block text-[13px] font-bold text-ink">Data</span>
                <input
                  type="date"
                  className={campo.replace("w-full", "w-44")}
                  value={linha(m.torneioId).data}
                  min={m.depoisDe ? diaSeguinte(m.depoisDe) : undefined}
                  title={m.depoisDe ? `Depois de ${formatarData(m.depoisDe)}` : undefined}
                  onChange={(e) => mudar(m.torneioId, { data: e.target.value })}
                  onBlur={(e) => repetirData(e.target.value)}
                />
              </label>
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={salvando || !arenas}>
          {salvando ? "Gerando…" : "Gerar torneios"}
        </Button>
        <Button variant="ghost" onClick={onCancelar}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
