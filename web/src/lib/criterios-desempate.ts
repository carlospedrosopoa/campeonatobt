export type CriterioDesempateGrupo = "PONTOS" | "CONFRONTO_DIRETO" | "SALDO_GAMES" | "GAMES_PRO" | "VITORIAS" | "SETS_PRO" | "SORTEIO";

/** Critérios usados na classificação dos grupos, na ordem em que são aplicados. */
export function criteriosDesempateGrupo(superCampeonato: boolean): CriterioDesempateGrupo[] {
  return superCampeonato
    ? ["PONTOS", "VITORIAS", "SETS_PRO", "SALDO_GAMES", "SORTEIO"]
    : ["VITORIAS", "SALDO_GAMES", "CONFRONTO_DIRETO", "GAMES_PRO", "SORTEIO"];
}

export const ROTULO_CRITERIO_DESEMPATE: Record<CriterioDesempateGrupo, string> = {
  PONTOS: "Pontos",
  VITORIAS: "Vitórias",
  SALDO_GAMES: "Saldo de games (SG)",
  CONFRONTO_DIRETO: "Confronto direto",
  GAMES_PRO: "Games pró (GP)",
  SETS_PRO: "Sets pró (SP)",
  SORTEIO: "Sorteio",
};

/** Ordem entre classificadas de grupos diferentes na mesma colocação (ex.: as 1ªs), usada para montar o mata-mata. */
export const NOTA_ENTRE_GRUPOS =
  "No mata-mata entram primeiro as 1ªs de cada grupo, depois as 2ªs. Entre as de mesma colocação vale vitórias, saldo de games e games pró; se ainda empatar, fica na frente a do grupo de letra anterior (A antes de B).";

export const NOTA_EMPATE_MULTIPLO =
  "Empate entre 3 ou mais: no confronto direto contam as vitórias nos jogos entre as empatadas. Se um critério separa só parte delas, as que seguem empatadas recomeçam pelos critérios do início — assim, se sobrarem 2, vale o jogo entre as duas.";
