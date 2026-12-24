import { rotuloQuadra } from "@/lib/quadra";
import { ordemSementesChave, quartasGrupos6Bye, quartasSeis } from "@/lib/cruzamento-sem-repeticao";

type PartidaTabelaPdf = {
  id: string;
  grupoNome: string | null;
  rodadaNome?: string | null;
  rodadaNumero?: number | null;
  arenaNome?: string | null;
  quadra?: string | null;
  dataHorario?: string | null;
  status: string;
  equipeAId: string;
  equipeANome: string | null;
  equipeBId: string;
  equipeBNome: string | null;
  detalhesPlacar: { set: number; a: number; b: number; tiebreak?: boolean; tbA?: number; tbB?: number }[] | null;
};

type CategoriaConfigTabelaPdf = {
  formato: "GRUPOS" | "MATA_MATA" | "LIGA" | "AMERICANO";
  classificacao?: { porGrupo: number; melhoresTerceiros?: number };
  fase2?: { habilitada: boolean; temFinal: boolean };
  mataMata?: {
    estrutura?: "PADRAO" | "SUPER_CAMPEONATO_6" | "GRUPOS_6_MELHORES_PRIMEIROS_BYE" | "GRUPOS_8_CRUZAMENTO_PADRAO" | "GRUPOS_10_CRUZAMENTO_PADRAO";
    quantidadeClassificados?: number;
    habilitarReseed?: boolean | "AUTO" | "SEMPRE" | "NUNCA";
  };
};

type GrupoClassificacaoTabelaPdf = {
  grupoNome: string;
  equipes: {
    equipeId: string;
    equipeNome?: string;
    pontos: number;
    jogosVencidos?: number;
    jogosJogados?: number;
    saldoGames: number;
    gamesPro?: number;
  }[];
};

type AbrirTabelaJogosPdfPorChavesParams = {
  torneioNome: string;
  categoriaNome: string;
  torneioBannerUrl?: string | null;
  partidas: PartidaTabelaPdf[];
  config?: CategoriaConfigTabelaPdf | null;
  classificacao?: GrupoClassificacaoTabelaPdf[];
  superCampeonato?: boolean;
};

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatDataHora(value?: string | null) {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatPlacar(detalhes: PartidaTabelaPdf["detalhesPlacar"]) {
  if (!detalhes || detalhes.length === 0) return "-";
  return detalhes
    .slice()
    .sort((a, b) => a.set - b.set)
    .map((set) => {
      if (set.tiebreak && set.tbA !== undefined && set.tbB !== undefined) {
        return `${set.a}-${set.b} (${set.tbA}-${set.tbB})`;
      }
      return `${set.a}-${set.b}`;
    })
    .join(" ");
}

function faseParaQuantidade(quantidade: number) {
  if (quantidade <= 2) return "Final";
  if (quantidade === 4) return "Semifinais";
  if (quantidade === 8) return "Quartas de final";
  if (quantidade === 16) return "Oitavas de final";
  return "Mata-mata";
}

function formatarPosicaoClassificacao(posicao: number) {
  return `${posicao}º`;
}

type EquipeClassificadaPdf = {
  equipeId: string;
  equipeNome: string;
  grupoNome: string;
  rankGrupo: number;
  pontos: number;
  jogosVencidos?: number;
  jogosJogados?: number;
  saldoGames: number;
  gamesPro?: number;
};

function extrairEquipesOrdenadasEliminatorias(params: AbrirTabelaJogosPdfPorChavesParams): EquipeClassificadaPdf[] {
  const config = params.config;
  const grupos = (params.classificacao ?? []).slice().sort((a, b) =>
    a.grupoNome.localeCompare(b.grupoNome, "pt-BR", { numeric: true, sensitivity: "base" })
  );
  if (!config) return [];
  const porGrupo = config.classificacao?.porGrupo ?? 2;
  const melhoresTerceiros = config.classificacao?.melhoresTerceiros ?? 0;

  const todas: EquipeClassificadaPdf[] = [];
  for (const g of grupos) {
    for (let i = 0; i < Math.min(g.equipes.length, porGrupo); i += 1) {
      const eq = g.equipes[i];
      if (eq) {
        todas.push({
          equipeId: eq.equipeId,
          equipeNome: (eq.equipeNome || eq.equipeId.slice(0, 8)).toString(),
          grupoNome: g.grupoNome,
          rankGrupo: i + 1,
          pontos: eq.pontos ?? 0,
          jogosVencidos: eq.jogosVencidos,
          jogosJogados: (eq as any).jogosJogados ?? 0,
          saldoGames: eq.saldoGames ?? 0,
          gamesPro: (eq as any).gamesPro ?? 0,
        });
      }
    }
  }

  if (melhoresTerceiros > 0) {
    const terceiros: EquipeClassificadaPdf[] = [];
    for (const g of grupos) {
      const eq = g.equipes[2];
      if (eq) {
        terceiros.push({
          equipeId: eq.equipeId,
          equipeNome: (eq.equipeNome || eq.equipeId.slice(0, 8)).toString(),
          grupoNome: g.grupoNome,
          rankGrupo: 3,
          pontos: eq.pontos ?? 0,
          jogosVencidos: eq.jogosVencidos,
          jogosJogados: (eq as any).jogosJogados ?? 0,
          saldoGames: eq.saldoGames ?? 0,
          gamesPro: (eq as any).gamesPro ?? 0,
        });
      }
    }
    terceiros.sort((a, b) => {
      const va = a.jogosVencidos ?? 0;
      const vb = b.jogosVencidos ?? 0;
      if (vb !== va) return vb - va;
      if ((b.saldoGames ?? 0) !== (a.saldoGames ?? 0)) return (b.saldoGames ?? 0) - (a.saldoGames ?? 0);
      const apA = calcularApEquipe(a);
      const apB = calcularApEquipe(b);
      if (Math.abs(apB - apA) > 0.0001) return apB - apA;
      if ((b.gamesPro ?? 0) !== (a.gamesPro ?? 0)) return (b.gamesPro ?? 0) - (a.gamesPro ?? 0);
      return a.equipeId.localeCompare(b.equipeId);
    });
    for (let i = 0; i < Math.min(melhoresTerceiros, terceiros.length); i += 1) {
      todas.push(terceiros[i]);
    }
  }

  todas.sort((a, b) => {
    const va = a.jogosVencidos ?? 0;
    const vb = b.jogosVencidos ?? 0;
    if (vb !== va) return vb - va;
    if ((b.saldoGames ?? 0) !== (a.saldoGames ?? 0)) return (b.saldoGames ?? 0) - (a.saldoGames ?? 0);
    const apA = calcularApEquipe(a);
    const apB = calcularApEquipe(b);
    if (Math.abs(apB - apA) > 0.0001) return apB - apA;
    if ((b.gamesPro ?? 0) !== (a.gamesPro ?? 0)) return (b.gamesPro ?? 0) - (a.gamesPro ?? 0);
    return a.equipeId.localeCompare(b.equipeId);
  });

  return todas;
}

function obterColocadoGrupo(
  params: AbrirTabelaJogosPdfPorChavesParams,
  grupoNome: string,
  posicao: number
): EquipeClassificadaPdf | null {
  const grupo = (params.classificacao ?? []).find(
    (g) => g.grupoNome.localeCompare(grupoNome, "pt-BR", { sensitivity: "base" }) === 0
  );
  const eq = grupo?.equipes?.[posicao - 1];
  if (!eq) return null;
  return {
    equipeId: eq.equipeId,
    equipeNome: (eq.equipeNome || eq.equipeId.slice(0, 8)).toString(),
    grupoNome,
    rankGrupo: posicao,
    pontos: eq.pontos ?? 0,
    jogosVencidos: eq.jogosVencidos,
    jogosJogados: (eq as any).jogosJogados ?? 0,
    saldoGames: eq.saldoGames ?? 0,
    gamesPro: (eq as any).gamesPro ?? 0,
  };
}

function formatarEquipeComNome(
  equipe: EquipeClassificadaPdf | null,
  rotuloGenerico: string
) {
  if (!equipe) return rotuloGenerico;
  return `${equipe.equipeNome} (${rotuloGenerico})`;
}

function calcularApEquipe(e: { pontos?: number; jogosJogados?: number } | null | undefined) {
  const p = Number(e?.pontos ?? 0);
  const j = Number(e?.jogosJogados ?? 0);
  return j <= 0 ? 0 : (p / (j * 3)) * 100;
}

function montarSecaoEliminatorias(params: AbrirTabelaJogosPdfPorChavesParams) {
  const config = params.config;
  const grupos = (params.classificacao ?? [])
    .slice()
    .sort((a, b) => a.grupoNome.localeCompare(b.grupoNome, "pt-BR", { numeric: true, sensitivity: "base" }));

  if (!config || config.formato !== "GRUPOS") return "";
  if (config.fase2?.habilitada === false) return "";

  if (grupos.length === 1 && (config.fase2?.temFinal ?? true) === false) {
    return `
      <section class="eliminatorias">
        <div class="eliminatorias-topo">
          <h2>Como sera o mata-mata</h2>
        </div>
        <p class="eliminatorias-intro">
          Nesta categoria, a competicao termina na fase de grupos. Nao ha cruzamentos eliminatorios ate a final.
        </p>
      </section>
    `;
  }

  // os nomes so entram nos cruzamentos quando a fase de grupos terminou; antes disso, so as posicoes
  const partidasGrupos = (params.partidas ?? []).filter((p) => p.grupoNome);
  const gruposConcluidos =
    partidasGrupos.length > 0 && partidasGrupos.every((p) => ["FINALIZADA", "WO", "CANCELADA"].includes(p.status));
  const nomeSeDefinido = (equipe: EquipeClassificadaPdf | null, rotulo: string) =>
    formatarEquipeComNome(gruposConcluidos ? equipe : null, rotulo);
  const mesmoGrupo = (a: EquipeClassificadaPdf, b: EquipeClassificadaPdf) => a.grupoNome === b.grupoNome;

  const porGrupo = config.classificacao?.porGrupo ?? 2;
  const melhoresTerceiros = config.classificacao?.melhoresTerceiros ?? 0;
  const totalClassificadosCalc = grupos.length * porGrupo + melhoresTerceiros;
  const totalClassificados = params.superCampeonato
    ? (config.mataMata?.quantidadeClassificados ?? totalClassificadosCalc ?? 4)
    : totalClassificadosCalc;

  const estruturaConfig = config.mataMata?.estrutura ?? "PADRAO";
  const ehGrupos6MelhoresPrimeirosByeDetectado =
    grupos.length === 3 && porGrupo === 2 && melhoresTerceiros === 0 && totalClassificadosCalc === 6;
  const ehGrupos6MelhoresPrimeirosBye =
    estruturaConfig === "GRUPOS_6_MELHORES_PRIMEIROS_BYE" ||
    ehGrupos6MelhoresPrimeirosByeDetectado;
  const ehGrupos10CruzamentoDetectado =
    grupos.length === 5 && porGrupo === 2 && melhoresTerceiros === 0 && totalClassificadosCalc === 10;
  const ehGrupos10Cruzamento =
    estruturaConfig === "GRUPOS_10_CRUZAMENTO_PADRAO" || ehGrupos10CruzamentoDetectado;
  const rankingOrdenado = extrairEquipesOrdenadasEliminatorias(params);
  const equipeNaPosicaoGeral = (posicao: number) =>
    rankingOrdenado[posicao - 1] ?? null;

  const rounds: { titulo: string; jogos: string[] }[] = [];
  const observacoes: string[] = [];
  const classificadosDiretos: { label: string; equipe: EquipeClassificadaPdf | null }[] = [];

  if (params.superCampeonato) {
    if (totalClassificados <= 2) {
      const eq1 = equipeNaPosicaoGeral(1);
      const eq2 = equipeNaPosicaoGeral(2);
      rounds.push({
        titulo: "Final",
        jogos: [
          `F: ${nomeSeDefinido(eq1, "1o colocado geral")} x ${nomeSeDefinido(eq2, "2o colocado geral")}`,
        ],
      });
    } else if (totalClassificados === 4) {
      const eq1 = equipeNaPosicaoGeral(1);
      const eq2 = equipeNaPosicaoGeral(2);
      const eq3 = equipeNaPosicaoGeral(3);
      const eq4 = equipeNaPosicaoGeral(4);
      rounds.push({
        titulo: "Semifinais",
        jogos: [
          `SF1: ${nomeSeDefinido(eq1, "1o colocado geral")} x ${nomeSeDefinido(eq4, "4o colocado geral")}`,
          `SF2: ${nomeSeDefinido(eq2, "2o colocado geral")} x ${nomeSeDefinido(eq3, "3o colocado geral")}`,
        ],
      });
      rounds.push({
        titulo: "Final",
        jogos: ["F: vencedor da SF1 x vencedor da SF2"],
      });
      observacoes.push("Os 4 melhores colocados gerais se enfrentam em cruzamento 1x4 / 2x3.");
    } else if (totalClassificados === 6) {
      const s1 = equipeNaPosicaoGeral(1);
      const s2 = equipeNaPosicaoGeral(2);
      const eq3 = equipeNaPosicaoGeral(3);
      const eq4 = equipeNaPosicaoGeral(4);
      const eq5 = equipeNaPosicaoGeral(5);
      const eq6 = equipeNaPosicaoGeral(6);
      classificadosDiretos.push({ label: "1o colocado geral (bye p/ Semifinal)", equipe: s1 });
      classificadosDiretos.push({ label: "2o colocado geral (bye p/ Semifinal)", equipe: s2 });
      rounds.push({
        titulo: "Quartas de final",
        jogos: [
          `J1: ${nomeSeDefinido(eq3, "3o colocado geral")} x ${nomeSeDefinido(eq6, "6o colocado geral")}`,
          `J2: ${nomeSeDefinido(eq4, "4o colocado geral")} x ${nomeSeDefinido(eq5, "5o colocado geral")}`,
        ],
      });
      rounds.push({
        titulo: "Semifinais",
        jogos: [
          `SF1: ${nomeSeDefinido(s1, "1o colocado geral")} x pior vencedor das quartas`,
          `SF2: ${nomeSeDefinido(s2, "2o colocado geral")} x melhor vencedor das quartas`,
        ],
      });
      rounds.push({
        titulo: "Final",
        jogos: ["F: vencedor da SF1 x vencedor da SF2"],
      });
      observacoes.push("Os 1o e 2o colocados gerais entram direto nas semifinais.");
      observacoes.push("A ordem das semifinais respeita a campanha da fase de grupos.");
    } else if ([8, 16].includes(totalClassificados)) {
      const primeiraFase = faseParaQuantidade(totalClassificados);
      const jogosPrimeiraFase: string[] = [];
      for (let i = 1; i <= totalClassificados / 2; i += 1) {
        const eqA = equipeNaPosicaoGeral(i);
        const eqB = equipeNaPosicaoGeral(totalClassificados + 1 - i);
        jogosPrimeiraFase.push(
          `J${i}: ${nomeSeDefinido(eqA, formatarPosicaoClassificacao(i))} x ${nomeSeDefinido(eqB, formatarPosicaoClassificacao(totalClassificados + 1 - i))}`
        );
      }
      rounds.push({ titulo: primeiraFase, jogos: jogosPrimeiraFase });
      rounds.push({
        titulo: "Semifinais",
        jogos: [
          `SF1: Vencedor do J1 x Vencedor do J2`,
          `SF2: Vencedor do J${totalClassificados / 2 - 1} x Vencedor do J${totalClassificados / 2}`,
        ],
      });
      rounds.push({
        titulo: "Final",
        jogos: ["F: Vencedor da SF1 x Vencedor da SF2"],
      });
    } else {
      rounds.push({
        titulo: faseParaQuantidade(totalClassificados),
        jogos: [`Mata-mata com os ${totalClassificados} primeiros colocados gerais.`],
      });
      rounds.push({
        titulo: "Final",
        jogos: ["F: definida apos a fase anterior."],
      });
      observacoes.push(`Serao classificados ${totalClassificados} colocados gerais para o mata-mata.`);
    }
  } else if (ehGrupos6MelhoresPrimeirosBye) {
    const primeirosPorGrupo: EquipeClassificadaPdf[] = [];
    for (const g of grupos) {
      const e = g.equipes?.[0];
      if (e) {
        primeirosPorGrupo.push({
          equipeId: e.equipeId,
          equipeNome: (e.equipeNome || e.equipeId.slice(0, 8)).toString(),
          grupoNome: g.grupoNome,
          rankGrupo: 1,
          pontos: e.pontos ?? 0,
          jogosVencidos: e.jogosVencidos,
          jogosJogados: (e as any).jogosJogados ?? 0,
          saldoGames: e.saldoGames ?? 0,
          gamesPro: (e as any).gamesPro ?? 0,
        });
      }
    }
    primeirosPorGrupo.sort((a, b) => {
      const va = a.jogosVencidos ?? 0;
      const vb = b.jogosVencidos ?? 0;
      if (vb !== va) return vb - va;
      if ((b.saldoGames ?? 0) !== (a.saldoGames ?? 0)) return (b.saldoGames ?? 0) - (a.saldoGames ?? 0);
      const apA = calcularApEquipe(a);
      const apB = calcularApEquipe(b);
      if (Math.abs(apB - apA) > 0.0001) return apB - apA;
      if ((b.gamesPro ?? 0) !== (a.gamesPro ?? 0)) return (b.gamesPro ?? 0) - (a.gamesPro ?? 0);
      return a.equipeId.localeCompare(b.equipeId);
    });

    const segundosPorGrupo: EquipeClassificadaPdf[] = [];
    for (const g of grupos) {
      const e = g.equipes?.[1];
      if (e) {
        segundosPorGrupo.push({
          equipeId: e.equipeId,
          equipeNome: (e.equipeNome || e.equipeId.slice(0, 8)).toString(),
          grupoNome: g.grupoNome,
          rankGrupo: 2,
          pontos: e.pontos ?? 0,
          jogosVencidos: e.jogosVencidos,
          jogosJogados: (e as any).jogosJogados ?? 0,
          saldoGames: e.saldoGames ?? 0,
          gamesPro: (e as any).gamesPro ?? 0,
        });
      }
    }
    segundosPorGrupo.sort((a, b) => {
      const va = a.jogosVencidos ?? 0;
      const vb = b.jogosVencidos ?? 0;
      if (vb !== va) return vb - va;
      if ((b.saldoGames ?? 0) !== (a.saldoGames ?? 0)) return (b.saldoGames ?? 0) - (a.saldoGames ?? 0);
      const apA = calcularApEquipe(a);
      const apB = calcularApEquipe(b);
      if (Math.abs(apB - apA) > 0.0001) return apB - apA;
      if ((b.gamesPro ?? 0) !== (a.gamesPro ?? 0)) return (b.gamesPro ?? 0) - (a.gamesPro ?? 0);
      return a.equipeId.localeCompare(b.equipeId);
    });

    const bye1 = primeirosPorGrupo[0] ?? null;
    const bye2 = primeirosPorGrupo[1] ?? null;
    const terceiroPrimeiro = primeirosPorGrupo[2] ?? null;
    const piorSegundo = segundosPorGrupo[2] ?? null;
    const segundoA = segundosPorGrupo[0] ?? null;
    const segundoB = segundosPorGrupo[1] ?? null;

    const grupoDoBye = (e: EquipeClassificadaPdf) => (gruposConcluidos ? ` (${e.grupoNome})` : "");
    if (bye1) classificadosDiretos.push({ label: `Melhor 1o colocado${grupoDoBye(bye1)} - bye p/ Semifinal`, equipe: bye1 });
    if (bye2) classificadosDiretos.push({ label: `2o melhor 1o colocado${grupoDoBye(bye2)} - bye p/ Semifinal`, equipe: bye2 });

    let quartasBye: { a: EquipeClassificadaPdf | null; b: EquipeClassificadaPdf | null }[] = [
      { a: terceiroPrimeiro, b: piorSegundo },
      { a: segundoA, b: segundoB },
    ];
    if (gruposConcluidos && terceiroPrimeiro && segundoA && segundoB && piorSegundo) {
      quartasBye = quartasGrupos6Bye(terceiroPrimeiro, [segundoA, segundoB, piorSegundo], mesmoGrupo);
    }
    const rotuloBye = (e: EquipeClassificadaPdf | null, padrao: string) =>
      e && e === terceiroPrimeiro
        ? "3o melhor 1o colocado"
        : e && e === segundoA
          ? "melhor 2o colocado"
          : e && e === segundoB
            ? "2o melhor 2o colocado"
            : e && e === piorSegundo
              ? "pior 2o colocado"
              : padrao;

    rounds.push({
      titulo: "Quartas de final",
      jogos: [
        `J1: ${nomeSeDefinido(quartasBye[0].a, rotuloBye(quartasBye[0].a, "3o melhor 1o colocado"))} x ${nomeSeDefinido(quartasBye[0].b, rotuloBye(quartasBye[0].b, "pior 2o colocado"))}`,
        `J2: ${nomeSeDefinido(quartasBye[1].a, rotuloBye(quartasBye[1].a, "melhor 2o colocado"))} x ${nomeSeDefinido(quartasBye[1].b, rotuloBye(quartasBye[1].b, "2o melhor 2o colocado"))}`,
      ],
    });
    rounds.push({
      titulo: "Semifinais",
      jogos: [
        `SF1: ${nomeSeDefinido(bye1, "1o melhor 1o colocado")} x pior vencedor das quartas`,
        `SF2: ${nomeSeDefinido(bye2, "2o melhor 1o colocado")} x melhor vencedor das quartas`,
      ],
    });
    rounds.push({
      titulo: "Final",
      jogos: ["F: vencedor da SF1 x vencedor da SF2"],
    });
    observacoes.push("Os 2 melhores primeiros colocados entre os grupos passam direto para as semifinais.");
    observacoes.push("Os 3o melhor 1o colocado e os 2o colocados disputam as quartas de final.");
    observacoes.push("A ordem das semifinais respeita a campanha da fase de grupos.");
  } else if (grupos.length === 1 && totalClassificados === 2) {
    const eq1 = equipeNaPosicaoGeral(1);
    const eq2 = equipeNaPosicaoGeral(2);
    rounds.push({
      titulo: "Final",
      jogos: [`F: ${nomeSeDefinido(eq1, "1o colocado geral")} x ${nomeSeDefinido(eq2, "2o colocado geral")}`],
    });
  } else if (totalClassificados === 6) {
    const eq1 = equipeNaPosicaoGeral(1);
    const eq2 = equipeNaPosicaoGeral(2);
    const eq3 = equipeNaPosicaoGeral(3);
    const eq4 = equipeNaPosicaoGeral(4);
    const eq5 = equipeNaPosicaoGeral(5);
    const eq6 = equipeNaPosicaoGeral(6);
    if (eq1) classificadosDiretos.push({ label: "1o melhor classificado - bye p/ Semifinal", equipe: eq1 });
    if (eq2) classificadosDiretos.push({ label: "2o melhor classificado - bye p/ Semifinal", equipe: eq2 });
    const posicoes = [eq3, eq4, eq5, eq6];
    let quartas6: { a: EquipeClassificadaPdf | null; b: EquipeClassificadaPdf | null }[] = [
      { a: eq3, b: eq6 },
      { a: eq4, b: eq5 },
    ];
    if (gruposConcluidos && eq3 && eq4 && eq5 && eq6) quartas6 = quartasSeis(eq3, eq4, eq5, eq6, mesmoGrupo);
    const rotulo6 = (e: EquipeClassificadaPdf | null, padrao: number) =>
      formatarPosicaoClassificacao(e && posicoes.includes(e) ? posicoes.indexOf(e) + 3 : padrao);
    rounds.push({
      titulo: "Quartas de final",
      jogos: [
        `J1: ${nomeSeDefinido(quartas6[0].a, rotulo6(quartas6[0].a, 3))} x ${nomeSeDefinido(quartas6[0].b, rotulo6(quartas6[0].b, 6))}`,
        `J2: ${nomeSeDefinido(quartas6[1].a, rotulo6(quartas6[1].a, 4))} x ${nomeSeDefinido(quartas6[1].b, rotulo6(quartas6[1].b, 5))}`,
      ],
    });
    rounds.push({
      titulo: "Semifinais",
      jogos: [
        `SF1: ${nomeSeDefinido(eq1, formatarPosicaoClassificacao(1))} x Vencedor do J2`,
        `SF2: ${nomeSeDefinido(eq2, formatarPosicaoClassificacao(2))} x Vencedor do J1`,
      ],
    });
    rounds.push({
      titulo: "Final",
      jogos: ["F: Vencedor da SF1 x Vencedor da SF2"],
    });
  } else if (grupos.length === 2 && porGrupo >= 2 && totalClassificados === 4) {
    const g0 = grupos[0]?.grupoNome || "Grupo A";
    const g1 = grupos[1]?.grupoNome || "Grupo B";
    const g0p1 = obterColocadoGrupo(params, g0, 1);
    const g0p2 = obterColocadoGrupo(params, g0, 2);
    const g1p1 = obterColocadoGrupo(params, g1, 1);
    const g1p2 = obterColocadoGrupo(params, g1, 2);
    rounds.push({
      titulo: "Semifinais",
      jogos: [
        `SF1: ${nomeSeDefinido(g0p1, `1o do ${g0}`)} x ${nomeSeDefinido(g1p2, `2o do ${g1}`)}`,
        `SF2: ${nomeSeDefinido(g1p1, `1o do ${g1}`)} x ${nomeSeDefinido(g0p2, `2o do ${g0}`)}`,
      ],
    });
    rounds.push({
      titulo: "Final",
      jogos: ["F: vencedor da SF1 x vencedor da SF2"],
    });
  } else if (grupos.length === 4 && porGrupo >= 2 && totalClassificados === 8) {
    const g0 = grupos[0]?.grupoNome || "Grupo A";
    const g1 = grupos[1]?.grupoNome || "Grupo B";
    const g2 = grupos[2]?.grupoNome || "Grupo C";
    const g3 = grupos[3]?.grupoNome || "Grupo D";
    rounds.push({
      titulo: "Quartas de final",
      jogos: [
        `J1: ${nomeSeDefinido(obterColocadoGrupo(params, g0, 1), `1o do ${g0}`)} x ${nomeSeDefinido(obterColocadoGrupo(params, g3, 2), `2o do ${g3}`)}`,
        `J2: ${nomeSeDefinido(obterColocadoGrupo(params, g1, 1), `1o do ${g1}`)} x ${nomeSeDefinido(obterColocadoGrupo(params, g2, 2), `2o do ${g2}`)}`,
        `J3: ${nomeSeDefinido(obterColocadoGrupo(params, g2, 1), `1o do ${g2}`)} x ${nomeSeDefinido(obterColocadoGrupo(params, g1, 2), `2o do ${g1}`)}`,
        `J4: ${nomeSeDefinido(obterColocadoGrupo(params, g3, 1), `1o do ${g3}`)} x ${nomeSeDefinido(obterColocadoGrupo(params, g0, 2), `2o do ${g0}`)}`,
      ],
    });
    rounds.push({
      titulo: "Semifinais",
      jogos: ["SF1: vencedor do J1 x vencedor do J2", "SF2: vencedor do J3 x vencedor do J4"],
    });
    rounds.push({
      titulo: "Final",
      jogos: ["F: vencedor da SF1 x vencedor da SF2"],
    });
  } else if (ehGrupos10Cruzamento || totalClassificados === 10) {
    const tamanhoChave = 16;
    const pot = 10;
    const sementes: EquipeClassificadaPdf[] = [];
    for (let r = 1; r <= 2; r += 1) {
      for (let i = 0; i < grupos.length; i += 1) {
        const g = grupos[i];
        const eq = g?.equipes?.[r - 1];
        if (eq) {
          sementes.push({
            equipeId: eq.equipeId,
            equipeNome: (eq.equipeNome || eq.equipeId.slice(0, 8)).toString(),
            grupoNome: g.grupoNome,
            rankGrupo: r,
            pontos: eq.pontos ?? 0,
            jogosVencidos: eq.jogosVencidos,
            jogosJogados: (eq as any).jogosJogados ?? 0,
            saldoGames: eq.saldoGames ?? 0,
            gamesPro: (eq as any).gamesPro ?? 0,
          });
        }
      }
      if (r === 1) {
        sementes.sort((a, b) => {
          if ((b.jogosVencidos ?? 0) !== (a.jogosVencidos ?? 0)) return (b.jogosVencidos ?? 0) - (a.jogosVencidos ?? 0);
          if ((b.saldoGames ?? 0) !== (a.saldoGames ?? 0)) return (b.saldoGames ?? 0) - (a.saldoGames ?? 0);
          const apA = calcularApEquipe(a);
          const apB = calcularApEquipe(b);
          if (Math.abs(apB - apA) > 0.0001) return apB - apA;
          return (b.gamesPro ?? 0) - (a.gamesPro ?? 0);
        });
      } else {
        sementes.sort((a, b) => {
          if (a.rankGrupo !== b.rankGrupo) return a.rankGrupo - b.rankGrupo;
          if ((b.jogosVencidos ?? 0) !== (a.jogosVencidos ?? 0)) return (b.jogosVencidos ?? 0) - (a.jogosVencidos ?? 0);
          if ((b.saldoGames ?? 0) !== (a.saldoGames ?? 0)) return (b.saldoGames ?? 0) - (a.saldoGames ?? 0);
          const apA = calcularApEquipe(a);
          const apB = calcularApEquipe(b);
          if (Math.abs(apB - apA) > 0.0001) return apB - apA;
          return (b.gamesPro ?? 0) - (a.gamesPro ?? 0);
        });
      }
    }
    const byesCount = tamanhoChave - pot;
    for (let i = 0; i < byesCount; i += 1) {
      const eq = sementes[i] ?? null;
      if (eq) classificadosDiretos.push({ label: `${formatarPosicaoClassificacao(i + 1)} classificado - bye p/ quartas`, equipe: eq });
    }
    const jogosPrimeiraFase: string[] = [];
    let jogoIdx = 0;
    for (let i = 0; i < tamanhoChave / 2; i += 1) {
      const idx1 = i;
      const idx2 = tamanhoChave - 1 - i;
      if (idx1 < pot && idx2 < pot) {
        jogoIdx += 1;
        const eqA = sementes[idx1] ?? null;
        const eqB = sementes[idx2] ?? null;
        jogosPrimeiraFase.push(
          `J${jogoIdx}: ${nomeSeDefinido(eqA, formatarPosicaoClassificacao(idx1 + 1))} x ${nomeSeDefinido(eqB, formatarPosicaoClassificacao(idx2 + 1))}`
        );
      }
    }
    rounds.push({ titulo: "Oitavas de final", jogos: jogosPrimeiraFase });
    rounds.push({ titulo: "Quartas de final", jogos: [
      "Q1: Vencedor do J1 x 8o classificado (bye)",
      "Q2: 4o classificado (bye) x 5o classificado (bye)",
      "Q3: 2o classificado (bye) x 7o classificado (bye)",
      "Q4: 3o classificado (bye) x Vencedor do J2",
    ]});
    rounds.push({ titulo: "Semifinais", jogos: [
      "SF1: Vencedor de Q1 x Vencedor de Q2",
      "SF2: Vencedor de Q3 x Vencedor de Q4",
    ]});
    rounds.push({ titulo: "Final", jogos: ["F: Vencedor da SF1 x Vencedor da SF2"] });
    observacoes.push("10 classificados (5 chaves x 2) geram chave com 16 slots; os 6 melhores seeds passam direto pelas oitavas (bye).");
  } else if ([2, 4, 8, 12, 16].includes(totalClassificados)) {
    // chave por semente na ordem do chaveamento: 1o e 2o so se cruzam na final; com 12, os 4 melhores passam direto
    let tamanho = 1;
    while (tamanho < totalClassificados) tamanho *= 2;
    const nomeRodada = (vagas: number) =>
      vagas === 16 ? "Oitavas de final" : vagas === 8 ? "Quartas de final" : vagas === 4 ? "Semifinais" : "Final";
    const prefixoRodada = (vagas: number) => (vagas === 16 ? "J" : vagas === 8 ? "Q" : vagas === 4 ? "SF" : "F");
    const ordem = ordemSementesChave(tamanho);
    let vagas: string[] = [];
    const jogosPrimeiraFase: string[] = [];
    let jogoIdx = 0;
    const prefixoInicial = prefixoRodada(tamanho);
    for (let i = 0; i < ordem.length; i += 2) {
      const x = Math.min(ordem[i], ordem[i + 1]);
      const y = Math.max(ordem[i], ordem[i + 1]);
      if (y <= totalClassificados) {
        jogoIdx += 1;
        const rotulo = tamanho === 2 ? "F" : `${prefixoInicial}${jogoIdx}`;
        jogosPrimeiraFase.push(
          `${rotulo}: ${nomeSeDefinido(equipeNaPosicaoGeral(x), formatarPosicaoClassificacao(x))} x ${nomeSeDefinido(equipeNaPosicaoGeral(y), formatarPosicaoClassificacao(y))}`
        );
        vagas.push(`Vencedor do ${rotulo}`);
      } else {
        const eq = equipeNaPosicaoGeral(x);
        if (eq) classificadosDiretos.push({ label: `${formatarPosicaoClassificacao(x)} classificado - bye p/ ${nomeRodada(tamanho / 2).toLowerCase()}`, equipe: eq });
        vagas.push(`${formatarPosicaoClassificacao(x)} classificado`);
      }
    }
    rounds.push({ titulo: nomeRodada(tamanho), jogos: jogosPrimeiraFase });
    while (vagas.length > 1) {
      const qtd = vagas.length;
      const prefixo = prefixoRodada(qtd);
      const jogos: string[] = [];
      const proximas: string[] = [];
      for (let i = 0; i < qtd; i += 2) {
        const rotulo = qtd === 2 ? "F" : `${prefixo}${i / 2 + 1}`;
        jogos.push(`${rotulo}: ${vagas[i]} x ${vagas[i + 1]}`);
        proximas.push(`Vencedor ${qtd === 4 ? "da" : "do"} ${rotulo}`);
      }
      rounds.push({ titulo: nomeRodada(qtd), jogos });
      vagas = proximas;
    }
    if (totalClassificados === 12) {
      observacoes.push("12 classificados geram chave com 16 vagas; os 4 melhores passam direto para as quartas (bye).");
    }
  } else {
    observacoes.push("Os cruzamentos do mata-mata dependem da quantidade final de classificados desta categoria.");
  }

  if (melhoresTerceiros > 0) {
    observacoes.push(`Ha ${melhoresTerceiros} vaga(s) para melhores terceiros, definidos pela campanha na fase de grupos.`);
  }

  if (!params.superCampeonato && grupos.length > 1) {
    observacoes.push("Sempre que possivel, confrontos que ja aconteceram na fase de grupos nao se repetem nas quartas e semifinais.");
  }
  if (!gruposConcluidos) {
    observacoes.push("Os nomes das duplas aparecem nos cruzamentos quando a fase de grupos terminar.");
  }

  const classificadosDiretosHtml =
    classificadosDiretos.length > 0
      ? `
        <div class="classificados-diretos">
          <div class="classificados-diretos-titulo">Classificados diretos (bye) para proxima fase</div>
          <div class="classificados-diretos-lista">
            ${classificadosDiretos
              .map(
                (c) => `
                  <div class="classificados-direto-item">
                    <div class="classificados-direto-nome">${escapeHtml(gruposConcluidos ? c.equipe?.equipeNome ?? "-" : "A definir")}</div>
                    <div class="classificados-direto-label">${escapeHtml(c.label)}</div>
                  </div>
                `
              )
              .join("")}
          </div>
        </div>
      `
      : "";

  const roundsHtml =
    rounds.length > 0
      ? `
        <div class="eliminatoria-chave">
          ${rounds
            .map(
              (round) => `
                <div class="eliminatoria-etapa">
                  <div class="eliminatoria-etapa-titulo">${escapeHtml(round.titulo)}</div>
                  <div class="eliminatoria-etapa-jogos">
                    ${round.jogos
                      .map(
                        (jogo) => `
                          <div class="eliminatoria-jogo-card">
                            <div class="eliminatoria-jogo-label">Cruzamento</div>
                            <div class="eliminatoria-jogo-texto">${escapeHtml(jogo)}</div>
                          </div>
                        `
                      )
                      .join("")}
                  </div>
                </div>
              `
            )
            .join("")}
        </div>
      `
      : "";

  const observacoesHtml =
    observacoes.length > 0
      ? `
        <div class="eliminatoria-observacoes">
          ${observacoes.map((item) => `<div class="eliminatoria-observacao">${escapeHtml(item)}</div>`).join("")}
        </div>
      `
      : "";

  return `
    <section class="eliminatorias">
      <div class="eliminatorias-topo">
        <h2>Como sera o mata-mata</h2>
      </div>
      <p class="eliminatorias-intro">
        Abaixo esta a regra de cruzamentos das eliminatorias desta categoria, da entrada no mata-mata ate a final.
      </p>
      ${classificadosDiretosHtml}
      ${roundsHtml}
      ${observacoesHtml}
    </section>
  `;
}

export function abrirTabelaJogosPdfPorChaves(params: AbrirTabelaJogosPdfPorChavesParams) {
  const partidasPorChave = new Map<string, PartidaTabelaPdf[]>();

  for (const partida of params.partidas) {
    const chaveNome = (partida.grupoNome || "Sem chave").trim() || "Sem chave";
    const atuais = partidasPorChave.get(chaveNome) ?? [];
    atuais.push(partida);
    partidasPorChave.set(chaveNome, atuais);
  }

  const chaves = Array.from(partidasPorChave.entries())
    .sort((a, b) => a[0].localeCompare(b[0], "pt-BR", { numeric: true, sensitivity: "base" }))
    .map(([chaveNome, partidas]) => ({
      chaveNome,
      partidas: partidas.sort((a, b) => {
        const rodadaA = a.rodadaNumero ?? Number.MAX_SAFE_INTEGER;
        const rodadaB = b.rodadaNumero ?? Number.MAX_SAFE_INTEGER;
        if (rodadaA !== rodadaB) return rodadaA - rodadaB;

        const dataA = a.dataHorario ? new Date(a.dataHorario).getTime() : Number.MAX_SAFE_INTEGER;
        const dataB = b.dataHorario ? new Date(b.dataHorario).getTime() : Number.MAX_SAFE_INTEGER;
        if (dataA !== dataB) return dataA - dataB;

        const nomeRodadaA = (a.rodadaNome || "").trim();
        const nomeRodadaB = (b.rodadaNome || "").trim();
        const cmpRodada = nomeRodadaA.localeCompare(nomeRodadaB, "pt-BR", { numeric: true, sensitivity: "base" });
        if (cmpRodada !== 0) return cmpRodada;

        return a.id.localeCompare(b.id);
      }),
    }));

  const bannerHtml = params.torneioBannerUrl
    ? `<div class="banner"><img src="/api/image-proxy?url=${encodeURIComponent(params.torneioBannerUrl)}" alt="Banner do torneio" /></div>`
    : "";
  const eliminatoriasHtml = montarSecaoEliminatorias(params);

  const chavesHtml = chaves
    .map((chave) => {
      const rowsHtml = chave.partidas
        .map((partida, index) => {
          const confronto = `${escapeHtml((partida.equipeANome || partida.equipeAId.slice(0, 8)).toString())} x ${escapeHtml(
            (partida.equipeBNome || partida.equipeBId.slice(0, 8)).toString()
          )}`;
          const rodada = escapeHtml((partida.rodadaNome || (partida.rodadaNumero ? `Rodada ${partida.rodadaNumero}` : "-")).toString());
          const dataHora = escapeHtml(formatDataHora(partida.dataHorario));
          const quadra = escapeHtml([partida.arenaNome || "", rotuloQuadra(partida.quadra) ?? ""].filter(Boolean).join(" - ") || "-");
          const status = escapeHtml((partida.status || "-").toString());
          const placar = escapeHtml(formatPlacar(partida.detalhesPlacar));

          return `
            <tr class="${index % 2 === 0 ? "linha-par" : "linha-impar"}">
              <td>${rodada}</td>
              <td class="confronto">${confronto}</td>
              <td>${dataHora}</td>
              <td>${quadra}</td>
              <td>${status}</td>
              <td>${placar}</td>
            </tr>
          `;
        })
        .join("");

      return `
        <section class="chave-bloco">
          <div class="chave-topo">
            <h2>${escapeHtml(chave.chaveNome)}</h2>
            <span>${chave.partidas.length} jogo(s)</span>
          </div>
          <div class="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Rodada</th>
                  <th>Confronto</th>
                  <th>Data/Hora</th>
                  <th>Quadra</th>
                  <th>Status</th>
                  <th>Placar</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
          </div>
        </section>
      `;
    })
    .join("");

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="pt-BR">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Tabela de jogos - ${escapeHtml(params.categoriaNome)} - ${escapeHtml(params.torneioNome)}</title>
        <style>
          :root {
            color-scheme: light;
          }
          * {
            box-sizing: border-box;
          }
          body {
            margin: 0;
            background: #f8fafc;
            color: #0f172a;
            font-family: Arial, Helvetica, sans-serif;
          }
          .page {
            max-width: 1280px;
            margin: 0 auto;
            padding: 24px;
          }
          .actions {
            display: flex;
            justify-content: flex-end;
            gap: 12px;
            margin-bottom: 20px;
          }
          .button {
            border: 0;
            border-radius: 10px;
            padding: 12px 18px;
            font-size: 14px;
            font-weight: 700;
            cursor: pointer;
          }
          .button-primary {
            background: #0f172a;
            color: #ffffff;
          }
          .button-secondary {
            background: #ffffff;
            color: #334155;
            border: 1px solid #cbd5e1;
          }
          .sheet {
            background: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 20px;
            box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);
            overflow: hidden;
          }
          .content {
            padding: 28px;
          }
          .banner {
            margin-bottom: 24px;
          }
          .banner img {
            width: 100%;
            height: auto;
            display: block;
            border-radius: 16px;
          }
          .eyebrow {
            color: #64748b;
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.18em;
            text-transform: uppercase;
          }
          .title {
            margin: 8px 0 0;
            font-size: 30px;
            line-height: 1.15;
          }
          .meta {
            display: flex;
            flex-wrap: wrap;
            gap: 10px;
            align-items: center;
            margin-top: 12px;
            color: #475569;
            font-size: 13px;
            font-weight: 600;
          }
          .badge {
            background: #0f172a;
            color: #ffffff;
            padding: 6px 10px;
            border-radius: 999px;
            font-size: 12px;
          }
          .chave-bloco {
            margin-top: 28px;
            page-break-inside: avoid;
          }
          .chave-topo {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 12px;
            margin-bottom: 10px;
          }
          .chave-topo h2 {
            margin: 0;
            font-size: 15px;
            text-transform: uppercase;
            letter-spacing: 0.08em;
          }
          .chave-topo span {
            color: #64748b;
            font-size: 12px;
            font-weight: 700;
          }
          .tabela-wrap {
            overflow: hidden;
            border: 1px solid #e2e8f0;
            border-radius: 16px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
          }
          thead {
            background: #f1f5f9;
          }
          th, td {
            padding: 12px 14px;
            text-align: left;
            vertical-align: top;
            border-bottom: 1px solid #e2e8f0;
            font-size: 12px;
          }
          th {
            color: #64748b;
            font-size: 10px;
            letter-spacing: 0.08em;
            text-transform: uppercase;
          }
          tbody tr:last-child td {
            border-bottom: 0;
          }
          .linha-par {
            background: #ffffff;
          }
          .linha-impar {
            background: #f8fafc;
          }
          .confronto {
            font-weight: 700;
            color: #0f172a;
          }
          .eliminatorias {
            margin-top: 32px;
            border-top: 1px solid #e2e8f0;
            padding-top: 24px;
            page-break-inside: avoid;
          }
          .eliminatorias-topo h2 {
            margin: 0;
            font-size: 18px;
          }
          .eliminatorias-intro {
            margin: 10px 0 0;
            color: #475569;
            font-size: 13px;
            line-height: 1.6;
          }
          .eliminatoria-chave {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
            gap: 16px;
            margin-top: 18px;
            align-items: start;
          }
          .eliminatoria-etapa {
            position: relative;
          }
          .eliminatoria-etapa:not(:last-child)::after {
            content: ">";
            position: absolute;
            top: 50%;
            right: -12px;
            transform: translateY(-50%);
            color: #cbd5e1;
            font-size: 24px;
            font-weight: 700;
            line-height: 1;
          }
          .eliminatoria-etapa-titulo {
            margin-bottom: 10px;
            padding: 10px 12px;
            border-radius: 12px;
            background: #eef2ff;
            color: #3730a3;
            font-size: 11px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            text-align: center;
          }
          .eliminatoria-etapa-jogos {
            display: flex;
            flex-direction: column;
            gap: 10px;
          }
          .eliminatoria-jogo-card {
            min-height: 78px;
            padding: 12px;
            border: 1px solid #e2e8f0;
            border-radius: 14px;
            background: #ffffff;
            box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
          }
          .eliminatoria-jogo-label {
            color: #64748b;
            font-size: 10px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.08em;
          }
          .eliminatoria-jogo-texto {
            margin-top: 8px;
            color: #0f172a;
            font-size: 13px;
            line-height: 1.45;
            font-weight: 700;
          }
          .eliminatoria-observacoes {
            margin-top: 14px;
            padding: 14px;
            border-radius: 14px;
            background: #f8fafc;
            border: 1px solid #e2e8f0;
          }
          .eliminatoria-observacao {
            color: #475569;
            font-size: 12px;
            line-height: 1.6;
          }
          .eliminatoria-observacao + .eliminatoria-observacao {
            margin-top: 6px;
          }
          .classificados-diretos {
            margin-top: 18px;
            padding: 14px;
            border-radius: 14px;
            background: linear-gradient(135deg, #ecfdf5 0%, #ffffff 100%);
            border: 1px solid #a7f3d0;
            page-break-inside: avoid;
          }
          .classificados-diretos-titulo {
            font-size: 11px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: #065f46;
            margin-bottom: 10px;
            display: flex;
            align-items: center;
            gap: 8px;
          }
          .classificados-diretos-titulo::before {
            content: "";
            display: inline-block;
            width: 8px;
            height: 8px;
            background: #10b981;
            border-radius: 999px;
            box-shadow: 0 0 0 3px rgba(16,185,129,0.25);
          }
          .classificados-diretos-lista {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
            gap: 10px;
          }
          .classificados-direto-item {
            padding: 10px 12px;
            background: #ffffff;
            border: 1px solid #d1fae5;
            border-radius: 10px;
            box-shadow: 0 1px 3px rgba(16,185,129,0.08);
          }
          .classificados-direto-nome {
            font-size: 13px;
            font-weight: 800;
            color: #064e3b;
            line-height: 1.3;
          }
          .classificados-direto-label {
            margin-top: 4px;
            font-size: 11px;
            color: #047857;
            font-weight: 600;
          }
          .footer {
            margin-top: 28px;
            padding-top: 20px;
            border-top: 1px solid #e2e8f0;
            color: #94a3b8;
            font-size: 12px;
            font-weight: 700;
            text-align: center;
          }
          @media print {
            body {
              background: #ffffff;
            }
            .actions {
              display: none;
            }
            .page {
              max-width: none;
              padding: 0;
            }
            .sheet {
              border: 0;
              border-radius: 0;
              box-shadow: none;
            }
            .content {
              padding: 0;
            }
            .eliminatoria-etapa:not(:last-child)::after {
              right: -10px;
            }
          }
        </style>
      </head>
      <body>
        <div class="page">
          <div class="actions">
            <button class="button button-secondary" onclick="window.close()">Fechar</button>
            <button class="button button-primary" onclick="window.print()">Salvar em PDF / Imprimir</button>
          </div>
          <div class="sheet">
            <div class="content">
              ${bannerHtml}
              <div class="eyebrow">Play Na Quadra</div>
              <h1 class="title">${escapeHtml(params.torneioNome)}</h1>
              <div class="meta">
                <span class="badge">${escapeHtml(params.categoriaNome)}</span>
                <span>Tabela de jogos por chave</span>
                <span>${new Date().toLocaleDateString("pt-BR")}</span>
              </div>
              ${chavesHtml}
              ${eliminatoriasHtml}
              <div class="footer">Gerado por Play Na Quadra</div>
            </div>
          </div>
        </div>
      </body>
    </html>
  `;

  const win = window.open("", "_blank");
  if (!win) {
    throw new Error("Nao foi possivel abrir a visualizacao do PDF");
  }

  win.document.write(htmlContent);
  win.document.close();
}
