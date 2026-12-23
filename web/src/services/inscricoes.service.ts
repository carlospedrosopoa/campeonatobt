import { db } from "@/db";
import { categorias, equipeIntegrantes, equipes, grupoEquipes, grupos, inscricaoPagamentos, inscricoes, partidas, placarSubmissoes, torneioAtletaPrefs, torneios, usuarios } from "@/db/schema";
import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { categoriaConfigService, tipoParticipacaoEhDupla, tipoParticipacaoEhIndividual } from "@/services/categoria-config.service";
import { getPlayAdminToken } from "@/services/playnaquadra-admin-token";
import { ehEmailAvulso } from "@/lib/atleta-avulso";
import { camposDaVaga, regraDaCategoria, situacaoDaNovaInscricao, travarVagas } from "@/services/vagas.service";
import { playAtualizarGeneroAtleta, playBuscarAtletas, playGetAtletaById } from "@/services/playnaquadra-client";

function cleanBaseUrl(raw: string) {
  let base = (raw || "").trim();
  if (base.endsWith("/")) base = base.slice(0, -1);
  if (base.endsWith("/api")) base = base.slice(0, -4);
  return base;
}

async function carlaoBtOnlineBuscarGeneroAtleta(params: { email?: string | null; telefone?: string | null; nome?: string | null }): Promise<GeneroAtleta | null> {
  const base = cleanBaseUrl(process.env.CARLAOBTONLINE_API_URL || process.env.NEXT_PUBLIC_CARLAOBTONLINE_API_URL || "");
  const secret = (process.env.CAMPEONATOBT_INTEGRATION_TOKEN || process.env.INTEGRATION_CARLAOBTONLINE_TOKEN || "").trim();
  const email = normalizeEmail(params.email);
  const phone = normalizePhone(params.telefone);
  const nome = normalizeSearchName(params.nome);
  if (!base || !secret) return null;
  if (!email && !phone && !nome) return null;
  try {
    // Tenta por email primeiro (mais acurácia)
    if (email) {
      const url = `${base}/api/atleta/para-selecao?busca=${encodeURIComponent(email)}`;
      const res = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${secret}`,
          "x-integration-token": secret,
        },
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json().catch(() => null) as any;
        const list = Array.isArray(data) ? data : Array.isArray(data?.atletas) ? data.atletas : [];
        const match = list.find((item: any) => {
          const itemEmail = normalizeEmail(item.email);
          return itemEmail && itemEmail === email;
        }) as any;
        const genero = normalizeGeneroAtleta(match?.genero);
        if (genero) return genero;
      }
    }
    // Fallback por telefone
    if (phone) {
      const url = `${base}/api/atleta/para-selecao?busca=${encodeURIComponent(phone.slice(-8))}`;
      const res = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${secret}`,
          "x-integration-token": secret,
        },
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json().catch(() => null) as any;
        const list = Array.isArray(data) ? data : Array.isArray(data?.atletas) ? data.atletas : [];
        const match = list.find((item: any) => {
          const itemPhone = normalizePhone(item.telefone || item.whatsapp || item.fone);
          return (itemPhone && phone && itemPhone === phone) || (itemPhone && phone && itemPhone.endsWith(phone.slice(-8)));
        }) as any;
        const genero = normalizeGeneroAtleta(match?.genero);
        if (genero) return genero;
      }
    }
    // Fallback por nome
    if (nome) {
      const url = `${base}/api/atleta/para-selecao?busca=${encodeURIComponent(nome)}`;
      const res = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${secret}`,
          "x-integration-token": secret,
        },
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json().catch(() => null) as any;
        const list = Array.isArray(data) ? data : Array.isArray(data?.atletas) ? data.atletas : [];
        const ranked = list
          .map((item: any) => ({
            item,
            nomeN: normalizeSearchName(item.nome),
            score:
              normalizeSearchName(item.nome) === nome
                ? 100
                : nome && normalizeSearchName(item.nome) && (normalizeSearchName(item.nome).includes(nome) || nome.includes(normalizeSearchName(item.nome)))
                  ? 40
                  : 0,
          }))
          .filter((x: { score: number }) => x.score >= 40)
          .sort((a: { score: number }, b: { score: number }) => b.score - a.score);
        const genero = normalizeGeneroAtleta(ranked[0]?.item?.genero);
        if (genero) return genero;
      }
    }
  } catch (err) {
    console.warn("[carlaoBtOnlineBuscarGeneroAtleta] Erro ao buscar gênero no carlaobtonline (fallback):", err);
  }
  return null;
}

type AtletaInscricaoDTO = {
  nome: string;
  email: string;
  telefone?: string;
  playnaquadraAtletaId?: string | null;
  fotoUrl?: string | null;
  camisetaOpcao?: string | null;
  genero?: string | null;
};

export type CriarInscricaoDTO = {
  torneioId: string;
  categoriaId: string;
  equipeNome?: string;
  capitaoPosicao?: "A" | "B";
  atletaA: AtletaInscricaoDTO;
  atletaB?: AtletaInscricaoDTO | null;
  status?: "PENDENTE" | "APROVADA" | "RECUSADA" | "FILA_ESPERA";
  /** inscricao feita pelo atleta: no torneio com prazo para pagar, reserva a vaga ou entra na lista de espera (ignora `status`) */
  peloAtleta?: boolean;
};

export type AtualizarInscricaoDTO = {
  torneioId: string;
  categoriaId: string;
  equipeNome?: string | null;
  capitaoPosicao?: "A" | "B";
  atletaA: AtletaInscricaoDTO;
  atletaB?: AtletaInscricaoDTO | null;
  status?: "PENDENTE" | "APROVADA" | "RECUSADA" | "FILA_ESPERA";
};

function normalizeEmail(value?: string | null) {
  return String(value || "").trim().toLowerCase();
}

function normalizePhone(value?: string | null) {
  return String(value || "").replace(/\D/g, "");
}

function normalizeSearchName(value?: string | null) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function normalizeOption(value?: string | null) {
  return String(value || "").trim().replace(/\s+/g, " ");
}

type GeneroCategoria = "MASCULINO" | "FEMININO" | "MISTO" | "LIVRE";
export type GeneroAtleta = "MASCULINO" | "FEMININO";
export type AtletaGeneroInput = {
  nome?: string | null;
  email?: string | null;
  telefone?: string | null;
  playnaquadraAtletaId?: string | null;
  genero?: string | null;
};

function normalizeGeneroAtleta(value: unknown): GeneroAtleta | null {
  const normalized = String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

  if (!normalized) return null;
  if (["m", "masculino", "male", "homem"].includes(normalized)) return "MASCULINO";
  if (["f", "feminino", "female", "mulher"].includes(normalized)) return "FEMININO";
  return null;
}

function extractPlayAtletaGenero(payload: any) {
  const source = payload && typeof payload === "object" ? payload : {};
  const nested = [source.atleta, source.usuario, source.user, source.profile, source.data, source.dados, source.result, source.body, source.content].filter((item) => item && typeof item === "object");
  const nested2D = nested.flatMap((item: any) => [item?.atleta, item?.usuario, item?.user, item?.profile, item?.data, item?.dados].filter(Boolean));
  const all = [source, ...nested, ...nested2D];
  const pick = (keys: string[]) => all.flatMap((item: any) => keys.map((k) => item?.[k])).find((v) => v !== undefined && v !== null && String(v).trim() !== "") ?? null;

  const nome = String(
    pick(["nome", "name", "fullName", "nomeCompleto"]) || ""
  ).trim();
  const email = normalizeEmail(
    pick(["email", "emailAddress", "e-mail"]) || ""
  );
  const telefone = String(
    pick(["telefone", "whatsapp", "telefoneCelular", "celular", "phone", "phoneNumber"]) || ""
  ).trim() || null;
  const playnaquadraAtletaId =
    String(
      pick(["id", "_id", "atletaId", "usuarioId"]) || ""
    ).trim() || null;
  const genero = normalizeGeneroAtleta(
    pick(["genero", "sexo", "gender", "sex", "tipoGenero", "generoAtleta"])
  );

  return {
    nome: nome || null,
    email: email || null,
    telefone,
    playnaquadraAtletaId,
    genero,
  };
}

export async function resolverGeneroAtleta(params: AtletaGeneroInput) {
  const email = normalizeEmail(params.email);
  const phone = normalizePhone(params.telefone);
  const nome = normalizeSearchName(params.nome);
  const playId = String(params.playnaquadraAtletaId || "").trim();
  const debugAtleta = ` [email=${email || "vazio"} id=${playId || "vazio"}]`;
  const generoInformadoParam = normalizeGeneroAtleta(params.genero);
  // atleta avulso nao tem cadastro em lugar nenhum: vale o genero informado na inscricao (buscar pelo nome acharia homonimos)
  if (ehEmailAvulso(email)) return { nome: params.nome || "atleta", genero: generoInformadoParam, avulso: true };
  const temDadosParaPesquisarCarlao = !!email || !!phone || !!nome || !!playId;

  // =========================================================================
  // PRIORIDADE 1 ABSOLUTA: carlaoBtOnline (fonte da verdade do gênero).
  // Se tivermos email/nome/telefone/playId para pesquisar, CONSULTAMOS PRIMEIRO
  // e o resultado dele sobrescreve TUDO (inclusive params.genero que pode vir
  // errado do Play, ex: Edi Mattos = FEMININO no Play mas MASCULINO no carlaoBT).
  // =========================================================================
  let generoCarlaoBtOnline: GeneroAtleta | null = null;
  if (temDadosParaPesquisarCarlao) {
    try {
      generoCarlaoBtOnline = await carlaoBtOnlineBuscarGeneroAtleta({ email, telefone: phone, nome });
    } catch (err) {
      console.warn("[resolverGeneroAtleta] carlaoBtOnline falhou (continuando com fallbacks):", err);
    }
  }

  if (generoCarlaoBtOnline) {
    // Encontrou no carlaoBtOnline: esta é a VERDADE. Retorna imediatamente,
    // sincronizando best-effort no Play para corrigir o gênero errado de lá.
    let resolvedPlayId = playId;
    let resolvedNome = params.nome || email || "atleta";
    try {
      const token = await getPlayAdminToken();
      if (!resolvedPlayId && (email || phone || nome)) {
        const found = await localizarPlayIdOuGenero({ token, email, phone, nome });
        resolvedPlayId = found.playnaquadraAtletaId || resolvedPlayId;
        resolvedNome = found.nome || resolvedNome;
      }
      if (resolvedPlayId) {
        const byId = await playGetAtletaById({ token, atletaId: resolvedPlayId }).catch(() => null as any);
        if (byId?.res?.ok) {
          const perfilGenero = extractPlayAtletaGenero(byId.data).genero;
          if (!perfilGenero || perfilGenero !== generoCarlaoBtOnline) {
            await playAtualizarGeneroAtleta({
              token,
              atletaId: resolvedPlayId,
              genero: generoCarlaoBtOnline,
            }).catch(() => null);
          }
        }
      }
    } catch (syncErr) {
      console.warn("[resolverGeneroAtleta] Sync Play (carlaoBT → Play) falhou, mas gênero já está confirmado:", syncErr);
    }

    return {
      nome: resolvedNome || params.nome || email || "atleta",
      genero: generoCarlaoBtOnline,
    };
  }

  // =========================================================================
  // PRIORIDADE 2: BLINDAGEM params.genero — se veio válido E carlaoBtOnline
  // não teve retorno (ou não tinha dados para pesquisar), confiamos na fonte.
  // =========================================================================
  if (generoInformadoParam) {
    let resolvedPlayId = playId;
    let resolvedNome = params.nome || email || "atleta";

    if (!resolvedPlayId && (email || phone || nome)) {
      try {
        const token = await getPlayAdminToken();
        const found = await localizarPlayIdOuGenero({ token, email, phone, nome });
        resolvedPlayId = found.playnaquadraAtletaId || resolvedPlayId;
        resolvedNome = found.nome || resolvedNome;
      } catch (e) {
        // não importa, continuamos com o generoInformadoParam
      }
    }

    if (resolvedPlayId) {
      try {
        const token = await getPlayAdminToken();
        const byId = await playGetAtletaById({ token, atletaId: resolvedPlayId }).catch(() => null as any);
        if (byId?.res?.ok) {
          const perfilGenero = extractPlayAtletaGenero(byId.data).genero;
          if (!perfilGenero || perfilGenero !== generoInformadoParam) {
            await playAtualizarGeneroAtleta({
              token,
              atletaId: resolvedPlayId,
              genero: generoInformadoParam,
            }).catch(() => null);
          }
        }
      } catch (syncErr) {
        console.warn("[resolverGeneroAtleta] Sync Play falhou, mas a inscrição prossegue com generoInformado (blindado):", syncErr);
      }
    }

    return {
      nome: resolvedNome || params.nome || email || "atleta",
      genero: generoInformadoParam,
    };
  }

  // =========================================================================
  // PRIORIDADE 3: Fallback Play admin token (localizar via busca + byId)
  // carlaoBtOnline não teve resultado, params.genero não veio válido.
  // =========================================================================
  const token = await getPlayAdminToken();

  async function buscarPerfilPlayLocal() {
    let searchFallbackGenero: GeneroAtleta | null = null;
    let searchFallbackAtletaId: string | null = null;

    if (playId) {
      const byId = await playGetAtletaById({ token, atletaId: playId });
      if (!byId.res.ok) {
        if (!email) {
          throw new Error(`Falha ao validar o perfil de ${params.nome || email || "atleta"} no Play na Quadra${debugAtleta}`);
        }
      } else {
        const extracted = extractPlayAtletaGenero(byId.data);
        if (extracted.genero) {
          return extracted;
        }
        searchFallbackAtletaId = extracted.playnaquadraAtletaId || playId;
        searchFallbackGenero = extracted.genero;
      }
    }

    if (!email) {
      if (!phone && !nome) {
        if (searchFallbackGenero && searchFallbackAtletaId) {
          return { playnaquadraAtletaId: searchFallbackAtletaId, nome: null, email: null, telefone: null, genero: searchFallbackGenero };
        }
        throw new Error(`Não foi possível validar o gênero de ${params.nome || "um atleta"}: email não informado`);
      }
    }

    const queries = Array.from(
      new Set(
        [
          email,
          phone,
          phone.length >= 8 ? phone.slice(-8) : "",
          nome,
        ].filter((value) => String(value || "").trim().length >= 2)
      )
    );

    const candidatos: Array<ReturnType<typeof extractPlayAtletaGenero>> = [];
    for (const query of queries) {
      const result = await playBuscarAtletas({ token, q: query, limite: 10 });
      if (!result.res.ok) continue;

      const rawCandidates: any[] = Array.isArray(result.data?.atletas) ? result.data.atletas : Array.isArray(result.data) ? result.data : [];
      candidatos.push(...rawCandidates.map((item) => extractPlayAtletaGenero(item)));
    }

    const unique = new Map<string, ReturnType<typeof extractPlayAtletaGenero>>();
    for (const item of candidatos) {
      const key = String(item.playnaquadraAtletaId || item.email || item.nome || "").trim();
      if (!key || unique.has(key)) continue;
      unique.set(key, item);
    }

    const ranked = Array.from(unique.values())
      .map((item) => {
        let score = 0;
        const candidateEmail = normalizeEmail(item.email);
        const candidatePhone = normalizePhone(item.telefone);
        const candidateName = normalizeSearchName(item.nome);
        if (email && candidateEmail === email) score += 120;
        if (phone && candidatePhone === phone) score += 120;
        if (phone && candidatePhone && candidatePhone.endsWith(phone.slice(-8))) score += 40;
        if (nome && candidateName === nome) score += 80;
        if (nome && candidateName && (candidateName.includes(nome) || nome.includes(candidateName))) score += 30;
        if (item.playnaquadraAtletaId) score += 10;
        return { item, score };
      })
      .sort((a, b) => b.score - a.score);

    const searchMatch = ranked[0]?.item ?? null;
    const searchScore = ranked[0]?.score ?? 0;

    if (searchFallbackAtletaId && searchMatch?.playnaquadraAtletaId === searchFallbackAtletaId && searchMatch.genero) {
      return searchMatch;
    }
    if (searchFallbackAtletaId && !searchFallbackGenero && searchMatch?.genero && searchScore >= 80) {
      return searchMatch;
    }
    const exactMatch = searchMatch;
    const exactScore = searchScore;
    if (!exactMatch?.playnaquadraAtletaId || exactScore <= 0) {
      if (searchFallbackAtletaId) {
        return { playnaquadraAtletaId: searchFallbackAtletaId, nome: null, email: null, telefone: null, genero: searchFallbackGenero };
      }
      throw new Error(`Não foi possível localizar o perfil de ${params.nome || email} no Play na Quadra para validar o gênero${debugAtleta}`);
    }

    const byId = await playGetAtletaById({ token, atletaId: exactMatch.playnaquadraAtletaId });
    if (!byId.res.ok) {
      if (exactMatch.genero || exactMatch.nome || exactMatch.email) {
        return exactMatch;
      }
      throw new Error(`Falha ao validar o perfil de ${params.nome || email} no Play na Quadra${debugAtleta}`);
    }
    const byIdExtracted = extractPlayAtletaGenero(byId.data);
    if (byIdExtracted.genero) return byIdExtracted;
    if (exactMatch.genero) return { ...byIdExtracted, genero: exactMatch.genero };
    return byIdExtracted;
  }

  const perfil = await buscarPerfilPlayLocal();
  let generoFinal = generoCarlaoBtOnline || perfil.genero || null;
  const generoParaSincronizar = generoFinal;

  if (generoParaSincronizar) {
    const idAtualizar = perfil.playnaquadraAtletaId || playId;
    if (idAtualizar) {
      try {
        if ((!perfil.genero || perfil.genero !== generoParaSincronizar) && generoCarlaoBtOnline) {
          await playAtualizarGeneroAtleta({
            token,
            atletaId: idAtualizar,
            genero: generoParaSincronizar,
          });
        }
      } catch (syncErr) {
        console.warn("[resolverGeneroAtleta] Sync Play falhou (fallback):", syncErr);
      }
    }

    return {
      nome: perfil.nome || params.nome || email || "atleta",
      genero: generoParaSincronizar,
    };
  }

  return {
    nome: perfil.nome || params.nome || email || "atleta",
    genero: generoFinal,
  };
}

async function localizarPlayIdOuGenero(params: { token: string; email: string; phone: string; nome: string }) {
  const { token, email, phone, nome } = params;
  const playIdRef: { value: string | null } = { value: null };
  const nomeRef: { value: string | null } = { value: null };
  const generoRef: { value: GeneroAtleta | null } = { value: null };

  const queries = Array.from(
    new Set(
      [email, phone, phone.length >= 8 ? phone.slice(-8) : "", nome].filter((v) => String(v || "").trim().length >= 2)
    )
  );

  for (const query of queries) {
    try {
      const result = await playBuscarAtletas({ token, q: query, limite: 10 });
      if (!result.res.ok) continue;
      const rawCandidates: any[] = Array.isArray(result.data?.atletas) ? result.data.atletas : Array.isArray(result.data) ? result.data : [];
      const candidatos = rawCandidates.map((item) => extractPlayAtletaGenero(item));
      const ranked = candidatos
        .map((item) => {
          let score = 0;
          const cEmail = normalizeEmail(item.email);
          const cPhone = normalizePhone(item.telefone);
          const cNome = normalizeSearchName(item.nome);
          if (email && cEmail === email) score += 120;
          if (phone && cPhone === phone) score += 120;
          if (phone && cPhone && cPhone.endsWith(phone.slice(-8))) score += 40;
          if (nome && cNome === nome) score += 80;
          if (nome && cNome && (cNome.includes(nome) || nome.includes(cNome))) score += 30;
          if (item.playnaquadraAtletaId) score += 10;
          return { item, score };
        })
        .sort((a, b) => b.score - a.score);
      const top = ranked[0];
      if (top && top.score >= 80) {
        playIdRef.value = top.item.playnaquadraAtletaId;
        nomeRef.value = top.item.nome;
        generoRef.value = top.item.genero;
        break;
      }
    } catch (e) {
      // ignora
    }
  }

  return {
    playnaquadraAtletaId: playIdRef.value,
    nome: nomeRef.value,
    genero: generoRef.value,
  };
}

export async function validarGeneroInscricao(params: {
  categoriaGenero: string | null | undefined;
  atletaA: AtletaGeneroInput;
  atletaB?: AtletaGeneroInput | null;
  /** inscricao individual de duplas sorteadas: a dupla so e formada depois, no sorteio */
  individualSorteada?: boolean;
}) {
  const categoriaGenero = String(params.categoriaGenero || "").trim().toUpperCase() as GeneroCategoria;
  // Categoria livre: aceita dupla masculina, feminina ou mista (nao exige o genero dos atletas)
  if (categoriaGenero === "LIVRE") return;
  if (!["MASCULINO", "FEMININO", "MISTO"].includes(categoriaGenero)) return;

  const atletaA = await resolverGeneroAtleta(params.atletaA);
  const atletaB = params.atletaB ? await resolverGeneroAtleta(params.atletaB) : null;

  const semGenero = (a: { nome: string; avulso?: boolean }) =>
    a.avulso
      ? `Informe o gênero de ${a.nome} (atleta avulso).`
      : `Não foi possível validar o gênero de ${a.nome}. Atualize o perfil no Play na Quadra.`;
  if (!atletaA.genero) throw new Error(semGenero(atletaA));

  if (!atletaB) {
    if (categoriaGenero === "MISTO" && params.individualSorteada) {
      if (atletaA.genero !== "MASCULINO" && atletaA.genero !== "FEMININO") throw new Error(semGenero(atletaA));
      return;
    }
    if (categoriaGenero === "MISTO") {
      throw new Error("A categoria mista exige dois atletas de gêneros diferentes.");
    }
    if (categoriaGenero === "MASCULINO" && atletaA.genero !== "MASCULINO") {
      throw new Error("A categoria masculina aceita apenas atletas do gênero masculino.");
    }
    if (categoriaGenero === "FEMININO" && atletaA.genero !== "FEMININO") {
      throw new Error("A categoria feminina aceita apenas atletas do gênero feminino.");
    }
    return;
  }

  if (!atletaB.genero) throw new Error(semGenero(atletaB));

  if (categoriaGenero === "MASCULINO" && (atletaA.genero !== "MASCULINO" || atletaB.genero !== "MASCULINO")) {
    throw new Error("A categoria masculina aceita apenas atletas do gênero masculino.");
  }

  if (categoriaGenero === "FEMININO" && (atletaA.genero !== "FEMININO" || atletaB.genero !== "FEMININO")) {
    throw new Error("A categoria feminina aceita apenas atletas do gênero feminino.");
  }

  if (categoriaGenero === "MISTO" && atletaA.genero === atletaB.genero) {
    throw new Error("A categoria mista exige uma atleta do gênero feminino e um atleta do gênero masculino.");
  }
}

/** Exclusao de inscricao bloqueada por regra (a rota devolve 400 com a mensagem). */
export class ErroExclusaoInscricao extends Error {}

export class InscricoesService {
  private async obterContextoCategoria(categoriaId: string, torneioId: string) {
    const cat = await db.select().from(categorias).where(eq(categorias.id, categoriaId)).limit(1);
    const categoria = cat[0];
    if (!categoria || categoria.torneioId !== torneioId) {
      throw new Error("Categoria inválida para o torneio");
    }

    const config = await categoriaConfigService.obterOuDefault(categoriaId);
    const tipoParticipacao =
      config.tipoParticipacao === "SIMPLES"
        ? "SIMPLES"
        : config.tipoParticipacao === "DUPLAS_SORTEADAS"
          ? "DUPLAS_SORTEADAS"
          : "DUPLAS";
    return { categoria, tipoParticipacao };
  }

  async listarPorCategoria(categoriaId: string) {
    const [config, catRow] = await Promise.all([
      categoriaConfigService.obterOuDefault(categoriaId),
      db
        .select({ genero: categorias.genero, torneioId: categorias.torneioId })
        .from(categorias)
        .where(eq(categorias.id, categoriaId))
        .limit(1),
    ]);
    const tipoParticipacao =
      config.tipoParticipacao === "SIMPLES"
        ? "SIMPLES"
        : config.tipoParticipacao === "DUPLAS_SORTEADAS"
          ? "DUPLAS_SORTEADAS"
          : "DUPLAS";
    const ehSimples = tipoParticipacaoEhIndividual(tipoParticipacao);
    const torneioId = catRow[0]?.torneioId;

    const rows = await db
      .select({
        inscricaoId: inscricoes.id,
        status: inscricoes.status,
        dataInscricao: inscricoes.dataInscricao,
        vagaPrazo: inscricoes.vagaPrazo,
        vagaPerdidaEm: inscricoes.vagaPerdidaEm,
        filaEm: inscricoes.filaEm,
        torneioId: inscricoes.torneioId,
        categoriaId: inscricoes.categoriaId,
        equipeId: equipes.id,
        equipeNome: equipes.nome,
        equipeCapitaoUsuarioId: equipes.capitaoUsuarioId,
        atletaId: usuarios.id,
        atletaNome: usuarios.nome,
        atletaEmail: usuarios.email,
        atletaTelefone: usuarios.telefone,
        atletaPlaynaquadraAtletaId: usuarios.playnaquadraAtletaId,
        atletaFotoUrl: usuarios.fotoUrl,
        atletaCamisetaOpcao: torneioAtletaPrefs.camisetaOpcao,
        atletaPago: inscricaoPagamentos.pago,
        atletaPagamentoStatus: inscricaoPagamentos.status,
        atletaValorDevido: inscricaoPagamentos.valorDevido,
      })
      .from(inscricoes)
      .innerJoin(equipes, eq(inscricoes.equipeId, equipes.id))
      .innerJoin(equipeIntegrantes, eq(equipeIntegrantes.equipeId, equipes.id))
      .innerJoin(usuarios, eq(equipeIntegrantes.usuarioId, usuarios.id))
      .leftJoin(torneioAtletaPrefs, and(eq(torneioAtletaPrefs.torneioId, inscricoes.torneioId), eq(torneioAtletaPrefs.usuarioId, usuarios.id)))
      .leftJoin(inscricaoPagamentos, and(eq(inscricaoPagamentos.inscricaoId, inscricoes.id), eq(inscricaoPagamentos.usuarioId, usuarios.id)))
      .where(eq(inscricoes.categoriaId, categoriaId));

    const equipeIdsSet = new Set<string>();
    for (const r of rows) if (r.equipeId) equipeIdsSet.add(r.equipeId);
    const equipeIds = Array.from(equipeIdsSet);
    const todosIntegrantesPorEquipe = new Map<string, { usuarioId: string; nome: string }[]>();
    if (ehSimples && equipeIds.length > 0) {
      const all = await db
        .select({
          equipeId: equipeIntegrantes.equipeId,
          usuarioId: equipeIntegrantes.usuarioId,
          nome: usuarios.nome,
        })
        .from(equipeIntegrantes)
        .innerJoin(usuarios, eq(usuarios.id, equipeIntegrantes.usuarioId))
        .where(inArray(equipeIntegrantes.equipeId, equipeIds));
      for (const row of all) {
        if (!todosIntegrantesPorEquipe.has(row.equipeId)) todosIntegrantesPorEquipe.set(row.equipeId, []);
        todosIntegrantesPorEquipe.get(row.equipeId)!.push({ usuarioId: row.usuarioId, nome: row.nome });
      }
    }

    const pagamentosPorInscricao = new Map<string, { usuarioId: string; pago: boolean; status?: string | null; valorDevido?: string | null }[]>();
    if (ehSimples && torneioId) {
      const inscIds = Array.from(new Set(rows.map((r) => r.inscricaoId)));
      if (inscIds.length > 0) {
        const pags = await db
          .select({
            inscricaoId: inscricaoPagamentos.inscricaoId,
            usuarioId: inscricaoPagamentos.usuarioId,
            pago: inscricaoPagamentos.pago,
            status: inscricaoPagamentos.status,
            valorDevido: inscricaoPagamentos.valorDevido,
          })
          .from(inscricaoPagamentos)
          .where(inArray(inscricaoPagamentos.inscricaoId, inscIds));
        for (const p of pags) {
          if (!pagamentosPorInscricao.has(p.inscricaoId)) pagamentosPorInscricao.set(p.inscricaoId, []);
          pagamentosPorInscricao.get(p.inscricaoId)!.push({ usuarioId: p.usuarioId, pago: Boolean(p.pago), status: p.status, valorDevido: p.valorDevido });
        }
      }
    }

    type Atleta = {
      id: string;
      nome: string;
      email: string;
      telefone: string | null;
      playnaquadraAtletaId?: string | null;
      fotoUrl: string | null;
      camisetaOpcao?: string | null;
      pago: boolean;
      pagamentoStatus?: string;
      valorDevido?: string | null;
    };
    type Inscricao = {
      id: string;
      status: string;
      dataInscricao: Date;
      vagaPrazo: Date | null;
      vagaPerdidaEm: Date | null;
      filaEm: Date | null;
      equipe: {
        id: string;
        nome: string | null;
        capitaoUsuarioId?: string | null;
        atletas: Atleta[];
      };
    };

    const map = new Map<string, Inscricao>();
    const equipesJáComCapitãoCorrigido = new Set<string>();
    const updatesCapitao: { equipeId: string; capitaoUsuarioId: string | null }[] = [];

    for (const r of rows) {
      const key = r.inscricaoId;
      const atleta: Atleta = {
        id: r.atletaId,
        nome: r.atletaNome,
        email: r.atletaEmail,
        telefone: r.atletaTelefone ?? null,
        playnaquadraAtletaId: r.atletaPlaynaquadraAtletaId ?? null,
        fotoUrl: r.atletaFotoUrl ?? null,
        camisetaOpcao: r.atletaCamisetaOpcao ?? null,
        pagamentoStatus: r.atletaPagamentoStatus ?? (Boolean(r.atletaPago) ? "PAGO" : "PENDENTE"),
        pago: Boolean(r.atletaPago) || r.atletaPagamentoStatus === "PAGO",
        valorDevido: r.atletaValorDevido ?? null,
      };
      const current = map.get(key);
      if (!current) {
        map.set(key, {
          id: r.inscricaoId,
          status: r.status,
          dataInscricao: r.dataInscricao,
          vagaPrazo: r.vagaPrazo,
          vagaPerdidaEm: r.vagaPerdidaEm,
          filaEm: r.filaEm,
          equipe: {
            id: r.equipeId,
            nome: r.equipeNome,
            capitaoUsuarioId: r.equipeCapitaoUsuarioId ?? null,
            atletas: [atleta],
          },
        });
      } else {
        current.equipe.atletas.push(atleta);
      }
    }

    const result = Array.from(map.values());
    for (const item of result) {
      // em duplas sorteadas, depois do sorteio a inscricao ja tem os dois atletas: exibe como dupla
      const duplaJaFormada = tipoParticipacao === "DUPLAS_SORTEADAS" && item.equipe.atletas.length > 1;
      if (ehSimples && !duplaJaFormada) {
        const capitãoId = item.equipe.capitaoUsuarioId;
        let atletasOriginaisExibicao: Atleta[] = item.equipe.atletas.slice();
        let preferenciaAtletaSimplesId: string | null = null;

        if (capitãoId) {
          const match = atletasOriginaisExibicao.find((a) => a.id === capitãoId);
          if (match) preferenciaAtletaSimplesId = match.id;
        }
        if (!preferenciaAtletaSimplesId && atletasOriginaisExibicao.length === 1) {
          preferenciaAtletaSimplesId = atletasOriginaisExibicao[0].id;
        }
        if (!preferenciaAtletaSimplesId && todosIntegrantesPorEquipe.get(item.equipe.id)?.length === 1) {
          preferenciaAtletaSimplesId = todosIntegrantesPorEquipe.get(item.equipe.id)![0].usuarioId;
        }

        let pagamentoSimplificado: { usuarioId: string; pago: boolean; status?: string | null; valorDevido?: string | null } | null = null;
        if (torneioId && !preferenciaAtletaSimplesId && atletasOriginaisExibicao.length > 1) {
          const pagsInsc = pagamentosPorInscricao.get(item.id) ?? [];
          const pagsComValor = pagsInsc.filter((p) => p.valorDevido);
          if (pagsComValor.length === 1) {
            pagamentoSimplificado = pagsComValor[0];
            preferenciaAtletaSimplesId = pagamentoSimplificado.usuarioId;
          }
        }

        if (preferenciaAtletaSimplesId) {
          const atletaFinal =
            atletasOriginaisExibicao.find((a) => a.id === preferenciaAtletaSimplesId) ??
            atletasOriginaisExibicao[0];
          if (atletaFinal) {
            item.equipe.atletas = [atletaFinal];
            if (pagamentoSimplificado && pagamentoSimplificado.usuarioId === atletaFinal.id) {
              const status = pagamentoSimplificado.status ?? (pagamentoSimplificado.pago ? "PAGO" : "PENDENTE");
              atletaFinal.pagamentoStatus = status;
              atletaFinal.pago = pagamentoSimplificado.pago || status === "PAGO";
              if (pagamentoSimplificado.valorDevido !== undefined && pagamentoSimplificado.valorDevido !== null) {
                atletaFinal.valorDevido = pagamentoSimplificado.valorDevido;
              }
            }
          }
        } else if (atletasOriginaisExibicao.length > 1) {
          item.equipe.atletas = atletasOriginaisExibicao.slice(0, 1);
        }

        const primeiroNome = (item.equipe.atletas[0]?.nome || "").trim().split(/\s+/)[0];
        item.equipe.nome = primeiroNome || (item.equipe.nome || "Atleta");

        if (!equipesJáComCapitãoCorrigido.has(item.equipe.id)) {
          equipesJáComCapitãoCorrigido.add(item.equipe.id);
          const capitaoDeveria = item.equipe.atletas[0]?.id ?? null;
          if (capitaoDeveria && capitaoDeveria !== item.equipe.capitaoUsuarioId) {
            updatesCapitao.push({ equipeId: item.equipe.id, capitaoUsuarioId: capitaoDeveria });
            item.equipe.capitaoUsuarioId = capitaoDeveria;
          }
        }
      } else {
        const nomeAtual = (item.equipe.nome || "").trim();
        if (!nomeAtual) {
          const nomes = item.equipe.atletas
            .map((a) => (a.nome || "").trim().split(/\s+/)[0])
            .filter(Boolean)
            .sort((a, b) => a.localeCompare(b));
          item.equipe.nome = nomes.length > 0 ? nomes.join("/") : "Equipe";
        }
      }
    }

    if (updatesCapitao.length > 0) {
      const chunks: typeof updatesCapitao[] = [];
      for (let i = 0; i < updatesCapitao.length; i += 100) chunks.push(updatesCapitao.slice(i, i + 100));
      for (const chunk of chunks) {
        await db.transaction(async (tx) => {
          for (const u of chunk) {
            await tx.update(equipes).set({ capitaoUsuarioId: u.capitaoUsuarioId }).where(eq(equipes.id, u.equipeId));
          }
        });
      }
    }

    return result.sort((a, b) => a.dataInscricao.getTime() - b.dataInscricao.getTime());
  }

  async criar(dados: CriarInscricaoDTO) {
    const { categoria, tipoParticipacao } = await this.obterContextoCategoria(dados.categoriaId, dados.torneioId);

    const atletaAEmail = dados.atletaA.email.trim().toLowerCase();
    const atletaBEmail = dados.atletaB?.email?.trim().toLowerCase() || "";
    const exigeDupla = tipoParticipacao === "DUPLAS";

    if (!atletaAEmail) throw new Error("Email do atleta é obrigatório");
    if (exigeDupla && !atletaBEmail) throw new Error("Dados dos dois atletas são obrigatórios");
    if (!exigeDupla && dados.atletaB?.email && atletaAEmail === atletaBEmail) {
      throw new Error("Atletas precisam ser diferentes");
    }
    if (exigeDupla && atletaAEmail === atletaBEmail) throw new Error("Atletas precisam ser diferentes");

    await validarGeneroInscricao({
      individualSorteada: tipoParticipacao === "DUPLAS_SORTEADAS",
      categoriaGenero: categoria.genero,
      atletaA: {
        nome: dados.atletaA.nome,
        email: atletaAEmail,
        telefone: dados.atletaA.telefone ?? null,
        playnaquadraAtletaId: dados.atletaA.playnaquadraAtletaId ?? null,
        genero: dados.atletaA.genero ?? null,
      },
      atletaB: exigeDupla && dados.atletaB
        ? {
            nome: dados.atletaB.nome,
            email: atletaBEmail,
            telefone: dados.atletaB.telefone ?? null,
            playnaquadraAtletaId: dados.atletaB.playnaquadraAtletaId ?? null,
            genero: dados.atletaB.genero ?? null,
          }
        : null,
    });

    const atletaAId = await this.upsertAtleta({
      nome: dados.atletaA.nome.trim(),
      email: atletaAEmail,
      telefone: dados.atletaA.telefone?.trim(),
      playnaquadraAtletaId: dados.atletaA.playnaquadraAtletaId ?? null,
      fotoUrl: dados.atletaA.fotoUrl ?? null,
    }, { preservarVinculado: true });

    const atletaBId =
      exigeDupla && dados.atletaB
        ? await this.upsertAtleta({
            nome: dados.atletaB.nome.trim(),
            email: atletaBEmail,
            telefone: dados.atletaB.telefone?.trim(),
            playnaquadraAtletaId: dados.atletaB.playnaquadraAtletaId ?? null,
            fotoUrl: dados.atletaB.fotoUrl ?? null,
          }, { preservarVinculado: true })
        : null;

    if (atletaBId && atletaAId === atletaBId) throw new Error("Atletas precisam ser diferentes");
    const capitaoUsuarioId = dados.capitaoPosicao === "B" && atletaBId ? atletaBId : atletaAId;

    const integranteIds = [atletaAId, ...(atletaBId ? [atletaBId] : [])];
    const daDuplaNaCategoria = (executor: Pick<typeof db, "select">, perdidas: boolean) =>
      executor
        .select({ inscricaoId: inscricoes.id })
        .from(inscricoes)
        .innerJoin(equipeIntegrantes, eq(equipeIntegrantes.equipeId, inscricoes.equipeId))
        .where(
          and(
            eq(inscricoes.categoriaId, dados.categoriaId),
            inArray(equipeIntegrantes.usuarioId, integranteIds),
            // quem perdeu a vaga por falta de pagamento pode se inscrever de novo
            perdidas ? isNotNull(inscricoes.vagaPerdidaEm) : isNull(inscricoes.vagaPerdidaEm)
          )
        );
    if ((await daDuplaNaCategoria(db, false).limit(1)).length > 0) {
      throw new Error("Um dos atletas já está inscrito nesta categoria");
    }

    const equipeId = await this.criarEquipeComIntegrantes(dados.torneioId, dados.equipeNome?.trim(), integranteIds);
    await db.update(equipes).set({ capitaoUsuarioId }).where(eq(equipes.id, equipeId));

    const [torneioRow] = await db
      .select({
        valorPrimeiraInscricao: torneios.valorPrimeiraInscricao,
        valorInscricaoAdicional: torneios.valorInscricaoAdicional,
        camisetaOpcoes: torneios.camisetaOpcoes,
      })
      .from(torneios)
      .where(eq(torneios.id, dados.torneioId))
      .limit(1);

    const camisetaAtletaA = this.normalizeCamisetaOpcao(torneioRow?.camisetaOpcoes, dados.atletaA.camisetaOpcao);
    const camisetaAtletaB = atletaBId ? this.normalizeCamisetaOpcao(torneioRow?.camisetaOpcoes, dados.atletaB?.camisetaOpcao) : null;

    const pagamentosPrevios = await db
      .select({
        usuarioId: inscricaoPagamentos.usuarioId,
        total: sql<number>`coalesce(count(*), 0)::int`,
      })
      .from(inscricaoPagamentos)
      .innerJoin(inscricoes, eq(inscricaoPagamentos.inscricaoId, inscricoes.id))
      .where(and(eq(inscricoes.torneioId, dados.torneioId), isNull(inscricoes.vagaPerdidaEm), inArray(inscricaoPagamentos.usuarioId, integranteIds)))
      .groupBy(inscricaoPagamentos.usuarioId);

    const prevMap = new Map<string, number>(pagamentosPrevios.map((p) => [p.usuarioId, Number(p.total || 0)]));

    const valorCategoria = categoria?.valorInscricao ?? null;
    const valorPrimeira = torneioRow?.valorPrimeiraInscricao ?? null;
    const valorAdicional = torneioRow?.valorInscricaoAdicional ?? null;
    const valorPara = (usuarioId: string) => {
      const jaTem = (prevMap.get(usuarioId) ?? 0) > 0;
      if (!jaTem) return valorPrimeira ?? valorCategoria ?? null;
      return valorAdicional ?? valorCategoria ?? null;
    };

    const novaInscricao = await db.transaction(async (tx) => {
      const regra = await regraDaCategoria(dados.categoriaId, tx);
      let status = dados.status ?? "APROVADA";
      if (regra) {
        await travarVagas(tx, dados.categoriaId);
        if ((await daDuplaNaCategoria(tx, false).limit(1)).length > 0) throw new Error("Um dos atletas já está inscrito nesta categoria");
        const perdidas = await daDuplaNaCategoria(tx, true);
        if (perdidas.length > 0) await tx.delete(inscricoes).where(inArray(inscricoes.id, perdidas.map((p) => p.inscricaoId)));
        if (dados.peloAtleta) {
          status = await situacaoDaNovaInscricao(tx, regra, integranteIds.reduce((s, id) => s + Number(valorPara(id) ?? 0), 0));
        }
      }
      const [nova] = await tx
        .insert(inscricoes)
        .values({
          torneioId: dados.torneioId,
          categoriaId: dados.categoriaId,
          equipeId,
          ...(regra ? camposDaVaga(status, regra) : { status }),
        })
        .returning();
      await tx
        .insert(inscricaoPagamentos)
        .values(
          integranteIds.map((usuarioId) => ({
            inscricaoId: nova.id,
            usuarioId,
            pago: false,
            valorDevido: valorPara(usuarioId),
          }))
        )
        .onConflictDoNothing();
      return nova;
    });

    await this.salvarPreferenciaCamiseta(dados.torneioId, atletaAId, camisetaAtletaA);
    if (atletaBId) {
      await this.salvarPreferenciaCamiseta(dados.torneioId, atletaBId, camisetaAtletaB);
    }

    return novaInscricao;
  }

  /**
   * Exclui a inscricao. Se a dupla ja esta num grupo e ainda nao jogou, sai do grupo junto com os jogos dela;
   * com jogo iniciado/encerrado ou no mata-mata, a exclusao e bloqueada (o resultado ja conta).
   */
  async excluir(inscricaoId: string) {
    const [ins] = await db
      .select({ id: inscricoes.id, categoriaId: inscricoes.categoriaId, equipeId: inscricoes.equipeId })
      .from(inscricoes)
      .where(eq(inscricoes.id, inscricaoId))
      .limit(1);
    if (!ins) return null;

    const jogos = await db
      .select({ id: partidas.id, fase: partidas.fase, status: partidas.status })
      .from(partidas)
      .where(and(eq(partidas.categoriaId, ins.categoriaId), or(eq(partidas.equipeAId, ins.equipeId), eq(partidas.equipeBId, ins.equipeId))));
    if (jogos.some((p) => p.status !== "AGENDADA" && p.status !== "CANCELADA")) {
      throw new ErroExclusaoInscricao("Esta dupla já tem jogo iniciado ou com resultado. Use WO nos jogos em vez de excluir a inscrição.");
    }
    if (jogos.some((p) => p.fase !== "GRUPOS")) {
      throw new ErroExclusaoInscricao("Esta dupla já está no mata-mata. Ajuste a chave antes de excluir a inscrição.");
    }

    const gruposCategoria = await db.select({ id: grupos.id }).from(grupos).where(eq(grupos.categoriaId, ins.categoriaId));
    const del = await db.transaction(async (tx) => {
      const jogoIds = jogos.map((p) => p.id);
      if (jogoIds.length > 0) {
        await tx.delete(placarSubmissoes).where(inArray(placarSubmissoes.partidaId, jogoIds));
        await tx.delete(partidas).where(inArray(partidas.id, jogoIds));
      }
      if (gruposCategoria.length > 0) {
        await tx
          .delete(grupoEquipes)
          .where(and(eq(grupoEquipes.equipeId, ins.equipeId), inArray(grupoEquipes.grupoId, gruposCategoria.map((g) => g.id))));
      }
      const [row] = await tx.delete(inscricoes).where(eq(inscricoes.id, inscricaoId)).returning();
      return row ?? null;
    });
    return del;
  }

  async atualizar(inscricaoId: string, dados: AtualizarInscricaoDTO) {
    const insRow = await db
      .select({
        inscricaoId: inscricoes.id,
        torneioId: inscricoes.torneioId,
        categoriaId: inscricoes.categoriaId,
        equipeId: inscricoes.equipeId,
        status: inscricoes.status,
      })
      .from(inscricoes)
      .where(eq(inscricoes.id, inscricaoId))
      .limit(1);

    const ins = insRow[0];
    if (!ins) throw new Error("Inscrição não encontrada");
    if (ins.torneioId !== dados.torneioId || ins.categoriaId !== dados.categoriaId) {
      throw new Error("Inscrição inválida para a categoria/torneio");
    }

    const { categoria, tipoParticipacao } = await this.obterContextoCategoria(dados.categoriaId, dados.torneioId);
    const atletaAEmail = dados.atletaA.email.trim().toLowerCase();
    const atletaBEmail = dados.atletaB?.email?.trim().toLowerCase() || "";
    // duplas sorteadas: depois do sorteio a inscricao tem dois atletas e a edicao precisa manter os dois
    let duplaSorteadaFormada = false;
    if (tipoParticipacao === "DUPLAS_SORTEADAS" && ins.equipeId) {
      const integrantes = await db
        .select({ usuarioId: equipeIntegrantes.usuarioId })
        .from(equipeIntegrantes)
        .where(eq(equipeIntegrantes.equipeId, ins.equipeId));
      duplaSorteadaFormada = integrantes.length > 1;
    }
    const exigeDupla = tipoParticipacao === "DUPLAS" || duplaSorteadaFormada;
    if (!atletaAEmail) throw new Error("Email do atleta é obrigatório");
    if (exigeDupla && !atletaBEmail) throw new Error("Dados dos dois atletas são obrigatórios");
    if (exigeDupla && atletaAEmail === atletaBEmail) throw new Error("Atletas precisam ser diferentes");

    await validarGeneroInscricao({
      individualSorteada: tipoParticipacao === "DUPLAS_SORTEADAS" && !duplaSorteadaFormada,
      categoriaGenero: categoria?.genero,
      atletaA: {
        nome: dados.atletaA.nome,
        email: atletaAEmail,
        telefone: dados.atletaA.telefone ?? null,
        playnaquadraAtletaId: dados.atletaA.playnaquadraAtletaId ?? null,
        genero: dados.atletaA.genero ?? null,
      },
      atletaB: exigeDupla && dados.atletaB
        ? {
            nome: dados.atletaB.nome,
            email: atletaBEmail,
            telefone: dados.atletaB.telefone ?? null,
            playnaquadraAtletaId: dados.atletaB.playnaquadraAtletaId ?? null,
            genero: dados.atletaB.genero ?? null,
          }
        : null,
    });

    const atletaAId = await this.upsertAtleta({
      nome: dados.atletaA.nome.trim(),
      email: atletaAEmail,
      telefone: dados.atletaA.telefone?.trim(),
      playnaquadraAtletaId: dados.atletaA.playnaquadraAtletaId ?? null,
      fotoUrl: dados.atletaA.fotoUrl ?? null,
    }, { preservarVinculado: true });

    const atletaBId =
      exigeDupla && dados.atletaB
        ? await this.upsertAtleta({
            nome: dados.atletaB.nome.trim(),
            email: atletaBEmail,
            telefone: dados.atletaB.telefone?.trim(),
            playnaquadraAtletaId: dados.atletaB.playnaquadraAtletaId ?? null,
            fotoUrl: dados.atletaB.fotoUrl ?? null,
          }, { preservarVinculado: true })
        : null;

    if (atletaBId && atletaAId === atletaBId) throw new Error("Atletas precisam ser diferentes");
    const capitaoUsuarioId = dados.capitaoPosicao === "B" && atletaBId ? atletaBId : atletaAId;

    const [torneioRow] = await db
      .select({ camisetaOpcoes: torneios.camisetaOpcoes })
      .from(torneios)
      .where(eq(torneios.id, dados.torneioId))
      .limit(1);

    const camisetaAtletaA = this.normalizeCamisetaOpcao(torneioRow?.camisetaOpcoes, dados.atletaA.camisetaOpcao);
    const camisetaAtletaB = atletaBId ? this.normalizeCamisetaOpcao(torneioRow?.camisetaOpcoes, dados.atletaB?.camisetaOpcao) : null;
    const integranteIds = [atletaAId, ...(atletaBId ? [atletaBId] : [])];

    const conflito = await db
      .select({ inscricaoId: inscricoes.id })
      .from(inscricoes)
      .innerJoin(equipeIntegrantes, eq(equipeIntegrantes.equipeId, inscricoes.equipeId))
      .where(
        and(
          eq(inscricoes.categoriaId, dados.categoriaId),
          sql`${inscricoes.id} <> ${inscricaoId}`,
          isNull(inscricoes.vagaPerdidaEm),
          inArray(equipeIntegrantes.usuarioId, integranteIds)
        )
      )
      .limit(1);

    if (conflito.length > 0) {
      throw new Error("Um dos atletas já está inscrito nesta categoria");
    }

    const antigaEquipeId = ins.equipeId;
    const novaEquipeId = await this.criarEquipeComIntegrantes(ins.torneioId, undefined, integranteIds);
    await db.update(equipes).set({ capitaoUsuarioId }).where(eq(equipes.id, novaEquipeId));
    await db.update(inscricoes).set({ equipeId: novaEquipeId }).where(eq(inscricoes.id, inscricaoId));

    if (antigaEquipeId && antigaEquipeId !== novaEquipeId) {
      await db
        .update(partidas)
        .set({ equipeAId: novaEquipeId })
        .where(
          and(
            eq(partidas.torneioId, ins.torneioId),
            eq(partidas.categoriaId, ins.categoriaId),
            eq(partidas.equipeAId, antigaEquipeId)
          )
        );
      await db
        .update(partidas)
        .set({ equipeBId: novaEquipeId })
        .where(
          and(
            eq(partidas.torneioId, ins.torneioId),
            eq(partidas.categoriaId, ins.categoriaId),
            eq(partidas.equipeBId, antigaEquipeId)
          )
        );
      // jogos ja encerrados: o vencedor tambem passa para a equipe nova (senao a vitoria some da classificacao)
      await db
        .update(partidas)
        .set({ vencedorId: novaEquipeId })
        .where(
          and(
            eq(partidas.torneioId, ins.torneioId),
            eq(partidas.categoriaId, ins.categoriaId),
            eq(partidas.vencedorId, antigaEquipeId)
          )
        );
      await db
        .update(placarSubmissoes)
        .set({ vencedorId: novaEquipeId })
        .where(
          and(
            eq(placarSubmissoes.vencedorId, antigaEquipeId),
            inArray(
              placarSubmissoes.partidaId,
              db.select({ id: partidas.id }).from(partidas).where(eq(partidas.categoriaId, ins.categoriaId))
            )
          )
        );
      await db
        .update(grupoEquipes)
        .set({ equipeId: novaEquipeId })
        .from(grupos)
        .where(
          and(
            eq(grupos.id, grupoEquipes.grupoId),
            eq(grupos.categoriaId, ins.categoriaId),
            eq(grupoEquipes.equipeId, antigaEquipeId)
          )
        );
    }

    // sem mudar a situacao, o prazo e o lugar na fila continuam os mesmos
    if (dados.status && dados.status !== ins.status) {
      const status = dados.status;
      await db.transaction(async (tx) => {
        await travarVagas(tx, ins.categoriaId);
        const regra = await regraDaCategoria(ins.categoriaId, tx);
        await tx.update(inscricoes).set(camposDaVaga(status, regra)).where(eq(inscricoes.id, inscricaoId));
      });
    }

    await db
      .delete(inscricaoPagamentos)
      .where(and(eq(inscricaoPagamentos.inscricaoId, inscricaoId), sql`${inscricaoPagamentos.usuarioId} not in (${sql.join(integranteIds.map((id) => sql`${id}`), sql`, `)})`));

    await db
      .insert(inscricaoPagamentos)
      .values(integranteIds.map((usuarioId) => ({ inscricaoId, usuarioId, pago: false })))
      .onConflictDoNothing();

    await this.salvarPreferenciaCamiseta(dados.torneioId, atletaAId, camisetaAtletaA);
    if (atletaBId) {
      await this.salvarPreferenciaCamiseta(dados.torneioId, atletaBId, camisetaAtletaB);
    }

    return { ok: true };
  }

  /**
   * Acha ou cria o usuario do atleta. Com preservarVinculado (tela de inscricoes do admin), um atleta ja vinculado
   * ao Play na Quadra e usado como esta: o nome e o email que vieram no formulario nao mudam o cadastro dele.
   */
  async upsertAtleta(
    dados: { nome: string; email: string; telefone?: string; playnaquadraAtletaId?: string | null; fotoUrl?: string | null },
    opcoes: { preservarVinculado?: boolean } = {}
  ) {
    const email = normalizeEmail(dados.email);
    const nome = dados.nome.trim();
    const telefone = dados.telefone?.trim() || null;
    const playId = String(dados.playnaquadraAtletaId || "").trim() || null;

    if (!email) throw new Error("Email do atleta é obrigatório");
    if (!nome) throw new Error("Nome do atleta é obrigatório");

    if (playId) {
      const existingByPlay = await db
        .select({ id: usuarios.id, email: usuarios.email, perfil: usuarios.perfil })
        .from(usuarios)
        .where(eq(usuarios.playnaquadraAtletaId, playId))
        .limit(1);
      if (existingByPlay.length > 0) {
        const athlete = existingByPlay[0];
        if (athlete.perfil !== "ATLETA") throw new Error("Parceiro selecionado está vinculado a um usuário não-atleta");
        if (opcoes.preservarVinculado) return athlete.id;

        const conflictingEmail = await db
          .select({ id: usuarios.id, perfil: usuarios.perfil, playnaquadraAtletaId: usuarios.playnaquadraAtletaId })
          .from(usuarios)
          .where(and(eq(usuarios.email, email), sql`${usuarios.id} <> ${athlete.id}`))
          .limit(1);

        if (conflictingEmail.length > 0) {
          const emailAthlete = conflictingEmail[0];
          if (emailAthlete.perfil !== "ATLETA") throw new Error("Email já está vinculado a um usuário não-atleta");

          await db.transaction(async (tx) => {
            await tx
              .update(usuarios)
              .set({
                playnaquadraAtletaId: null,
                atualizadoEm: new Date(),
              })
              .where(eq(usuarios.id, athlete.id));

            await tx
              .update(usuarios)
              .set({
                nome,
                email,
                telefone,
                playnaquadraAtletaId: playId,
                ...(dados.fotoUrl !== undefined ? { fotoUrl: dados.fotoUrl } : {}),
                atualizadoEm: new Date(),
              })
              .where(eq(usuarios.id, emailAthlete.id));
          });

          return emailAthlete.id;
        }

        await db
          .update(usuarios)
          .set({
            nome,
            email,
            telefone,
            ...(dados.fotoUrl !== undefined ? { fotoUrl: dados.fotoUrl } : {}),
            atualizadoEm: new Date(),
          })
          .where(eq(usuarios.id, athlete.id));
        return athlete.id;
      }
    }

    const existing = await db
      .select({ id: usuarios.id, perfil: usuarios.perfil, playnaquadraAtletaId: usuarios.playnaquadraAtletaId })
      .from(usuarios)
      .where(eq(usuarios.email, email))
      .limit(1);
    if (existing.length > 0) {
      const athlete = existing[0];
      if (athlete.perfil !== "ATLETA") throw new Error("Email já está vinculado a um usuário não-atleta");
      if (opcoes.preservarVinculado && athlete.playnaquadraAtletaId && (!playId || playId === athlete.playnaquadraAtletaId)) {
        return athlete.id;
      }

      if (playId && athlete.playnaquadraAtletaId !== playId) {
        const conflictingPlay = await db
          .select({ id: usuarios.id, perfil: usuarios.perfil })
          .from(usuarios)
          .where(eq(usuarios.playnaquadraAtletaId, playId))
          .limit(1);

        if (conflictingPlay.length > 0 && conflictingPlay[0].id !== athlete.id) {
          if (conflictingPlay[0].perfil !== "ATLETA") {
            throw new Error("Parceiro selecionado está vinculado a um usuário não-atleta");
          }

          await db.transaction(async (tx) => {
            await tx
              .update(usuarios)
              .set({
                playnaquadraAtletaId: null,
                atualizadoEm: new Date(),
              })
              .where(eq(usuarios.id, conflictingPlay[0].id));

            await tx
              .update(usuarios)
              .set({
                nome,
                telefone,
                playnaquadraAtletaId: playId,
                ...(dados.fotoUrl !== undefined ? { fotoUrl: dados.fotoUrl } : {}),
                atualizadoEm: new Date(),
              })
              .where(eq(usuarios.id, athlete.id));
          });

          return athlete.id;
        }
      }

      await db
        .update(usuarios)
        .set({
          nome,
          telefone,
          playnaquadraAtletaId: playId,
          ...(dados.fotoUrl !== undefined ? { fotoUrl: dados.fotoUrl } : {}),
          atualizadoEm: new Date(),
        })
        .where(eq(usuarios.id, athlete.id));
      return athlete.id;
    }

    const [novo] = await db
      .insert(usuarios)
      .values({
        nome,
        email,
        telefone,
        perfil: "ATLETA",
        playnaquadraAtletaId: playId,
        fotoUrl: dados.fotoUrl ?? null,
      })
      .returning();

    return novo.id;
  }

  private async buscarEquipePorIntegrantes(torneioId: string, integranteIds: string[]) {
    const tamanho = integranteIds.length;
    const candidatos = await db
      .select({
        equipeId: equipeIntegrantes.equipeId,
      })
      .from(equipeIntegrantes)
      .innerJoin(equipes, eq(equipeIntegrantes.equipeId, equipes.id))
      .where(and(eq(equipes.torneioId, torneioId), inArray(equipeIntegrantes.usuarioId, integranteIds)))
      .groupBy(equipeIntegrantes.equipeId, equipes.id)
      .having(and(
        sql`count(distinct ${equipeIntegrantes.usuarioId}) = ${tamanho}`,
        sql`(select count(*) from equipe_integrantes ei where ei.equipe_id = ${equipes.id}) = ${tamanho}`
      ))
      .limit(1);

    return candidatos[0]?.equipeId ?? null;
  }

  private normalizeCamisetaOpcao(opcoesTorneio: string[] | null | undefined, value?: string | null) {
    const normalized = normalizeOption(value);
    if (!normalized) return null;

    const opcoes = Array.isArray(opcoesTorneio) ? opcoesTorneio.map((item) => String(item)) : [];
    if (opcoes.length === 0) return normalized;

    const byLower = new Map(opcoes.map((item) => [normalizeOption(item).toLowerCase(), item]));
    const match = byLower.get(normalized.toLowerCase()) ?? null;
    if (!match) {
      throw new Error("Opção de camiseta inválida para este torneio");
    }
    return match;
  }

  private async salvarPreferenciaCamiseta(torneioId: string, usuarioId: string, camisetaOpcao?: string | null) {
    const normalized = normalizeOption(camisetaOpcao);
    if (!normalized) {
      await db
        .delete(torneioAtletaPrefs)
        .where(and(eq(torneioAtletaPrefs.torneioId, torneioId), eq(torneioAtletaPrefs.usuarioId, usuarioId)));
      return;
    }

    await db
      .insert(torneioAtletaPrefs)
      .values({
        torneioId,
        usuarioId,
        camisetaOpcao: normalized,
        atualizadoEm: new Date(),
      })
      .onConflictDoUpdate({
        target: [torneioAtletaPrefs.torneioId, torneioAtletaPrefs.usuarioId],
        set: { camisetaOpcao: normalized, atualizadoEm: new Date() },
      });
  }

  private async criarEquipeComIntegrantes(torneioId: string, nome: string | undefined, integranteIds: string[]) {
    const [equipe] = await db
      .insert(equipes)
      .values({
        torneioId,
        nome: nome || null,
        capitaoUsuarioId: integranteIds[0],
      })
      .returning();

    await db.insert(equipeIntegrantes).values(integranteIds.map((usuarioId) => ({ equipeId: equipe.id, usuarioId })));

    return equipe.id;
  }
}

export const inscricoesService = new InscricoesService();
