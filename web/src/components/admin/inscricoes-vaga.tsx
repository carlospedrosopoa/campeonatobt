"use client";

import { textoDoPrazo } from "@/lib/vaga-prazo";

const venceu = (i: InscricaoComVaga) => i.status === "PENDENTE" && Boolean(i.vagaPrazo) && new Date(i.vagaPrazo!) <= new Date();

export type InscricaoComVaga = { id: string; status: string; dataInscricao: string; vagaPrazo?: string | null; vagaPerdidaEm?: string | null; filaEm?: string | null };
type Acao = "GARANTIR" | "PRAZO" | "PRIMEIRO_DA_FILA";

const ordem = (i: InscricaoComVaga) => (i.status === "FILA_ESPERA" ? 1 : i.status === "RECUSADA" ? 2 : 0);
const naFila = (i: InscricaoComVaga) => new Date(i.filaEm ?? i.dataInscricao).getTime();

/** Quem tem vaga, depois a lista de espera na ordem e, no fim, quem perdeu a vaga. */
export function ordenarPorVaga<T extends InscricaoComVaga>(lista: T[]) {
  return [...lista].sort((a, b) => ordem(a) - ordem(b) || (a.status === "FILA_ESPERA" ? naFila(a) - naFila(b) : 0));
}

const ROTULOS: Record<string, [string, string]> = {
  PENDENTE: ["Vaga reservada", "bg-amber-100 text-amber-900"],
  APROVADA: ["Vaga garantida", "bg-emerald-100 text-emerald-800"],
  FILA_ESPERA: ["Lista de espera", "bg-sky-100 text-sky-800"],
  RECUSADA: ["Recusada", "bg-slate-100 text-slate-700"],
};

/** Situacao da vaga e o que a organizacao pode fazer com ela (so no torneio com prazo para pagar). */
export function SituacaoVaga({ inscricao: i, posicao, ocupado, onAcao }: { inscricao: InscricaoComVaga; posicao: number; ocupado: boolean; onAcao: (acao: Acao) => void }) {
  const [rotulo, cor] = i.vagaPerdidaEm ? ["Perdeu a vaga", "bg-rose-100 text-rose-800"] : venceu(i) ? ["Prazo vencido", "bg-orange-100 text-orange-900"] : ROTULOS[i.status] ?? [i.status, "bg-slate-100 text-slate-700"];
  const acoes: [Acao, string][] =
    i.status === "PENDENTE"
      ? [["GARANTIR", "Garantir vaga"], ["PRAZO", "Dar mais prazo"]]
      : i.status === "FILA_ESPERA"
        ? [...(posicao > 1 ? ([["PRIMEIRO_DA_FILA", "Passar para 1º"]] as [Acao, string][]) : []), ["PRAZO", "Dar vaga com prazo"]]
        : i.status === "RECUSADA"
          ? [["PRAZO", "Dar vaga com prazo"]]
          : [];
  return (
    <div className="space-y-1.5">
      <span className={`inline-flex items-center whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${cor}`}>
        {rotulo}
        {i.status === "FILA_ESPERA" && ` · ${posicao}º`}
      </span>
      {i.status === "PENDENTE" && i.vagaPrazo && (
        <p className="text-xs text-slate-600">
          {venceu(i) ? "Venceu " : "Pagar até "}
          {textoDoPrazo(new Date(i.vagaPrazo))}
          {venceu(i) && ". Sai só se houver outra dupla esperando."}
        </p>
      )}
      {acoes.length > 0 && (
        <div className="flex flex-wrap gap-x-3">
          {acoes.map(([acao, texto]) => (
            <button key={acao} type="button" disabled={ocupado} onClick={() => onAcao(acao)} className="min-h-8 text-xs font-semibold text-slate-900 underline underline-offset-2 disabled:opacity-50">
              {texto}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
