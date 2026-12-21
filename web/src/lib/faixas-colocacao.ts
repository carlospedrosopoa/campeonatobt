import type { FaixaColocacao } from "@/db/schema";

// faixas de colocacao final, da melhor para a pior (compartilhado entre servidor e telas)
export const FAIXAS: FaixaColocacao[] = ["CAMPEAO", "VICE", "SEMI", "QUARTAS", "OITAVAS", "GRUPOS"];

export const FAIXA_LABEL: Record<FaixaColocacao, string> = {
  CAMPEAO: "Campeão",
  VICE: "Vice",
  SEMI: "Semifinal",
  QUARTAS: "Quartas",
  OITAVAS: "Oitavas",
  GRUPOS: "Fase de grupos",
};
