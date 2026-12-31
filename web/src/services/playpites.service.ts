import { db } from "@/db";
import {
  categorias,
  equipeIntegrantes,
  grupos,
  partidas,
  placarSubmissoes,
  playpites,
  playpitesFora,
  rodadas,
  torneios,
  usuarios,
} from "@/db/schema";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import {
  avaliarPalpite,
  jogoAberto,
  montarRanking,
  opcoesDePlacar,
  palpiteDoConfronto,
  placarFinal,
  PONTOS_PLAYPITES,
  type JogoPlaypites,
  type OpcoesPlacar,
  type PalpiteGuardado,
} from "@/lib/playpites";
import { obterRegrasPartidaEfetivas } from "@/lib/regras-partida";
import { categoriaConfigService } from "@/services/categoria-config.service";
import { equipesDisplayService } from "@/services/equipes-display.service";
import { NOME_FASE } from "@/services/operacao.service";

export class ErroPlaypites extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const ORDEM_FASE: Record<string, number> = { GRUPOS: 0, OITAVAS: 1, QUARTAS: 2, SEMI: 3, TERCEIRO_LUGAR: 4, FINAL: 5 };
const LINHAS_RANKING = 50;

const camposJogo = {
  id: partidas.id,
  categoriaId: partidas.categoriaId,
  fase: partidas.fase,
  status: partidas.status,
  amistoso: partidas.amistoso,
  equipeAId: partidas.equipeAId,
  equipeBId: partidas.equipeBId,
  vencedorId: partidas.vencedorId,
  placarA: partidas.placarA,
  placarB: partidas.placarB,
  detalhesPlacar: partidas.detalhesPlacar,
  chamadoEm: partidas.chamadoEm,
  iniciadoEm: partidas.iniciadoEm,
};

/**
 * Torneio com o Playpites ligado. Exige a operacao ao vivo: e a chamada do jogo que fecha os palpites.
 * Torneio oculto ou em rascunho nao abre, a nao ser o de demonstracao.
 */
async function torneioComPlaypites(torneioId: string) {
  const [t] = await db
    .select({
      id: torneios.id,
      nome: torneios.nome,
      slug: torneios.slug,
      status: torneios.status,
      oculto: torneios.oculto,
      demo: torneios.demo,
      playpites: torneios.playpites,
      operacaoAoVivo: torneios.operacaoAoVivo,
      superCampeonato: torneios.superCampeonato,
      superCampeonatoFormato: torneios.superCampeonatoFormato,
    })
    .from(torneios)
    .where(eq(torneios.id, torneioId))
    .limit(1);
  const visivel = t && (t.demo || (!t.oculto && t.status !== "RASCUNHO"));
  if (!visivel || !t.playpites || !t.operacaoAoVivo) throw new ErroPlaypites("O Playpites não está ligado neste torneio", 404);
  return t;
}

type Torneio = Awaited<ReturnType<typeof torneioComPlaypites>>;

const torneioEncerrado = (t: Torneio) => t.status === "FINALIZADO" || t.status === "CANCELADO";

async function opcoesDaFase(torneio: Torneio, categoriaId: string, fase: string): Promise<OpcoesPlacar> {
  const config = await categoriaConfigService.obterOuDefault(categoriaId);
  return opcoesDePlacar(
    obterRegrasPartidaEfetivas({
      regrasBase: config.regrasPartida,
      regrasPorFase: config.regrasPartidaPorFase ?? null,
      fase,
      superCampeonato: torneio.superCampeonato,
      superCampeonatoFormato: torneio.superCampeonatoFormato,
    })
  );
}

function contarTorcida(palpites: PalpiteGuardado[]) {
  const torcida = new Map<string, number>();
  for (const p of palpites) torcida.set(p.equipeVencedoraId, (torcida.get(p.equipeVencedoraId) ?? 0) + 1);
  return torcida;
}

/** Torneios visiveis com o Playpites ligado e em andamento ou para comecar (atalho da tela inicial do app). */
export async function torneiosComPlaypites() {
  return db
    .select({ id: torneios.id, nome: torneios.nome, status: torneios.status })
    .from(torneios)
    .where(
      and(
        eq(torneios.playpites, true),
        eq(torneios.operacaoAoVivo, true),
        eq(torneios.oculto, false),
        inArray(torneios.status, ["ABERTO", "EM_ANDAMENTO"])
      )
    )
    .orderBy(desc(torneios.dataInicio));
}

/** Tela do Playpites de um torneio, do ponto de vista do atleta logado. */
export async function painelPlaypites(params: { torneioId: string; usuarioId: string }) {
  const torneio = await torneioComPlaypites(params.torneioId);

  const [jogos, palpites, pendentes] = await Promise.all([
    db
      .select({
        ...camposJogo,
        dataHorario: partidas.dataHorario,
        criadoEm: partidas.criadoEm,
        finalizadoEm: partidas.finalizadoEm,
        categoriaNome: categorias.nome,
        grupoNome: grupos.nome,
        rodadaNumero: rodadas.numero,
      })
      .from(partidas)
      .innerJoin(categorias, eq(categorias.id, partidas.categoriaId))
      .leftJoin(grupos, eq(grupos.id, partidas.grupoId))
      .leftJoin(rodadas, eq(rodadas.id, partidas.rodadaId))
      .where(and(eq(partidas.torneioId, torneio.id), eq(partidas.amistoso, false))),
    db.select().from(playpites).where(eq(playpites.torneioId, torneio.id)),
    db
      .select({ partidaId: placarSubmissoes.partidaId })
      .from(placarSubmissoes)
      .innerJoin(partidas, eq(partidas.id, placarSubmissoes.partidaId))
      .where(and(eq(partidas.torneioId, torneio.id), eq(placarSubmissoes.status, "PENDENTE"))),
  ]);

  const equipeIds = Array.from(new Set(jogos.flatMap((j) => [j.equipeAId, j.equipeBId])));
  const [atletas, integrantes, fora] = await Promise.all([
    equipeIds.length
      ? equipesDisplayService.mapAtletasEquipes(equipeIds, { categoriaId: Array.from(new Set(jogos.map((j) => j.categoriaId))) })
      : null,
    equipeIds.length
      ? db
          .select({ equipeId: equipeIntegrantes.equipeId, usuarioId: equipeIntegrantes.usuarioId })
          .from(equipeIntegrantes)
          .where(inArray(equipeIntegrantes.equipeId, equipeIds))
      : [],
    db.select({ usuarioId: playpitesFora.usuarioId }).from(playpitesFora),
  ]);
  const quemPediuParaSair = new Set(fora.map((f) => f.usuarioId));
  const doAtleta = new Set(integrantes.filter((i) => i.usuarioId === params.usuarioId).map((i) => i.equipeId));
  const equipesFora = new Set(integrantes.filter((i) => quemPediuParaSair.has(i.usuarioId)).map((i) => i.equipeId));
  const comPlacarInformado = new Set(pendentes.map((p) => p.partidaId));

  const dupla = (equipeId: string) => ({
    equipeId,
    atletas: (atletas?.get(equipeId) ?? []).map((a) => ({ id: a.id, nome: a.nome, fotoUrl: a.fotoUrl })),
  });

  const jogoPorId = new Map(jogos.map((j) => [j.id, j]));
  const porJogo = new Map<string, typeof palpites>();
  for (const p of palpites) {
    const jogo = jogoPorId.get(p.partidaId);
    if (!jogo || !palpiteDoConfronto(p, jogo)) continue;
    porJogo.set(p.partidaId, [...(porJogo.get(p.partidaId) ?? []), p]);
  }
  const torcidas = new Map(Array.from(porJogo, ([id, lista]) => [id, contarTorcida(lista)]));
  const semTorcida = new Map<string, number>();

  const resumoTorcida = (j: (typeof jogos)[number]) => {
    const t = torcidas.get(j.id) ?? semTorcida;
    const a = t.get(j.equipeAId) ?? 0;
    const b = t.get(j.equipeBId) ?? 0;
    return { total: a + b, percentualA: a + b ? Math.round((a / (a + b)) * 100) : 0 };
  };
  const resumoJogo = (j: (typeof jogos)[number]) => ({
    id: j.id,
    categoriaNome: j.categoriaNome,
    etapa: j.grupoNome || NOME_FASE[j.fase] || j.fase,
    equipeA: dupla(j.equipeAId),
    equipeB: dupla(j.equipeBId),
  });
  const resumoPalpite = (p: (typeof palpites)[number]) => ({
    equipeId: p.equipeVencedoraId,
    placar: p.placarVencedora != null && p.placarPerdedora != null ? { vencedora: p.placarVencedora, perdedora: p.placarPerdedora } : null,
  });
  const meuPalpite = (partidaId: string) => porJogo.get(partidaId)?.find((p) => p.usuarioId === params.usuarioId) ?? null;

  // jogos que ainda recebem palpite; os do proprio atleta ficam de fora
  const recebePalpite = (j: (typeof jogos)[number]) =>
    !torneioEncerrado(torneio) &&
    jogoAberto(j as JogoPlaypites) &&
    !comPlacarInformado.has(j.id) &&
    ![j.equipeAId, j.equipeBId].some((e) => doAtleta.has(e) || equipesFora.has(e));

  const listaAbertos = jogos.filter(recebePalpite).sort(
    (a, b) =>
      (a.dataHorario ? new Date(a.dataHorario).getTime() : Infinity) - (b.dataHorario ? new Date(b.dataHorario).getTime() : Infinity) ||
      (ORDEM_FASE[a.fase] ?? 9) - (ORDEM_FASE[b.fase] ?? 9) ||
      (a.rodadaNumero ?? 0) - (b.rodadaNumero ?? 0) ||
      (a.grupoNome ?? "").localeCompare(b.grupoNome ?? "") ||
      new Date(a.criadoEm).getTime() - new Date(b.criadoEm).getTime()
  );
  const opcoes = new Map<string, OpcoesPlacar>();
  for (const j of listaAbertos) {
    const chave = `${j.categoriaId}|${j.fase}`;
    if (!opcoes.has(chave)) opcoes.set(chave, await opcoesDaFase(torneio, j.categoriaId, j.fase));
  }
  const abertos = listaAbertos.map((j) => {
    const meu = meuPalpite(j.id);
    return {
      ...resumoJogo(j),
      placares: opcoes.get(`${j.categoriaId}|${j.fase}`)!,
      meuPalpite: meu ? resumoPalpite(meu) : null,
      // a torcida so aparece para quem ja palpitou, para nao influenciar
      torcida: meu ? resumoTorcida(j) : null,
    };
  });

  const avaliacoes = palpites.flatMap((p) => {
    const jogo = jogoPorId.get(p.partidaId);
    return jogo ? [{ palpite: p, jogo, usuarioId: p.usuarioId, avaliacao: avaliarPalpite(p, jogo as JogoPlaypites, torcidas.get(jogo.id) ?? semTorcida) }] : [];
  });

  const momento = (j: (typeof jogos)[number]) => new Date(j.finalizadoEm ?? j.iniciadoEm ?? j.chamadoEm ?? 0).getTime();
  const abertosIds = new Set(listaAbertos.map((j) => j.id));
  const meus = avaliacoes
    .filter((a) => a.usuarioId === params.usuarioId && !abertosIds.has(a.jogo.id))
    .sort((a, b) => Number(b.avaliacao.situacao === "AGUARDANDO") - Number(a.avaliacao.situacao === "AGUARDANDO") || momento(b.jogo) - momento(a.jogo))
    .map(({ palpite, jogo, avaliacao }) => ({
      ...resumoJogo(jogo),
      // confronto trocado: o palpite era de outra dupla, entao nao ha o que marcar
      meuPalpite: palpiteDoConfronto(palpite, jogo) ? resumoPalpite(palpite) : null,
      ...avaliacao,
      torcida: avaliacao.situacao === "ANULADO" ? null : resumoTorcida(jogo),
      resultado:
        jogo.status === "FINALIZADA" && jogo.vencedorId ? { vencedorId: jogo.vencedorId, placar: placarFinal(jogo as JogoPlaypites)! } : null,
    }));

  const linhas = montarRanking(avaliacoes);
  const minhaLinha = linhas.find((l) => l.usuarioId === params.usuarioId) ?? null;
  const visiveis = linhas.slice(0, LINHAS_RANKING);
  const nomes = visiveis.length
    ? await db
        .select({ id: usuarios.id, nome: usuarios.nome, fotoUrl: usuarios.fotoUrl })
        .from(usuarios)
        .where(inArray(usuarios.id, visiveis.map((l) => l.usuarioId)))
    : [];
  const pessoa = new Map(nomes.map((n) => [n.id, n]));

  return {
    torneio: { id: torneio.id, nome: torneio.nome, encerrado: torneioEncerrado(torneio) },
    pontos: PONTOS_PLAYPITES,
    abertos,
    meus,
    ranking: {
      participantes: new Set(palpites.map((p) => p.usuarioId)).size,
      eu: minhaLinha,
      linhas: visiveis.map((l) => ({ ...l, nome: pessoa.get(l.usuarioId)?.nome ?? "Atleta", fotoUrl: pessoa.get(l.usuarioId)?.fotoUrl ?? null })),
    },
    /** o atleta pediu para os jogos dele nao receberem palpites */
    estouFora: quemPediuParaSair.has(params.usuarioId),
  };
}

/** Grava ou troca o palpite. A linha do jogo fica travada: se a chamada sair no mesmo instante, um espera o outro. */
export async function salvarPalpite(params: {
  torneioId: string;
  partidaId: string;
  usuarioId: string;
  equipeId: string;
  placar: { vencedora: number; perdedora: number } | null;
}) {
  const torneio = await torneioComPlaypites(params.torneioId);
  if (torneioEncerrado(torneio)) throw new ErroPlaypites("Este torneio já terminou");

  // regra do placar lida antes da transacao, para nao segurar o jogo travado esperando outra conexao
  const [regra] = await db
    .select({ categoriaId: partidas.categoriaId, fase: partidas.fase })
    .from(partidas)
    .where(and(eq(partidas.id, params.partidaId), eq(partidas.torneioId, torneio.id)))
    .limit(1);
  if (!regra) throw new ErroPlaypites("Jogo não encontrado", 404);
  if (params.placar) {
    const { opcoes } = await opcoesDaFase(torneio, regra.categoriaId, regra.fase);
    const { vencedora, perdedora } = params.placar;
    if (!opcoes.some((o) => o.vencedora === vencedora && o.perdedora === perdedora)) throw new ErroPlaypites("Este placar não existe na regra do jogo");
  }

  await db.transaction(async (tx) => {
    const [jogo] = await tx
      .select(camposJogo)
      .from(partidas)
      .where(and(eq(partidas.id, params.partidaId), eq(partidas.torneioId, torneio.id), ne(partidas.status, "CANCELADA")))
      .limit(1)
      .for("update");
    if (!jogo || jogo.amistoso) throw new ErroPlaypites("Jogo não encontrado", 404);

    const [informado] = await tx
      .select({ id: placarSubmissoes.id })
      .from(placarSubmissoes)
      .where(and(eq(placarSubmissoes.partidaId, jogo.id), eq(placarSubmissoes.status, "PENDENTE")))
      .limit(1);
    if (!jogoAberto(jogo as JogoPlaypites) || informado) throw new ErroPlaypites("Os palpites deste jogo já fecharam", 409);
    if (params.equipeId !== jogo.equipeAId && params.equipeId !== jogo.equipeBId) throw new ErroPlaypites("Escolha uma das duas duplas");

    const integrantes = await tx
      .select({ usuarioId: equipeIntegrantes.usuarioId, fora: playpitesFora.usuarioId })
      .from(equipeIntegrantes)
      .leftJoin(playpitesFora, eq(playpitesFora.usuarioId, equipeIntegrantes.usuarioId))
      .where(inArray(equipeIntegrantes.equipeId, [jogo.equipeAId, jogo.equipeBId]));
    if (integrantes.some((i) => i.usuarioId === params.usuarioId)) throw new ErroPlaypites("Não dá para palpitar no seu próprio jogo", 403);
    if (integrantes.some((i) => i.fora)) throw new ErroPlaypites("Este jogo não recebe palpites", 403);

    const valores = {
      equipeVencedoraId: params.equipeId,
      equipePerdedoraId: params.equipeId === jogo.equipeAId ? jogo.equipeBId : jogo.equipeAId,
      placarVencedora: params.placar?.vencedora ?? null,
      placarPerdedora: params.placar?.perdedora ?? null,
      atualizadoEm: new Date(),
    };
    await tx
      .insert(playpites)
      .values({ torneioId: torneio.id, partidaId: jogo.id, usuarioId: params.usuarioId, ...valores })
      .onConflictDoUpdate({ target: [playpites.partidaId, playpites.usuarioId], set: valores });
  });
}

/** O atleta tira (ou devolve) os jogos dele do Playpites, em todos os torneios. Palpites ja feitos continuam valendo. */
export async function salvarForaDoPlaypites(params: { usuarioId: string; fora: boolean }) {
  if (params.fora) await db.insert(playpitesFora).values({ usuarioId: params.usuarioId }).onConflictDoNothing();
  else await db.delete(playpitesFora).where(eq(playpitesFora.usuarioId, params.usuarioId));
}
