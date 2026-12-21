"use client";

import { useState } from "react";
import { ImageUpload } from "@/components/ui/image-upload";
import { Alert, Button } from "@/components/admin/ui";
import { campo } from "@/components/admin/rankings/ranking-form";

export type RepasseForm = { arena: string; operacao: string; plataforma: string };
export type DadosLigaForm = { nome: string; descricao: string; logoUrl: string; rankingId: string; repasse: RepasseForm };

/** Divisao gravada (numeros, ou null) para os campos do formulario. */
export function repasseParaForm(r: { arena: number; operacao: number; plataforma: number } | null | undefined): RepasseForm {
  if (!r) return { arena: "", operacao: "", plataforma: "" };
  return { arena: String(r.arena), operacao: String(r.operacao), plataforma: String(r.plataforma) };
}

// liga nova ja vem com a divisao da Liga Play Na Quadra (R$ 55 = 35 arena + 10 operacao + 10 plataforma)
const REPASSE_PADRAO: RepasseForm = { arena: "35", operacao: "10", plataforma: "10" };
const PARTES: { chave: keyof RepasseForm; rotulo: string }[] = [
  { chave: "arena", rotulo: "Arena sede" },
  { chave: "operacao", rotulo: "Operação/troféus" },
  { chave: "plataforma", rotulo: "Plataforma" },
];
export type OpcaoRanking = { id: string; nome: string };

const rotulo = "text-[13px] font-bold text-ink";

/** Nome, ranking que pontua as etapas, descricao e logo (criar e editar). */
export function LigaForm({
  inicial,
  rankings,
  textoBotao,
  onSalvar,
  onCancelar,
}: {
  inicial?: Partial<DadosLigaForm>;
  rankings: OpcaoRanking[];
  textoBotao: string;
  onSalvar: (dados: DadosLigaForm) => Promise<void>;
  onCancelar?: () => void;
}) {
  const [dados, setDados] = useState<DadosLigaForm>({
    nome: inicial?.nome ?? "",
    descricao: inicial?.descricao ?? "",
    logoUrl: inicial?.logoUrl ?? "",
    rankingId: inicial?.rankingId ?? "",
    repasse: inicial?.repasse ?? REPASSE_PADRAO,
  });
  const totalRepasse = PARTES.reduce((s, p) => s + (Number(dados.repasse[p.chave].replace(",", ".")) || 0), 0);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  return (
    <form
      className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_220px]"
      onSubmit={async (e) => {
        e.preventDefault();
        setSalvando(true);
        setErro(null);
        try {
          await onSalvar(dados);
        } catch (err: any) {
          setErro(err?.message || "Não foi possível salvar");
        } finally {
          setSalvando(false);
        }
      }}
    >
      <div className="space-y-3">
        {erro && <Alert>{erro}</Alert>}
        <label className="block space-y-1">
          <span className={rotulo}>Nome</span>
          <input className={campo} value={dados.nome} onChange={(e) => setDados({ ...dados, nome: e.target.value })} placeholder="Liga Play Na Quadra" />
        </label>
        <label className="block space-y-1">
          <span className={rotulo}>Ranking da liga</span>
          <select className={campo} value={dados.rankingId} onChange={(e) => setDados({ ...dados, rankingId: e.target.value })}>
            <option value="">Sem ranking</option>
            {rankings.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nome}
              </option>
            ))}
          </select>
          <span className="block text-xs text-muted">Os pontos das etapas são lançados nesse ranking, que passa a mostrar a classificação por temporada.</span>
        </label>
        <fieldset className="space-y-1">
          <legend className={rotulo}>Repasse por inscrição paga (R$ por atleta)</legend>
          <div className="grid grid-cols-3 gap-2">
            {PARTES.map((p) => (
              <label key={p.chave} className="block space-y-0.5">
                <span className="block text-xs font-semibold text-ink-2">{p.rotulo}</span>
                <input
                  inputMode="decimal"
                  className={campo}
                  value={dados.repasse[p.chave]}
                  onChange={(e) => setDados({ ...dados, repasse: { ...dados.repasse, [p.chave]: e.target.value } })}
                />
              </label>
            ))}
          </div>
          <span className="block text-xs text-muted">
            {totalRepasse > 0
              ? `Inscrição de ${totalRepasse.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} por atleta. Deixe tudo vazio se a liga não tiver repasse.`
              : "Sem repasse: preencha para ver o relatório de cada etapa."}
          </span>
        </fieldset>
        <label className="block space-y-1">
          <span className={rotulo}>Descrição (opcional)</span>
          <textarea
            className="min-h-20 w-full rounded-[10px] border border-line bg-white px-3 py-2 text-sm text-ink"
            value={dados.descricao}
            onChange={(e) => setDados({ ...dados, descricao: e.target.value })}
          />
        </label>
        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={salvando}>
            {salvando ? "Salvando…" : textoBotao}
          </Button>
          {onCancelar && (
            <Button variant="ghost" onClick={onCancelar}>
              Cancelar
            </Button>
          )}
        </div>
      </div>
      <ImageUpload label="Logo" folder="ligas" value={dados.logoUrl} onChange={(url) => setDados({ ...dados, logoUrl: url })} />
    </form>
  );
}
