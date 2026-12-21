"use client";

import { useState } from "react";
import { ImageUpload } from "@/components/ui/image-upload";
import { Alert, Button } from "@/components/admin/ui";
import type { FaixaColocacao } from "@/db/schema";
import { FAIXAS, FAIXA_LABEL } from "@/lib/faixas-colocacao";

export type DadosRankingForm = {
  nome: string;
  descricao: string;
  janelaMeses: string;
  /** vazio = entrada por meses */
  janelaEtapas: string;
  imagemUrl: string;
  pontosColocacao: Partial<Record<FaixaColocacao, string>>;
};

/** Tabela de pontos gravada (numeros) para os campos do formulario (texto). */
export function pontosParaForm(p: Partial<Record<FaixaColocacao, number>> | null | undefined) {
  const r: Partial<Record<FaixaColocacao, string>> = {};
  for (const f of FAIXAS) if (p?.[f] != null) r[f] = String(p[f]);
  return r;
}

export const campo = "h-10 w-full rounded-[10px] border border-line bg-white px-3 text-sm font-semibold text-ink";
const rotulo = "text-[13px] font-bold text-ink";

/** Nome, janela do ranking de entrada, descricao e imagem (criar e editar). */
export function RankingForm({
  inicial,
  textoBotao,
  onSalvar,
  onCancelar,
}: {
  inicial?: Partial<DadosRankingForm>;
  textoBotao: string;
  onSalvar: (dados: DadosRankingForm) => Promise<void>;
  onCancelar?: () => void;
}) {
  const [dados, setDados] = useState<DadosRankingForm>({
    nome: inicial?.nome ?? "",
    descricao: inicial?.descricao ?? "",
    janelaMeses: inicial?.janelaMeses ?? "12",
    janelaEtapas: inicial?.janelaEtapas ?? "",
    imagemUrl: inicial?.imagemUrl ?? "",
    pontosColocacao: inicial?.pontosColocacao ?? {},
  });
  const [porEtapas, setPorEtapas] = useState(!!inicial?.janelaEtapas);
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
          await onSalvar({ ...dados, janelaEtapas: porEtapas ? dados.janelaEtapas || "5" : "" });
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
          <input className={campo} value={dados.nome} onChange={(e) => setDados({ ...dados, nome: e.target.value })} placeholder="Liga Master" />
        </label>
        <div className="space-y-1">
          <span className={rotulo}>Ranking de entrada: pontos d{porEtapas ? "as" : "os"} últim{porEtapas ? "as" : "os"}</span>
          <span className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min={1}
              max={porEtapas ? 50 : 120}
              aria-label={porEtapas ? "Número de etapas" : "Número de meses"}
              className={campo.replace("w-full", "w-24")}
              value={porEtapas ? dados.janelaEtapas || "5" : dados.janelaMeses}
              onChange={(e) => setDados(porEtapas ? { ...dados, janelaEtapas: e.target.value } : { ...dados, janelaMeses: e.target.value })}
            />
            <span className="flex rounded-[10px] border border-line p-0.5" role="group" aria-label="Unidade da janela">
              {[false, true].map((et) => (
                <button
                  key={String(et)}
                  type="button"
                  onClick={() => setPorEtapas(et)}
                  className={`h-8 rounded-[8px] px-3 text-[13px] font-bold ${porEtapas === et ? "bg-ink text-white" : "text-ink-2 hover:bg-sand"}`}
                >
                  {et ? "etapas" : "meses"}
                </button>
              ))}
            </span>
          </span>
          <span className="block text-xs text-muted">
            {porEtapas
              ? "Etapas = torneios lançados em cada categoria, mesmo de temporadas diferentes. O permanente soma todos os pontos, sem prazo."
              : "O ranking permanente soma todos os pontos, sem prazo."}
          </span>
        </div>
        <fieldset className="space-y-1">
          <legend className={rotulo}>Pontos por colocação nos torneios</legend>
          <div className="grid grid-cols-3 gap-2 lg:grid-cols-6">
            {FAIXAS.map((f) => (
              <label key={f} className="block space-y-0.5">
                <span className="block text-xs font-semibold text-ink-2">{FAIXA_LABEL[f]}</span>
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  className={campo}
                  value={dados.pontosColocacao[f] ?? ""}
                  onChange={(e) => setDados({ ...dados, pontosColocacao: { ...dados.pontosColocacao, [f]: e.target.value } })}
                />
              </label>
            ))}
          </div>
          <span className="block text-xs text-muted">
            Cada atleta da dupla recebe os pontos da fase em que terminou. Faixa em branco vale 0; tudo em branco = sem pontuação automática.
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
      <ImageUpload label="Imagem" folder="rankings" value={dados.imagemUrl} onChange={(url) => setDados({ ...dados, imagemUrl: url })} />
    </form>
  );
}

export function rotuloJanela(meses: number, etapas?: number | null) {
  if (etapas) return etapas === 1 ? "última etapa" : `últimas ${etapas} etapas`;
  return meses === 1 ? "último mês" : `últimos ${meses} meses`;
}

export function formatarData(d: string) {
  return d.split("-").reverse().join("/");
}
