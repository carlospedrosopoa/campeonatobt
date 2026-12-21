"use client";

import { useState } from "react";
import { ImageUpload } from "@/components/ui/image-upload";
import { Alert, Button } from "@/components/admin/ui";
import { campo } from "@/components/admin/rankings/ranking-form";

export type DadosLigaForm = { nome: string; descricao: string; logoUrl: string; rankingId: string };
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
  });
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
