import { textoDoPrazo } from "@/lib/vaga-prazo";
import { avisarNovaInscricao } from "@/services/vagas-rotina.service";
import { getAppAtletaUrl } from "@/lib/app-atleta-url";
import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { categorias, equipeIntegrantes, inscricaoPagamentos, inscricoes, partidas, torneios, usuarios } from "@/db/schema";
import { inscricoesService } from "@/services/inscricoes.service";
import { getPlayAdminToken } from "@/services/playnaquadra-admin-token";
import { playBuscarAtletas, playGetAtletaById } from "@/services/playnaquadra-client";

export type AiToolName =
  | "check_player_registration"
  | "get_player_profile_status"
  | "get_available_categories"
  | "get_tournament_schedule"
  | "validate_partner"
  | "create_tournament_registration";

export type ToolExecutionContext = {
  channel: "whatsapp" | "webchat";
  whatsapp: string;
  contactName?: string | null;
  threadId: string;
  inboundText: string;
  tournamentSlug?: string | null;
  tournamentName?: string | null;
  categorySlug?: string | null;
  categoryName?: string | null;
  identity?: {
    userId?: string | null;
    nome?: string | null;
    email?: string | null;
    telefone?: string | null;
  } | null;
};

export type ToolResult = {
  ok: boolean;
  tool: AiToolName;
  status: string;
  message: string;
  data: Record<string, unknown>;
  nextAction?: string;
};

export type AthleteTournamentRegistrationSummary = {
  categoryId: string;
  categoryName: string;
  partnerName: string | null;
};

type CheckPlayerRegistrationArgs = {
  whatsapp?: string;
  telefone?: string;
  email?: string;
  athleteUserId?: string;
};

type GetAvailableCategoriesArgs = {
  tournamentId?: string;
  tournamentSlug?: string;
  tournamentQuery?: string;
};

type GetTournamentScheduleArgs = {
  tournamentId?: string;
  tournamentSlug?: string;
  tournamentQuery?: string;
};

type GetPlayerProfileStatusArgs = {
  whatsapp?: string;
  telefone?: string;
  email?: string;
  athleteUserId?: string;
};

type ValidatePartnerArgs = {
  partnerId?: string;
  partnerName?: string;
  partnerWhatsapp?: string;
};

type AthleteIdentityLookupInput = {
  athleteUserId?: string | null;
  email?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
};

type CreateTournamentRegistrationArgs = {
  tournamentId: string;
  categoryId: string;
  athleteWhatsapp?: string;
  athletePhone?: string;
  athleteEmail?: string;
  athleteUserId?: string;
  partnerId: string;
  teamName?: string;
};

type AthleteRow = {
  id: string;
  nome: string;
  email: string;
  telefone: string | null;
  fotoUrl: string | null;
  playnaquadraAtletaId: string | null;
};

type AthleteLookupResult = {
  status: "invalid" | "not_found" | "found" | "ambiguous";
  matches: AthleteRow[];
};

type PlayAthleteCandidate = {
  playnaquadraAtletaId: string | null;
  nome: string;
  email: string;
  telefone: string | null;
  fotoUrl: string | null;
};

const PLAY_PROFILE_URL = "https://torneios.playnaquadra.com.br/atleta/perfil";
const PLAY_SIGNUP_URL = "https://atleta.playnaquadra.com.br/criar-conta";

function logPlayLookupFailure(scope: string, details: Record<string, unknown>) {
  console.warn(`[PlayLookup:${scope}]`, details);
}

export const aiTools: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "check_player_registration",
      description: "Verifica se o atleta do atendimento atual já está cadastrado e apto para seguir com a inscrição no torneio, usando WhatsApp, telefone, email ou ID interno.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          whatsapp: {
            type: "string",
            description: "Número de WhatsApp do atleta em formato numérico ou internacional.",
          },
          telefone: {
            type: "string",
            description: "Telefone do atleta quando informado no chat do site.",
          },
          email: {
            type: "string",
            description: "Email do atleta quando informado no chat do site.",
          },
          athleteUserId: {
            type: "string",
            description: "ID interno do atleta quando já conhecido pelo sistema.",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_player_profile_status",
      description:
        "Consulta o status cadastral do atleta atual, incluindo conta, dados faltantes, integracao PlayNaQuadra, foto de perfil e se o perfil esta pronto para aparecer bem nos cards do torneio.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          whatsapp: {
            type: "string",
            description: "Numero de WhatsApp do atleta em formato numerico ou internacional.",
          },
          telefone: {
            type: "string",
            description: "Telefone do atleta quando informado no chat do site.",
          },
          email: {
            type: "string",
            description: "Email do atleta quando informado no chat do site.",
          },
          athleteUserId: {
            type: "string",
            description: "ID interno do atleta quando ja conhecido pelo sistema.",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_available_categories",
      description: "Lista as categorias abertas para inscrição em um torneio específico, usando ID, slug ou nome aproximado do torneio.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          tournamentId: { type: "string", description: "ID interno do torneio, quando conhecido." },
          tournamentSlug: { type: "string", description: "Slug público do torneio, quando conhecido." },
          tournamentQuery: { type: "string", description: "Nome ou trecho do nome do torneio informado pelo atleta." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_tournament_schedule",
      description:
        "Consulta a programacao do torneio, com categorias ordenadas por data e hora, para responder sobre dias de jogo e horarios.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          tournamentId: { type: "string", description: "ID interno do torneio, quando conhecido." },
          tournamentSlug: { type: "string", description: "Slug publico do torneio, quando conhecido." },
          tournamentQuery: { type: "string", description: "Nome ou trecho do nome do torneio informado pelo atleta." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "validate_partner",
      description: "Verifica se o parceiro informado pelo atleta existe no sistema para compor a dupla.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          partnerName: { type: "string", description: "Nome do parceiro informado pelo atleta." },
          partnerId: { type: "string", description: "ID exato do parceiro quando ele ja foi escolhido em uma lista de opcoes." },
          partnerWhatsapp: { type: "string", description: "WhatsApp do parceiro, se o atleta souber." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_tournament_registration",
      description: "Cria a inscrição final da dupla no torneio e retorna dados do Pix Copia e Cola.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          tournamentId: { type: "string", description: "ID do torneio." },
          categoryId: { type: "string", description: "ID da categoria escolhida." },
          athleteWhatsapp: { type: "string", description: "WhatsApp do atleta solicitante, quando conhecido." },
          athletePhone: { type: "string", description: "Telefone do atleta solicitante, quando conhecido." },
          athleteEmail: { type: "string", description: "Email do atleta solicitante, quando conhecido." },
          athleteUserId: { type: "string", description: "ID interno do atleta solicitante, quando conhecido." },
          partnerId: { type: "string", description: "ID interno do parceiro validado no sistema." },
          teamName: { type: "string", description: "Nome opcional da dupla." },
        },
        required: ["tournamentId", "categoryId", "partnerId"],
      },
    },
  },
];

function normalizePhone(value?: string | null) {
  return String(value || "").replace(/\D/g, "");
}

function normalizeEmail(value?: string | null) {
  return String(value || "").trim().toLowerCase();
}

function normalizeComparableText(value?: string | null) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function parseArgs<T>(input: string): T {
  try {
    return JSON.parse(input) as T;
  } catch {
    return {} as T;
  }
}

function onlyAsciiUpper(value: string, maxLen: number) {
  const normalized = (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, "")
    .trim()
    .toUpperCase();
  return normalized.length > maxLen ? normalized.slice(0, maxLen) : normalized;
}

function tlv(id: string, value: string) {
  const v = value ?? "";
  const len = String(v.length).padStart(2, "0");
  return `${id}${len}${v}`;
}

function crc16Ccitt(payload: string) {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j += 1) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) : (crc << 1);
      crc &= 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function formatAmount(value: string | null | undefined) {
  const raw = (value || "").trim().replace(",", ".");
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n.toFixed(2);
}

function formatDateTimeParts(value: Date | null | undefined) {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    return {
      data: null,
      hora: null,
      texto: "Horario ainda nao definido",
      sortTime: Number.POSITIVE_INFINITY,
    };
  }

  return {
    data: value.toLocaleDateString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
    }),
    hora: value.toLocaleTimeString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      minute: "2-digit",
    }),
    texto: value.toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }),
    sortTime: value.getTime(),
  };
}

function maskEmail(email?: string | null) {
  const normalized = normalizeEmail(email);
  if (!normalized || !normalized.includes("@")) return null;
  const [user, domain] = normalized.split("@");
  if (!user || !domain) return null;
  const visible = user.slice(0, Math.min(2, user.length));
  return `${visible}${"*".repeat(Math.max(0, user.length - visible.length))}@${domain}`;
}

function maskPhone(phone?: string | null) {
  const digits = normalizePhone(phone);
  if (!digits) return null;
  if (digits.length <= 4) return digits;
  return `${"*".repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`;
}

function phoneSuffix(phone?: string | null) {
  const digits = normalizePhone(phone);
  if (!digits) return null;
  return digits.length <= 4 ? digits : digits.slice(-4);
}

function getFirstComparableToken(value?: string | null) {
  return normalizeComparableText(value).split(" ").filter(Boolean)[0] || "";
}

function getComparableTokens(value?: string | null) {
  return Array.from(new Set(normalizeComparableText(value).split(" ").filter((token) => token.length >= 2)));
}

function scorePartnerCandidate(row: AthleteRow, params: { partnerName?: string; partnerWhatsapp?: string }) {
  let score = 0;
  const normalizedCandidateName = normalizeComparableText(row.nome);
  const normalizedPartnerName = normalizeComparableText(params.partnerName);
  const queryTokens = getComparableTokens(params.partnerName);
  const candidateTokens = getComparableTokens(row.nome);

  if (normalizedPartnerName) {
    if (normalizedCandidateName === normalizedPartnerName) score += 1000;
    else if (normalizedCandidateName.includes(normalizedPartnerName)) score += 700;

    const matchedTokens = queryTokens.filter((token) => candidateTokens.includes(token));
    if (matchedTokens.length === queryTokens.length && queryTokens.length > 0) score += 500;
    score += matchedTokens.length * 120;
  }

  const partnerDigits = normalizePhone(params.partnerWhatsapp);
  const candidateDigits = normalizePhone(row.telefone);
  if (partnerDigits && candidateDigits) {
    if (candidateDigits.endsWith(partnerDigits)) score += 1000;
    else if (candidateDigits.includes(partnerDigits.slice(-8))) score += 300;
  }

  if (row.playnaquadraAtletaId?.trim()) score += 40;
  return score;
}

function dedupeAthleteRows(rows: AthleteRow[]) {
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}

function extractPlayAthleteCandidate(item: any): PlayAthleteCandidate | null {
  const playnaquadraAtletaId = String(item?.id || item?._id || item?.atletaId || item?.usuarioId || "").trim() || null;
  const nome = String(item?.nome || item?.usuario?.nome || item?.atleta?.nome || "").trim();
  const email = String(item?.email || item?.usuario?.email || item?.atleta?.email || "").trim().toLowerCase();
  const telefone = String(item?.telefone || item?.usuario?.telefone || item?.atleta?.telefone || "").trim() || null;
  const fotoUrl = String(item?.fotoUrl || item?.foto_url || item?.usuario?.fotoUrl || item?.atleta?.fotoUrl || "").trim() || null;

  if (!nome && !email && !playnaquadraAtletaId) return null;

  return {
    playnaquadraAtletaId,
    nome: nome || email || playnaquadraAtletaId || "Atleta",
    email,
    telefone,
    fotoUrl,
  };
}

async function getAthleteRowByUserId(userId: string): Promise<AthleteRow | null> {
  const rows = await db
    .select({
      id: usuarios.id,
      nome: usuarios.nome,
      email: usuarios.email,
      telefone: usuarios.telefone,
      fotoUrl: usuarios.fotoUrl,
      playnaquadraAtletaId: usuarios.playnaquadraAtletaId,
    })
    .from(usuarios)
    .where(and(eq(usuarios.id, userId), eq(usuarios.perfil, "ATLETA")))
    .limit(1);

  return rows[0] || null;
}

async function upsertAthleteFromPlayCandidate(candidate: PlayAthleteCandidate): Promise<AthleteRow | null> {
  const playId = String(candidate.playnaquadraAtletaId || "").trim();
  const email = normalizeEmail(candidate.email);

  if (!playId && !email) {
    return {
      id: `play:${candidate.nome}`,
      nome: candidate.nome,
      email: candidate.email || "",
      telefone: candidate.telefone,
      fotoUrl: candidate.fotoUrl,
      playnaquadraAtletaId: candidate.playnaquadraAtletaId,
    };
  }

  if (playId) {
    const existingByPlay = await db
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(eq(usuarios.playnaquadraAtletaId, playId))
      .limit(1);

    if (existingByPlay.length > 0) {
      const userId = existingByPlay[0].id;
      await db
        .update(usuarios)
        .set({
          nome: candidate.nome,
          email: email || candidate.email || `${playId}@playnaquadra.local`,
          telefone: candidate.telefone ?? null,
          fotoUrl: candidate.fotoUrl ?? null,
          atualizadoEm: new Date(),
        })
        .where(eq(usuarios.id, userId));
      return await getAthleteRowByUserId(userId);
    }
  }

  if (email) {
    const existingByEmail = await db
      .select({ id: usuarios.id, perfil: usuarios.perfil })
      .from(usuarios)
      .where(eq(usuarios.email, email))
      .limit(1);

    if (existingByEmail.length > 0 && existingByEmail[0].perfil === "ATLETA") {
      const userId = existingByEmail[0].id;
      await db
        .update(usuarios)
        .set({
          nome: candidate.nome,
          telefone: candidate.telefone ?? null,
          fotoUrl: candidate.fotoUrl ?? null,
          playnaquadraAtletaId: playId || null,
          atualizadoEm: new Date(),
        })
        .where(eq(usuarios.id, userId));
      return await getAthleteRowByUserId(userId);
    }
  }

  if (!email) {
    return {
      id: `play:${playId || candidate.nome}`,
      nome: candidate.nome,
      email: candidate.email || "",
      telefone: candidate.telefone,
      fotoUrl: candidate.fotoUrl,
      playnaquadraAtletaId: candidate.playnaquadraAtletaId,
    };
  }

  const [created] = await db
    .insert(usuarios)
    .values({
      nome: candidate.nome,
      email,
      telefone: candidate.telefone ?? null,
      perfil: "ATLETA",
      playnaquadraAtletaId: playId || null,
      fotoUrl: candidate.fotoUrl ?? null,
    })
    .returning({ id: usuarios.id });

  return await getAthleteRowByUserId(created.id);
}

async function findLocalAthletesByPlayIds(playIds: string[]): Promise<AthleteRow[]> {
  const ids = Array.from(new Set(playIds.map((value) => String(value || "").trim()).filter(Boolean)));
  if (ids.length === 0) return [];

  return await db
    .select({
      id: usuarios.id,
      nome: usuarios.nome,
      email: usuarios.email,
      telefone: usuarios.telefone,
      fotoUrl: usuarios.fotoUrl,
      playnaquadraAtletaId: usuarios.playnaquadraAtletaId,
    })
    .from(usuarios)
    .where(and(eq(usuarios.perfil, "ATLETA"), inArray(usuarios.playnaquadraAtletaId, ids)))
    .limit(20);
}

async function searchPlayAthletesByName(query: string): Promise<AthleteRow[]> {
  const trimmedQuery = String(query || "").trim();
  if (trimmedQuery.length < 2) return [];

  try {
    const token = await getPlayAdminToken();
    const result = await playBuscarAtletas({ token, q: trimmedQuery, limite: 10 });
    if (!result.res.ok || !result.data) {
      logPlayLookupFailure("searchByName", {
        query: trimmedQuery,
        status: result.res.status,
        data: result.data,
      });
      return [];
    }

    const candidates: any[] = Array.isArray(result.data?.atletas) ? result.data.atletas : Array.isArray(result.data) ? result.data : [];
    const parsed = candidates
      .map<PlayAthleteCandidate | null>((item: any) => extractPlayAthleteCandidate(item))
      .filter((item): item is PlayAthleteCandidate => Boolean(item));
    const synced: AthleteRow[] = [];

    for (const candidate of parsed) {
      const syncedRow = await upsertAthleteFromPlayCandidate(candidate);
      if (syncedRow) synced.push(syncedRow);
    }

    const playIds = parsed.map((item) => String(item.playnaquadraAtletaId || "").trim()).filter(Boolean);
    const localMatches = await findLocalAthletesByPlayIds(playIds);
    return dedupeAthleteRows([...synced, ...localMatches]);
  } catch (error: any) {
    logPlayLookupFailure("searchByName", {
      query: trimmedQuery,
      error: error?.message || String(error),
    });
    return [];
  }
}

async function searchPlayAthleteCandidatesByIdentity(input: AthleteIdentityLookupInput): Promise<PlayAthleteCandidate[]> {
  const queries = Array.from(
    new Set(
      [
        normalizeEmail(input.email),
        normalizePhone(input.whatsapp || input.phone),
        (() => {
          const phone = normalizePhone(input.whatsapp || input.phone);
          return phone.length >= 8 ? phone.slice(-8) : "";
        })(),
      ]
        .map((value) => String(value || "").trim())
        .filter((value) => value.length >= 2)
    )
  );

  if (queries.length === 0) return [];

  try {
    const token = await getPlayAdminToken();
    const allCandidates: PlayAthleteCandidate[] = [];

    for (const query of queries) {
      const result = await playBuscarAtletas({ token, q: query, limite: 10 });
      if (!result.res.ok || !result.data) {
        logPlayLookupFailure("searchByIdentity", {
          query,
          status: result.res.status,
          data: result.data,
        });
        continue;
      }

      const rawCandidates: any[] = Array.isArray(result.data?.atletas) ? result.data.atletas : Array.isArray(result.data) ? result.data : [];
      const parsed = rawCandidates
        .map<PlayAthleteCandidate | null>((item: any) => extractPlayAthleteCandidate(item))
        .filter((item): item is PlayAthleteCandidate => Boolean(item));

      allCandidates.push(...parsed);
    }

    const unique = new Map<string, PlayAthleteCandidate>();
    for (const candidate of allCandidates) {
      const key = String(candidate.playnaquadraAtletaId || candidate.email || candidate.nome || "").trim();
      if (!key || unique.has(key)) continue;
      unique.set(key, candidate);
    }

    return Array.from(unique.values());
  } catch (error: any) {
    logPlayLookupFailure("searchByIdentity", {
      queries,
      error: error?.message || String(error),
    });
    return [];
  }
}

async function getPlayCandidateByAthleteId(playAthleteId?: string | null): Promise<PlayAthleteCandidate | null> {
  const athleteId = String(playAthleteId || "").trim();
  if (!athleteId) return null;

  try {
    const token = await getPlayAdminToken();
    const result = await playGetAtletaById({ token, atletaId: athleteId });
    if (!result.res.ok || !result.data) {
      logPlayLookupFailure("getByAtletaId", {
        athleteId,
        status: result.res.status,
        data: result.data,
      });
      return null;
    }
    return extractPlayAthleteCandidate(result.data);
  } catch (error: any) {
    logPlayLookupFailure("getByAtletaId", {
      athleteId,
      error: error?.message || String(error),
    });
    return null;
  }
}

function scorePlayCandidateForIdentity(candidate: PlayAthleteCandidate, input: AthleteIdentityLookupInput) {
  const candidateEmail = normalizeEmail(candidate.email);
  const inputEmail = normalizeEmail(input.email);
  const candidatePhone = normalizePhone(candidate.telefone);
  const inputPhone = normalizePhone(input.whatsapp || input.phone);
  let score = 0;

  if (inputEmail && candidateEmail === inputEmail) score += 100;
  if (inputPhone && candidatePhone && candidatePhone === inputPhone) score += 100;
  if (inputPhone && candidatePhone && candidatePhone.endsWith(inputPhone.slice(-8))) score += 40;
  if (candidate.playnaquadraAtletaId?.trim()) score += 10;
  if (candidate.fotoUrl?.trim()) score += 5;

  return score;
}

async function syncAthleteFromPlayByIdentity(input: AthleteIdentityLookupInput, localMatch?: AthleteRow | null): Promise<AthleteRow | null> {
  const effectiveInput: AthleteIdentityLookupInput = {
    athleteUserId: input.athleteUserId || null,
    email: normalizeEmail(input.email || localMatch?.email || null) || null,
    phone: normalizePhone(input.phone || localMatch?.telefone || null) || null,
    whatsapp: normalizePhone(input.whatsapp || null) || null,
  };

  const exactCandidate = await getPlayCandidateByAthleteId(localMatch?.playnaquadraAtletaId);
  const candidates = [
    ...(exactCandidate ? [exactCandidate] : []),
    ...(await searchPlayAthleteCandidatesByIdentity(effectiveInput)),
  ];
  if (candidates.length === 0) return localMatch || null;

  const ranked = [...candidates].sort(
    (a, b) => scorePlayCandidateForIdentity(b, effectiveInput) - scorePlayCandidateForIdentity(a, effectiveInput)
  );
  const best = ranked[0];
  if (!best || scorePlayCandidateForIdentity(best, effectiveInput) <= 0) return localMatch || null;

  const synced = await upsertAthleteFromPlayCandidate(best);
  if (!synced) return localMatch || null;

  if (localMatch?.id && synced.id !== localMatch.id) {
    // Avoid merging two different athlete rows during chat lookup. This can
    // overwrite the logged-in athlete with data that already belongs to another
    // local user and trigger unique constraint failures on email/play IDs.
    return localMatch;
  }

  return synced;
}

function athleteNeedsProfileSync(row: AthleteRow | null | undefined) {
  if (!row) return true;
  return !row.telefone?.trim() || !row.fotoUrl?.trim() || !row.playnaquadraAtletaId?.trim();
}

async function searchPartnerCandidates(params: {
  partnerName?: string;
  partnerWhatsapp?: string;
  excludeAthleteId?: string | null;
}) {
  const partnerName = String(params.partnerName || "").trim();
  const partnerWhatsapp = normalizePhone(params.partnerWhatsapp);
  const normalizedPartnerEmail = normalizeEmail(partnerName);
  const partnerNameLooksLikeEmail = normalizedPartnerEmail.includes("@");
  const tokens = getComparableTokens(partnerName);
  const conditions = [];

  if (partnerNameLooksLikeEmail) {
    conditions.push(ilike(usuarios.email, normalizedPartnerEmail));
  } else if (partnerName) {
    const q = `%${partnerName}%`;
    conditions.push(ilike(usuarios.nome, q), ilike(usuarios.email, q));
    for (const token of tokens) {
      const tokenPattern = `%${token}%`;
      conditions.push(ilike(usuarios.nome, tokenPattern), ilike(usuarios.email, tokenPattern));
    }
  }

  if (partnerWhatsapp) {
    conditions.push(sql`regexp_replace(coalesce(${usuarios.telefone}, ''), '\\D', '', 'g') like ${`%${partnerWhatsapp}`}`);
    if (partnerWhatsapp.length >= 8) {
      conditions.push(sql`regexp_replace(coalesce(${usuarios.telefone}, ''), '\\D', '', 'g') like ${`%${partnerWhatsapp.slice(-8)}`}`);
    }
  }

  let localMatches: AthleteRow[] = [];
  if (conditions.length > 0) {
    localMatches = await db
      .select({
        id: usuarios.id,
        nome: usuarios.nome,
        email: usuarios.email,
        telefone: usuarios.telefone,
        fotoUrl: usuarios.fotoUrl,
        playnaquadraAtletaId: usuarios.playnaquadraAtletaId,
      })
      .from(usuarios)
      .where(and(eq(usuarios.perfil, "ATLETA"), or(...conditions)))
      .limit(25);
  }

  const playPriorityCandidates = partnerNameLooksLikeEmail || Boolean(partnerWhatsapp)
    ? await searchPlayAthleteCandidatesByIdentity({
        email: partnerNameLooksLikeEmail ? normalizedPartnerEmail : null,
        phone: partnerWhatsapp || null,
        whatsapp: partnerWhatsapp || null,
      })
    : [];
  const playPriorityFromIdentity = dedupeAthleteRows(
    (
      await Promise.all(
        playPriorityCandidates.map(async (candidate) => {
          const synced = await upsertAthleteFromPlayCandidate(candidate);
          return synced;
        })
      )
    ).filter((item): item is AthleteRow => Boolean(item))
  );
  const playQueries = partnerNameLooksLikeEmail
    ? []
    : Array.from(
        new Set(
          [
            partnerName,
            partnerWhatsapp,
            partnerWhatsapp.length >= 8 ? partnerWhatsapp.slice(-8) : "",
          ]
            .map((value) => String(value || "").trim())
            .filter((value) => value.length >= 2)
        )
      );
  const playPriorityFromName = dedupeAthleteRows((await Promise.all(playQueries.map((query) => searchPlayAthletesByName(query)))).flat());
  const playPriority = dedupeAthleteRows([...playPriorityFromIdentity, ...playPriorityFromName]);
  const filteredLocal = localMatches.filter((row) => row.id !== params.excludeAthleteId);
  const merged = dedupeAthleteRows(
    [...playPriority.filter((row) => row.id !== params.excludeAthleteId), ...filteredLocal]
      .filter((row) => String(row.nome || "").trim().length > 0)
      .sort((a, b) => scorePartnerCandidate(b, { partnerName, partnerWhatsapp }) - scorePartnerCandidate(a, { partnerName, partnerWhatsapp }))
  );

  return merged.slice(0, 10);
}

function isLocalRegistrationReadyCandidate(row: AthleteRow) {
  return !String(row.id || "").startsWith("play:") && Boolean(row.playnaquadraAtletaId?.trim());
}

function buildPixPayload(params: {
  chave: string;
  nome: string;
  cidade: string;
  txid: string;
  descricao?: string | null;
  valor?: string | null;
}) {
  const merchantAccountInfo = [
    tlv("00", "br.gov.bcb.pix"),
    tlv("01", params.chave.trim()),
    params.descricao ? tlv("02", params.descricao.trim()) : "",
  ].join("");

  const additionalData = tlv("05", params.txid);
  const parts = [
    tlv("00", "01"),
    tlv("26", merchantAccountInfo),
    tlv("52", "0000"),
    tlv("53", "986"),
    params.valor ? tlv("54", params.valor) : "",
    tlv("58", "BR"),
    tlv("59", onlyAsciiUpper(params.nome, 25)),
    tlv("60", onlyAsciiUpper(params.cidade, 15)),
    tlv("62", additionalData),
  ].filter(Boolean);

  const base = parts.join("") + "6304";
  return base + crc16Ccitt(base);
}

async function findAthleteByWhatsapp(whatsappRaw: string) {
  const digits = normalizePhone(whatsappRaw);
  const suffix = digits.length > 11 ? digits.slice(-11) : digits;
  if (!suffix) return { status: "invalid" as const, matches: [] as AthleteRow[] };

  const rows = await db
    .select({
      id: usuarios.id,
      nome: usuarios.nome,
      email: usuarios.email,
      telefone: usuarios.telefone,
      fotoUrl: usuarios.fotoUrl,
      playnaquadraAtletaId: usuarios.playnaquadraAtletaId,
    })
    .from(usuarios)
    .where(
      and(
        eq(usuarios.perfil, "ATLETA"),
        sql`${usuarios.telefone} is not null`,
        sql`regexp_replace(coalesce(${usuarios.telefone}, ''), '\\D', '', 'g') like ${`%${suffix}`}`
      )
    )
    .limit(10);

  const exact = rows.filter((r) => normalizePhone(r.telefone).endsWith(suffix));
  if (exact.length === 1) return { status: "found" as const, matches: exact };
  if (exact.length > 1) return { status: "ambiguous" as const, matches: exact };
  if (rows.length === 1) return { status: "found" as const, matches: rows };
  if (rows.length > 1) return { status: "ambiguous" as const, matches: rows };
  return { status: "not_found" as const, matches: [] as AthleteRow[] };
}

async function findAthleteByEmail(emailRaw: string): Promise<AthleteLookupResult> {
  const email = normalizeEmail(emailRaw);
  if (!email) return { status: "invalid", matches: [] };

  const rows = await db
    .select({
      id: usuarios.id,
      nome: usuarios.nome,
      email: usuarios.email,
      telefone: usuarios.telefone,
      fotoUrl: usuarios.fotoUrl,
      playnaquadraAtletaId: usuarios.playnaquadraAtletaId,
    })
    .from(usuarios)
    .where(and(eq(usuarios.perfil, "ATLETA"), ilike(usuarios.email, email)))
    .limit(10);

  if (rows.length === 1) return { status: "found", matches: rows };
  if (rows.length > 1) return { status: "ambiguous", matches: rows };
  return { status: "not_found", matches: [] };
}

async function findAthleteByUserId(userIdRaw: string): Promise<AthleteLookupResult> {
  const userId = String(userIdRaw || "").trim();
  if (!userId) return { status: "invalid", matches: [] };

  const rows = await db
    .select({
      id: usuarios.id,
      nome: usuarios.nome,
      email: usuarios.email,
      telefone: usuarios.telefone,
      fotoUrl: usuarios.fotoUrl,
      playnaquadraAtletaId: usuarios.playnaquadraAtletaId,
    })
    .from(usuarios)
    .where(and(eq(usuarios.id, userId), eq(usuarios.perfil, "ATLETA")))
    .limit(1);

  if (rows.length === 1) return { status: "found", matches: rows };
  return { status: "not_found", matches: [] };
}

async function findAthleteByIdentity(input: AthleteIdentityLookupInput): Promise<AthleteLookupResult> {
  let localMatch: AthleteRow | null = null;

  if (input.athleteUserId) {
    const byUserId = await findAthleteByUserId(input.athleteUserId);
    if (byUserId.status === "found") {
      localMatch = byUserId.matches[0];
    } else if (byUserId.status === "ambiguous") {
      return byUserId;
    }
  }

  if (!localMatch && input.email) {
    const byEmail = await findAthleteByEmail(input.email);
    if (byEmail.status === "found") {
      localMatch = byEmail.matches[0];
    } else if (byEmail.status === "ambiguous") {
      return byEmail;
    }
  }

  const phone = input.whatsapp || input.phone;
  if (!localMatch && phone) {
    const byPhone = await findAthleteByWhatsapp(phone);
    if (byPhone.status === "found") {
      localMatch = byPhone.matches[0];
    } else if (byPhone.status === "ambiguous") {
      return byPhone;
    }
  }

  if (localMatch) {
    const synced = await syncAthleteFromPlayByIdentity(input, localMatch);
    return synced ? { status: "found", matches: [synced] } : { status: "found", matches: [localMatch] };
  }

  const syncedFromPlay = await syncAthleteFromPlayByIdentity(input, null);
  if (syncedFromPlay) {
    return { status: "found", matches: [syncedFromPlay] };
  }

  return input.email || input.phone || input.whatsapp ? { status: "not_found", matches: [] } : { status: "invalid", matches: [] };
}

function getContextAthleteLookup(context: ToolExecutionContext) {
  return findAthleteByIdentity({
    athleteUserId: context.identity?.userId ?? null,
    email: context.identity?.email ?? null,
    phone: context.identity?.telefone ?? null,
    whatsapp: context.whatsapp || null,
  });
}

function serializeAthleteCandidates(matches: AthleteRow[]) {
  return matches.map((m) => ({
    id: m.id,
    nome: m.nome,
    email: m.email || null,
    emailMasked: maskEmail(m.email),
    telefone: m.telefone || null,
    telefoneMasked: maskPhone(m.telefone),
    whatsappSuffix: phoneSuffix(m.telefone),
  }));
}

function buildCandidateOptionsText(matches: AthleteRow[]) {
  return serializeAthleteCandidates(matches)
    .map((candidate, index) => {
      const details = [
        candidate.email ? `email: ${candidate.email}` : "",
        candidate.whatsappSuffix ? `final do WhatsApp: ${candidate.whatsappSuffix}` : "",
      ]
        .filter(Boolean)
        .join(" | ");
      return `${index + 1}. ${candidate.nome}${details ? ` (${details})` : ""}`;
    })
    .join("\n");
}

function buildPlayerProfileStatusData(player: AthleteRow) {
  const missingFields: string[] = [];
  if (!player.email?.trim()) missingFields.push("email");
  if (!player.telefone?.trim()) missingFields.push("telefone");
  if (!player.playnaquadraAtletaId?.trim()) missingFields.push("perfilPlayNaQuadra");
  if (!player.fotoUrl?.trim()) missingFields.push("foto");

  const hasPhoto = Boolean(player.fotoUrl?.trim());
  const registrationReady = missingFields.filter((item) => item !== "foto").length === 0;

  return {
    player: {
      id: player.id,
      nome: player.nome,
      email: player.email,
      telefone: player.telefone,
      playnaquadraAtletaId: player.playnaquadraAtletaId,
      fotoUrl: player.fotoUrl,
    },
    hasAccount: true,
    hasPhoto,
    registrationReady,
    missingFields,
    profileGuidance: {
      signupUrl: PLAY_SIGNUP_URL,
      profileUrl: PLAY_PROFILE_URL,
      missingPhotoAffectsCards: !hasPhoto,
      photoTip: hasPhoto
        ? "Voce ja tem foto no perfil, entao ela pode aparecer normalmente nos cards do torneio."
        : "Vale adicionar uma foto no seu perfil do Play na Quadra para ela aparecer nos cards e artes do torneio.",
    },
  };
}

async function listCategoriesForTournament(params: GetAvailableCategoriesArgs, athleteUserId?: string) {
  const tournamentId = String(params.tournamentId || "").trim();
  const tournamentSlug = String(params.tournamentSlug || "").trim();
  const tournamentQuery = String(params.tournamentQuery || "").trim();

  const filters = [];
  if (tournamentId) filters.push(eq(torneios.id, tournamentId));
  if (tournamentSlug) filters.push(eq(torneios.slug, tournamentSlug));
  if (tournamentQuery) {
    const q = `%${tournamentQuery}%`;
    filters.push(or(ilike(torneios.nome, q), ilike(torneios.slug, q)));
  }

  const whereTournament =
    filters.length > 0 ? and(inArray(torneios.status, ["ABERTO", "EM_ANDAMENTO"]), or(...filters)) : inArray(torneios.status, ["ABERTO", "EM_ANDAMENTO"]);

  const rows = await db
    .select({
      torneioId: torneios.id,
      torneioNome: torneios.nome,
      torneioSlug: torneios.slug,
      torneioDescricao: torneios.descricao,
      torneioStatus: torneios.status,
      torneioInscricaoComIa: torneios.inscricaoComIa,
      categoriaId: categorias.id,
      categoriaNome: categorias.nome,
      categoriaGenero: categorias.genero,
      categoriaValorInscricao: categorias.valorInscricao,
      categoriaVagasMaximas: categorias.vagasMaximas,
      categoriaDataHorario: categorias.dataHorario,
      categoriaPartidasGeradas: sql<number>`count(distinct ${partidas.id})`.as("categoria_partidas_geradas"),
      categoriaInscritos: sql<number>`count(distinct ${inscricoes.id}) filter (where ${inscricoes.status} in ('APROVADA', 'PENDENTE'))`.as("categoria_inscritos"),
    })
    .from(torneios)
    .leftJoin(categorias, eq(categorias.torneioId, torneios.id))
    .leftJoin(partidas, eq(partidas.categoriaId, categorias.id))
    .leftJoin(inscricoes, eq(inscricoes.categoriaId, categorias.id))
    .where(and(whereTournament, eq(torneios.inscricaoComIa, true)))
    .groupBy(torneios.id, categorias.id)
    .orderBy(desc(torneios.criadoEm));

  const categoriasJaInscritas = new Set<string>();
  const partnerByCategoryId = new Map<string, string | null>();
  if (athleteUserId) {
    const athleteInscricoes = await db
      .select({ categoriaId: inscricoes.categoriaId, equipeId: inscricoes.equipeId })
      .from(inscricoes)
      .innerJoin(equipeIntegrantes, eq(equipeIntegrantes.equipeId, inscricoes.equipeId))
      .where(eq(equipeIntegrantes.usuarioId, athleteUserId));

    for (const row of athleteInscricoes) {
      categoriasJaInscritas.add(row.categoriaId);
    }

    const teamIds = Array.from(new Set(athleteInscricoes.map((row) => row.equipeId).filter(Boolean)));
    if (teamIds.length > 0) {
      const partnerRows = await db
        .select({
          equipeId: equipeIntegrantes.equipeId,
          usuarioId: equipeIntegrantes.usuarioId,
          parceiroNome: usuarios.nome,
        })
        .from(equipeIntegrantes)
        .innerJoin(usuarios, eq(usuarios.id, equipeIntegrantes.usuarioId))
        .where(inArray(equipeIntegrantes.equipeId, teamIds));

      const partnerByTeamId = new Map<string, string>();
      for (const row of partnerRows) {
        if (row.usuarioId === athleteUserId) continue;
        if (!partnerByTeamId.has(row.equipeId)) {
          partnerByTeamId.set(row.equipeId, row.parceiroNome);
        }
      }

      for (const row of athleteInscricoes) {
        partnerByCategoryId.set(row.categoriaId, partnerByTeamId.get(row.equipeId) ?? null);
      }
    }
  }

  const tournamentMap = new Map<
    string,
    {
      id: string;
      nome: string;
      slug: string;
      descricao: string | null;
      status: string;
      categorias: Array<{
        id: string;
        nome: string;
        genero: string;
        valorInscricao: string | null;
        vagasMaximas: number | null;
        dataHorario: Date | null;
        inscritos: number;
        inscricoesAbertas: boolean;
        jaInscrito: boolean;
        parceiroNome: string | null;
      }>;
    }
  >();

  for (const r of rows) {
    const current =
      tournamentMap.get(r.torneioId) ??
      {
        id: r.torneioId,
        nome: r.torneioNome,
        slug: r.torneioSlug,
        descricao: r.torneioDescricao ?? null,
        status: r.torneioStatus,
        categorias: [],
      };

    if (!tournamentMap.has(r.torneioId)) tournamentMap.set(r.torneioId, current);

    if (r.categoriaId) {
      current.categorias.push({
        id: r.categoriaId,
        nome: r.categoriaNome ?? "",
        genero: r.categoriaGenero ?? "",
        valorInscricao: r.categoriaValorInscricao ?? null,
        vagasMaximas: r.categoriaVagasMaximas ?? null,
        dataHorario: r.categoriaDataHorario ?? null,
        inscritos: Number(r.categoriaInscritos || 0),
        inscricoesAbertas: Number(r.categoriaPartidasGeradas || 0) === 0,
        jaInscrito: categoriasJaInscritas.has(r.categoriaId),
        parceiroNome: partnerByCategoryId.get(r.categoriaId) ?? null,
      });
    }
  }

  return Array.from(tournamentMap.values());
}

export async function getAthleteRegistrationsSummaryForTournament(params: {
  tournamentId: string;
  athleteUserId?: string | null;
  email?: string | null;
  telefone?: string | null;
  whatsapp?: string | null;
}): Promise<{ athleteId: string | null; registrations: AthleteTournamentRegistrationSummary[] }> {
  const tournamentId = String(params.tournamentId || "").trim();
  if (!tournamentId) return { athleteId: null, registrations: [] };

  const lookup = await findAthleteByIdentity({
    athleteUserId: params.athleteUserId ?? null,
    email: params.email ?? null,
    phone: params.telefone ?? null,
    whatsapp: params.whatsapp ?? null,
  });
  if (lookup.status !== "found") return { athleteId: null, registrations: [] };

  const athleteId = lookup.matches[0].id;
  const rows = await db
    .select({
      categoriaId: inscricoes.categoriaId,
      categoriaNome: categorias.nome,
      equipeId: inscricoes.equipeId,
    })
    .from(inscricoes)
    .innerJoin(categorias, eq(categorias.id, inscricoes.categoriaId))
    .innerJoin(equipeIntegrantes, eq(equipeIntegrantes.equipeId, inscricoes.equipeId))
    .where(and(eq(inscricoes.torneioId, tournamentId), eq(equipeIntegrantes.usuarioId, athleteId)));

  if (rows.length === 0) return { athleteId, registrations: [] };

  const teamIds = Array.from(new Set(rows.map((row) => row.equipeId).filter(Boolean)));
  const partnerByTeamId = new Map<string, string>();
  if (teamIds.length > 0) {
    const partnerRows = await db
      .select({
        equipeId: equipeIntegrantes.equipeId,
        usuarioId: equipeIntegrantes.usuarioId,
        parceiroNome: usuarios.nome,
      })
      .from(equipeIntegrantes)
      .innerJoin(usuarios, eq(usuarios.id, equipeIntegrantes.usuarioId))
      .where(inArray(equipeIntegrantes.equipeId, teamIds));

    for (const row of partnerRows) {
      if (row.usuarioId === athleteId) continue;
      if (!partnerByTeamId.has(row.equipeId)) {
        partnerByTeamId.set(row.equipeId, row.parceiroNome);
      }
    }
  }

  const seen = new Set<string>();
  const registrations: AthleteTournamentRegistrationSummary[] = [];
  for (const row of rows) {
    if (seen.has(row.categoriaId)) continue;
    seen.add(row.categoriaId);
    registrations.push({
      categoryId: row.categoriaId,
      categoryName: String(row.categoriaNome || "").trim() || "Categoria",
      partnerName: partnerByTeamId.get(row.equipeId) ?? null,
    });
  }

  return { athleteId, registrations };
}

async function buildPixForRegistration(inscricaoId: string, athleteUserId: string) {
  const row = await db
    .select({
      torneioNome: torneios.nome,
      pixChave: torneios.pixChave,
      pixNome: torneios.pixNome,
      pixCidade: torneios.pixCidade,
      cobrancaPor: torneios.cobrancaPor,
      categoriaNome: categorias.nome,
      categoriaValorInscricao: categorias.valorInscricao,
      pago: inscricaoPagamentos.pago,
      pagamentoStatus: inscricaoPagamentos.status,
      valorDevido: inscricaoPagamentos.valorDevido,
    })
    .from(inscricoes)
    .innerJoin(torneios, eq(inscricoes.torneioId, torneios.id))
    .innerJoin(categorias, eq(inscricoes.categoriaId, categorias.id))
    .leftJoin(
      inscricaoPagamentos,
      and(eq(inscricaoPagamentos.inscricaoId, inscricoes.id), eq(inscricaoPagamentos.usuarioId, athleteUserId))
    )
    .where(eq(inscricoes.id, inscricaoId))
    .limit(1);

  const data = row[0];
  if (!data) return null;

  const pixChave = (data.pixChave || "").trim();
  const pixNome = (data.pixNome || "").trim();
  const pixCidade = (data.pixCidade || "").trim();
  if (data.cobrancaPor === "PLAY" || !pixChave || !pixNome || !pixCidade) return null;

  const status = data.pagamentoStatus ?? (Boolean(data.pago) ? "PAGO" : "PENDENTE");
  const valor = formatAmount((data.valorDevido ?? data.categoriaValorInscricao) as string | null);
  const txid = onlyAsciiUpper(`INS${inscricaoId.replace(/-/g, "").slice(0, 22)}`, 25);
  const descricao = onlyAsciiUpper(`${data.torneioNome} - ${data.categoriaNome}`, 60);

  return {
    pago: status === "PAGO",
    status,
    valor,
    payload: buildPixPayload({
      chave: pixChave,
      nome: pixNome,
      cidade: pixCidade,
      txid,
      descricao,
      valor,
    }),
  };
}

async function checkPlayerRegistration(args: CheckPlayerRegistrationArgs, context: ToolExecutionContext): Promise<ToolResult> {
  const lookup = await findAthleteByIdentity({
    athleteUserId: args.athleteUserId || context.identity?.userId || null,
    email: args.email || context.identity?.email || null,
    phone: args.telefone || context.identity?.telefone || null,
    whatsapp: args.whatsapp || context.whatsapp || null,
  });

  if (lookup.status === "invalid") {
    return {
      ok: true,
      tool: "check_player_registration",
      status: "missing_identity",
      message: "Ainda nao tenho dados suficientes para localizar seu cadastro.",
      nextAction: "solicitar_email_ou_telefone_do_atleta",
      data: {
        identityHint: {
          email: normalizeEmail(args.email || context.identity?.email || null) || null,
          telefone: normalizePhone(args.telefone || context.identity?.telefone || null) || null,
          whatsapp: normalizePhone(args.whatsapp || context.whatsapp || null) || null,
        },
        signupUrl: PLAY_SIGNUP_URL,
      },
    };
  }

  if (lookup.status === "not_found") {
    return {
      ok: true,
      tool: "check_player_registration",
      status: "not_found",
      message: "Nao encontrei um atleta cadastrado com os dados informados.",
      nextAction: "orientar_cadastro_do_atleta",
      data: {
        email: normalizeEmail(args.email || context.identity?.email || null) || null,
        telefone: normalizePhone(args.telefone || context.identity?.telefone || context.whatsapp || null) || null,
        signupUrl: PLAY_SIGNUP_URL,
      },
    };
  }

  if (lookup.status === "ambiguous") {
    return {
      ok: true,
      tool: "check_player_registration",
      status: "ambiguous",
      message: "Encontrei mais de um atleta com estes dados. Preciso de confirmacao manual.",
      nextAction: "encaminhar_para_atendimento_humano",
      data: {
        candidates: serializeAthleteCandidates(lookup.matches),
      },
    };
  }

  const player = lookup.matches[0];
  const missingFields: string[] = [];
  if (!player.email?.trim()) missingFields.push("email");
  if (!player.playnaquadraAtletaId?.trim()) missingFields.push("perfilPlayNaQuadra");

  return {
    ok: true,
    tool: "check_player_registration",
    status: missingFields.length > 0 ? "missing_data" : "registered",
    message:
      missingFields.length > 0
        ? "Atleta localizado, mas ainda faltam dados para concluir a inscricao."
        : "Atleta localizado e apto para seguir com a inscricao.",
    nextAction: missingFields.length > 0 ? "solicitar_regularizacao_cadastral" : "seguir_para_categorias",
    data: {
      email: player.email,
      telefone: player.telefone,
      player: {
        id: player.id,
        nome: player.nome,
        email: player.email,
        telefone: player.telefone,
        playnaquadraAtletaId: player.playnaquadraAtletaId,
      },
      missingFields,
    },
  };
}

async function getPlayerProfileStatus(args: GetPlayerProfileStatusArgs, context: ToolExecutionContext): Promise<ToolResult> {
  const lookup = await findAthleteByIdentity({
    athleteUserId: args.athleteUserId || context.identity?.userId || null,
    email: args.email || context.identity?.email || null,
    phone: args.telefone || context.identity?.telefone || null,
    whatsapp: args.whatsapp || context.whatsapp || null,
  });

  if (lookup.status === "invalid") {
    return {
      ok: true,
      tool: "get_player_profile_status",
      status: "missing_identity",
      message: "Ainda nao tenho dados suficientes para localizar seu cadastro.",
      nextAction: "solicitar_email_ou_telefone_do_atleta",
      data: {
        signupUrl: PLAY_SIGNUP_URL,
        profileUrl: PLAY_PROFILE_URL,
      },
    };
  }

  if (lookup.status === "not_found") {
    return {
      ok: true,
      tool: "get_player_profile_status",
      status: "not_found",
      message: "Nao encontrei cadastro de atleta com os dados informados.",
      nextAction: "orientar_cadastro_do_atleta",
      data: {
        email: normalizeEmail(args.email || context.identity?.email || null) || null,
        telefone: normalizePhone(args.telefone || context.identity?.telefone || context.whatsapp || null) || null,
        signupUrl: PLAY_SIGNUP_URL,
      },
    };
  }

  if (lookup.status === "ambiguous") {
    return {
      ok: true,
      tool: "get_player_profile_status",
      status: "ambiguous",
      message: "Encontrei mais de um atleta com estes dados. Preciso de confirmacao manual.",
      nextAction: "encaminhar_para_atendimento_humano",
      data: {
        candidates: serializeAthleteCandidates(lookup.matches),
      },
    };
  }

  const player = lookup.matches[0];
  const profileStatus = buildPlayerProfileStatusData(player);
  const cadastroPendente = profileStatus.missingFields.length > 0;
  const faltaFoto = profileStatus.missingFields.includes("foto");

  return {
    ok: true,
    tool: "get_player_profile_status",
    status: cadastroPendente ? "incomplete_profile" : "complete_profile",
    message: cadastroPendente
      ? faltaFoto
        ? "Encontrei seu cadastro, mas ainda ha ajustes pendentes no perfil, incluindo a foto."
        : "Encontrei seu cadastro, mas ainda ha ajustes pendentes no perfil."
      : "Encontrei seu cadastro e ele esta completo para seguir com a inscricao.",
    nextAction: cadastroPendente ? "orientar_ajustes_no_perfil" : "seguir_com_fluxo_normal",
    data: profileStatus,
  };
}

async function getAvailableCategories(args: GetAvailableCategoriesArgs, context: ToolExecutionContext): Promise<ToolResult> {
  const athleteLookup = await getContextAthleteLookup(context);
  const athleteId = athleteLookup.status === "found" ? athleteLookup.matches[0]?.id : undefined;
  const tournaments = await listCategoriesForTournament(
    {
      tournamentId: args.tournamentId,
      tournamentSlug: args.tournamentSlug || context.tournamentSlug || undefined,
      tournamentQuery: args.tournamentQuery || context.tournamentName || undefined,
    },
    athleteId
  );

  if (tournaments.length === 0) {
    return {
      ok: true,
      tool: "get_available_categories",
      status: "not_found",
      message: "Nao encontrei torneios abertos com este identificador.",
      nextAction: "pedir_nome_correto_do_torneio",
      data: {
        filters: {
          tournamentId: args.tournamentId || null,
          tournamentSlug: args.tournamentSlug || context.tournamentSlug || null,
          tournamentQuery: args.tournamentQuery || context.tournamentName || null,
        },
      },
    };
  }

  if (tournaments.length > 1) {
    return {
      ok: true,
      tool: "get_available_categories",
      status: "ambiguous_tournament",
      message: "Encontrei mais de um torneio parecido. Preciso que o atleta confirme qual torneio deseja.",
      nextAction: "pedir_confirmacao_do_torneio",
      data: {
        tournaments: tournaments.map((t) => ({
          id: t.id,
          nome: t.nome,
          slug: t.slug,
          status: t.status,
          totalCategorias: t.categorias.length,
        })),
      },
    };
  }

  const tournament = tournaments[0];
  const categories = tournament.categorias.map((c) => ({
    ...c,
    lotado: c.vagasMaximas !== null && c.inscritos >= c.vagasMaximas,
  }));
  const valoresValidos = categories
    .map((c) => (typeof c.valorInscricao === "string" ? c.valorInscricao.trim() : ""))
    .filter(Boolean);
  const valorUnicoPorAtleta = valoresValidos.length > 0 && new Set(valoresValidos).size === 1 ? valoresValidos[0] : null;

  return {
    ok: true,
    tool: "get_available_categories",
    status: "ok",
    message: "Categorias do torneio localizadas com sucesso.",
    nextAction: "pedir_categoria_ao_atleta",
    data: {
      tournament: {
        id: tournament.id,
        nome: tournament.nome,
        slug: tournament.slug,
        descricao: tournament.descricao,
        status: tournament.status,
      },
      feeSummary: {
        sameFeeForAllCategories: Boolean(valorUnicoPorAtleta),
        amountPerAthlete: valorUnicoPorAtleta,
      },
      categories,
      categoryContext: context.categorySlug
        ? {
            slug: context.categorySlug,
            nome: context.categoryName || null,
          }
        : null,
    },
  };
}

async function getTournamentSchedule(args: GetTournamentScheduleArgs, context: ToolExecutionContext): Promise<ToolResult> {
  const tournaments = await listCategoriesForTournament({
    tournamentId: args.tournamentId,
    tournamentSlug: args.tournamentSlug || context.tournamentSlug || undefined,
    tournamentQuery: args.tournamentQuery || context.tournamentName || undefined,
  });

  if (tournaments.length === 0) {
    return {
      ok: true,
      tool: "get_tournament_schedule",
      status: "not_found",
      message: "Nao encontrei torneios abertos com este identificador para consultar a programacao.",
      nextAction: "pedir_nome_correto_do_torneio",
      data: {
        filters: {
          tournamentId: args.tournamentId || null,
          tournamentSlug: args.tournamentSlug || context.tournamentSlug || null,
          tournamentQuery: args.tournamentQuery || context.tournamentName || null,
        },
      },
    };
  }

  if (tournaments.length > 1) {
    return {
      ok: true,
      tool: "get_tournament_schedule",
      status: "ambiguous_tournament",
      message: "Encontrei mais de um torneio parecido. Preciso que o atleta confirme qual torneio deseja para ver a programacao.",
      nextAction: "pedir_confirmacao_do_torneio",
      data: {
        tournaments: tournaments.map((t) => ({
          id: t.id,
          nome: t.nome,
          slug: t.slug,
          status: t.status,
          totalCategorias: t.categorias.length,
        })),
      },
    };
  }

  const tournament = tournaments[0];
  const categories = tournament.categorias
    .map((category) => {
      const dt = formatDateTimeParts(category.dataHorario);
      return {
        id: category.id,
        nome: category.nome,
        genero: category.genero,
        data: dt.data,
        hora: dt.hora,
        dataHorario: category.dataHorario ? category.dataHorario.toISOString() : null,
        dataHorarioTexto: dt.texto,
        sortTime: dt.sortTime,
      };
    })
    .sort((a, b) => {
      if (a.sortTime !== b.sortTime) return a.sortTime - b.sortTime;
      return a.nome.localeCompare(b.nome, "pt-BR");
    });

  const categoriesByDay = categories.reduce<Record<string, Array<Omit<(typeof categories)[number], "sortTime">>>>((acc, category) => {
    const key = category.data || "Sem data definida";
    const { sortTime: _, ...rest } = category;
    if (!acc[key]) acc[key] = [];
    acc[key].push(rest);
    return acc;
  }, {});

  return {
    ok: true,
    tool: "get_tournament_schedule",
    status: "ok",
    message: "Programacao do torneio localizada com sucesso.",
    nextAction: "informar_programacao_ao_atleta",
    data: {
      tournament: {
        id: tournament.id,
        nome: tournament.nome,
        slug: tournament.slug,
        status: tournament.status,
      },
      categories,
      categoriesByDay,
      categoryContext: context.categorySlug
        ? {
            slug: context.categorySlug,
            nome: context.categoryName || null,
          }
        : null,
    },
  };
}

async function validatePartner(args: ValidatePartnerArgs, context: ToolExecutionContext): Promise<ToolResult> {
  const partnerId = String(args.partnerId || "").trim();
  const partnerName = String(args.partnerName || "").trim();
  const partnerWhatsapp = normalizePhone(args.partnerWhatsapp);
  const athleteLookup = await getContextAthleteLookup(context);
  const athleteId = athleteLookup.status === "found" ? athleteLookup.matches[0]?.id : null;
  const athleteKnownNames = [
    context.identity?.nome || null,
    context.contactName || null,
    athleteLookup.status === "found" ? athleteLookup.matches[0]?.nome || null : null,
  ]
    .map((value) => String(value || "").trim())
    .filter(Boolean);

  if (!partnerId && !partnerName && !partnerWhatsapp) {
    return {
      ok: false,
      tool: "validate_partner",
      status: "invalid_input",
      message: "E necessario informar ao menos o nome ou o WhatsApp do parceiro.",
      nextAction: "solicitar_nome_ou_whatsapp_do_parceiro",
      data: {},
    };
  }

  if (partnerId) {
    const exactPartner = !partnerId.startsWith("play:") ? await getAthleteRowByUserId(partnerId) : null;
    if (exactPartner && exactPartner.id !== athleteId) {
      if (isLocalRegistrationReadyCandidate(exactPartner)) {
        return {
          ok: true,
          tool: "validate_partner",
          status: "valid",
          message: "Parceiro validado com sucesso.",
          nextAction: "seguir_para_confirmacao_da_inscricao",
          data: {
            partner: {
              id: exactPartner.id,
              nome: exactPartner.nome,
              email: exactPartner.email,
              telefone: exactPartner.telefone,
              fotoUrl: exactPartner.fotoUrl,
              playnaquadraAtletaId: exactPartner.playnaquadraAtletaId,
            },
          },
        };
      }

      return {
        ok: true,
        tool: "validate_partner",
        status: "found_without_profile",
        message: "Encontrei o parceiro no sistema. Confirme com o atleta se esta e a pessoa correta e explique que o cadastro dele ainda nao esta pronto para inscricao.",
        nextAction: "confirmar_parceiro_e_orientar_ajustes_no_cadastro",
        data: {
          partner: {
            id: exactPartner.id,
            nome: exactPartner.nome,
            email: exactPartner.email,
            telefone: exactPartner.telefone,
            fotoUrl: exactPartner.fotoUrl,
            playnaquadraAtletaId: exactPartner.playnaquadraAtletaId,
          },
          candidates: serializeAthleteCandidates([exactPartner]),
          candidateOptionsText: buildCandidateOptionsText([exactPartner]),
          missingFields: ["perfilPlayNaQuadra"],
          partnerProfileUrl: PLAY_PROFILE_URL,
        },
      };
    }
  }

  if (partnerName && !partnerWhatsapp) {
    const normalizedPartnerName = normalizeComparableText(partnerName);
    const partnerFirstToken = getFirstComparableToken(partnerName);
    const seemsToBeAthleteName = athleteKnownNames.some((athleteName) => {
      const normalizedAthleteName = normalizeComparableText(athleteName);
      const athleteFirstToken = getFirstComparableToken(athleteName);
      return (
        normalizedPartnerName === normalizedAthleteName ||
        (partnerFirstToken && athleteFirstToken && partnerFirstToken === athleteFirstToken)
      );
    });

    if (seemsToBeAthleteName) {
      return {
        ok: true,
        tool: "validate_partner",
        status: "partner_not_informed",
        message: "Ainda nao recebi o nome do parceiro. O nome informado parece ser o nome do proprio atleta.",
        nextAction: "solicitar_nome_completo_ou_whatsapp_do_parceiro",
        data: {
          athleteName: athleteKnownNames[0] || null,
          providedName: partnerName,
        },
      };
    }
  }

  const filtered = await searchPartnerCandidates({
    partnerName,
    partnerWhatsapp,
    excludeAthleteId: athleteId,
  });
  const readyForRegistration = filtered.filter((row) => isLocalRegistrationReadyCandidate(row));
  if (filtered.length === 0) {
    return {
      ok: true,
      tool: "validate_partner",
      status: "not_found",
      message: "Parceiro nao encontrado no sistema.",
      nextAction: "orientar_cadastro_do_parceiro",
      data: {
        partnerName: partnerName || null,
        partnerWhatsapp: partnerWhatsapp || null,
        partnerSignupUrl: PLAY_SIGNUP_URL,
      },
    };
  }

  if (readyForRegistration.length > 1) {
    const candidateOptionsText = buildCandidateOptionsText(filtered);
    return {
      ok: true,
      tool: "validate_partner",
      status: "ambiguous",
      message: "Encontrei mais de um parceiro possivel. Liste as opcoes encontradas e peca para o atleta escolher uma delas.",
      nextAction: "listar_opcoes_do_parceiro_e_pedir_confirmacao",
      data: {
        candidates: serializeAthleteCandidates(filtered),
        candidateOptionsText,
      },
    };
  }

  if (readyForRegistration.length === 0) {
    if (filtered.length === 1) {
      const partner = filtered[0];
      if (String(partner.id).startsWith("play:")) {
        return {
          ok: true,
          tool: "validate_partner",
          status: "found_on_play_only",
          message: "Encontrei um atleta com esse nome no Play na Quadra. Confirme com o atleta se esta e a pessoa correta antes de pedir mais dados.",
          nextAction: "confirmar_parceiro_encontrado_no_play",
          data: {
            partner: {
              id: null,
              nome: partner.nome,
              email: partner.email,
              telefone: partner.telefone,
              fotoUrl: partner.fotoUrl,
              playnaquadraAtletaId: partner.playnaquadraAtletaId,
            },
            candidates: serializeAthleteCandidates(filtered),
            candidateOptionsText: buildCandidateOptionsText(filtered),
            partnerSignupUrl: PLAY_SIGNUP_URL,
          },
        };
      }

      return {
        ok: true,
        tool: "validate_partner",
        status: "found_without_profile",
        message: "Encontrei o parceiro no sistema. Confirme com o atleta se esta e a pessoa correta e explique que o cadastro dele ainda nao esta pronto para inscricao.",
        nextAction: "confirmar_parceiro_e_orientar_ajustes_no_cadastro",
        data: {
          partner: {
            id: partner.id,
            nome: partner.nome,
            email: partner.email,
            telefone: partner.telefone,
            fotoUrl: partner.fotoUrl,
            playnaquadraAtletaId: partner.playnaquadraAtletaId,
          },
          candidates: serializeAthleteCandidates(filtered),
          candidateOptionsText: buildCandidateOptionsText(filtered),
          missingFields: ["perfilPlayNaQuadra"],
          partnerProfileUrl: PLAY_PROFILE_URL,
        },
      };
    }

    return {
      ok: true,
      tool: "validate_partner",
      status: "ambiguous",
      message: "Encontrei mais de um parceiro com esse nome, mas nenhum deles esta com o perfil pronto para inscricao. Liste as opcoes para o atleta confirmar.",
      nextAction: "listar_opcoes_do_parceiro_e_pedir_confirmacao",
      data: {
        candidates: serializeAthleteCandidates(filtered),
        candidateOptionsText: buildCandidateOptionsText(filtered),
      },
    };
  }

  const partner = readyForRegistration[0];
  return {
    ok: true,
    tool: "validate_partner",
    status: "valid",
    message: "Parceiro validado com sucesso.",
    nextAction: "seguir_para_confirmacao_da_inscricao",
    data: {
      partner: {
        id: partner.id,
        nome: partner.nome,
        email: partner.email,
        telefone: partner.telefone,
        fotoUrl: partner.fotoUrl,
        playnaquadraAtletaId: partner.playnaquadraAtletaId,
      },
    },
  };
}

async function createTournamentRegistration(args: CreateTournamentRegistrationArgs, context: ToolExecutionContext): Promise<ToolResult> {
  const athleteLookup = await findAthleteByIdentity({
    athleteUserId: args.athleteUserId || context.identity?.userId || null,
    email: args.athleteEmail || context.identity?.email || null,
    phone: args.athletePhone || context.identity?.telefone || null,
    whatsapp: args.athleteWhatsapp || context.whatsapp || null,
  });
  if (athleteLookup.status !== "found") {
    return {
      ok: false,
      tool: "create_tournament_registration",
      status: "athlete_not_found",
      message: "Nao foi possivel localizar o atleta solicitante com os dados informados.",
      nextAction: "validar_cadastro_do_atleta",
      data: {
        athleteUserId: args.athleteUserId || context.identity?.userId || null,
        athleteEmail: normalizeEmail(args.athleteEmail || context.identity?.email || null) || null,
        athletePhone: normalizePhone(args.athletePhone || context.identity?.telefone || context.whatsapp || null) || null,
      },
    };
  }

  const athlete = athleteLookup.matches[0];
  const partnerRows = await db
    .select({
      id: usuarios.id,
      nome: usuarios.nome,
      email: usuarios.email,
      telefone: usuarios.telefone,
      playnaquadraAtletaId: usuarios.playnaquadraAtletaId,
      fotoUrl: usuarios.fotoUrl,
    })
    .from(usuarios)
    .where(and(eq(usuarios.id, args.partnerId), eq(usuarios.perfil, "ATLETA")))
    .limit(1);

  const partner = partnerRows[0];
  if (!partner || !partner.playnaquadraAtletaId?.trim()) {
    return {
      ok: false,
      tool: "create_tournament_registration",
      status: "partner_invalid",
      message: "O parceiro informado nao e valido para inscricao.",
      nextAction: "validar_parceiro_novamente",
      data: {
        partnerId: args.partnerId,
      },
    };
  }

  const catRows = await db
    .select({
      id: categorias.id,
      nome: categorias.nome,
      torneioId: categorias.torneioId,
      torneioNome: torneios.nome,
      torneioStatus: torneios.status,
      torneioInscricaoComIa: torneios.inscricaoComIa,
    })
    .from(categorias)
    .innerJoin(torneios, eq(categorias.torneioId, torneios.id))
    .where(and(eq(categorias.id, args.categoryId), eq(torneios.id, args.tournamentId)))
    .limit(1);

  const categoria = catRows[0];
  if (!categoria) {
    return {
      ok: false,
      tool: "create_tournament_registration",
      status: "category_not_found",
      message: "Categoria ou torneio nao encontrados para esta inscricao.",
      nextAction: "revalidar_torneio_e_categoria",
      data: {
        tournamentId: args.tournamentId,
        categoryId: args.categoryId,
      },
    };
  }

  if (categoria.torneioStatus !== "ABERTO") {
    return {
      ok: false,
      tool: "create_tournament_registration",
      status: "tournament_closed",
      message: "As inscricoes nao estao abertas para este torneio.",
      nextAction: "informar_torneio_fechado",
      data: {
        tournamentId: args.tournamentId,
        tournamentName: categoria.torneioNome,
        tournamentStatus: categoria.torneioStatus,
      },
    };
  }

  if (!categoria.torneioInscricaoComIa) {
    return {
      ok: false,
      tool: "create_tournament_registration",
      status: "ai_registration_disabled",
      message:
        context.channel === "webchat"
          ? "O atendimento virtual de inscricao nao esta habilitado para este torneio."
          : "A inscricao via WhatsApp com IA nao esta habilitada para este torneio.",
      nextAction: "informar_canal_alternativo_de_inscricao",
      data: {
        tournamentId: args.tournamentId,
        tournamentName: categoria.torneioNome,
        categoryId: args.categoryId,
        categoryName: categoria.nome,
      },
    };
  }

  const partidasExistentes = await db
    .select({ id: partidas.id })
    .from(partidas)
    .where(eq(partidas.categoriaId, args.categoryId))
    .limit(1);
  if (partidasExistentes.length > 0) {
    return {
      ok: false,
      tool: "create_tournament_registration",
      status: "category_closed",
      message: "As inscricoes desta categoria ja foram encerradas porque os jogos ja foram gerados.",
      nextAction: "informar_categoria_encerrada",
      data: {
        categoryId: args.categoryId,
        categoryName: categoria.nome,
        tournamentId: args.tournamentId,
        tournamentName: categoria.torneioNome,
      },
    };
  }

  try {
    const inscricao = await inscricoesService.criar({
      torneioId: args.tournamentId,
      categoriaId: args.categoryId,
      equipeNome: (args.teamName || "").trim() || undefined,
      atletaA: {
        nome: athlete.nome,
        email: athlete.email,
        telefone: athlete.telefone ?? undefined,
        playnaquadraAtletaId: athlete.playnaquadraAtletaId ?? null,
        fotoUrl: athlete.fotoUrl ?? null,
      },
      atletaB: {
        nome: partner.nome,
        email: partner.email,
        telefone: partner.telefone ?? undefined,
        playnaquadraAtletaId: partner.playnaquadraAtletaId ?? null,
        fotoUrl: partner.fotoUrl ?? null,
      },
      status: "PENDENTE",
      peloAtleta: true,
    });
    await avisarNovaInscricao(inscricao);
    if (inscricao.vagaPrazo || inscricao.status === "FILA_ESPERA") {
      const naFila = inscricao.status === "FILA_ESPERA";
      return {
        ok: true,
        tool: "create_tournament_registration",
        status: naFila ? "waiting_list" : "reserved",
        message: naFila
          ? "Categoria cheia: a dupla entrou na lista de espera. Nao precisa pagar nada agora; se abrir vaga, os dois recebem aviso."
          : `Vaga reservada. Um dos dois precisa pagar ate ${textoDoPrazo(inscricao.vagaPrazo!)} para garantir. Depois disso a dupla continua inscrita, mas perde a vaga se a categoria encher e outra dupla estiver esperando. Pagamento em ${getAppAtletaUrl()}/app/atleta/torneios/${args.tournamentId}/pagar`,
        nextAction: naFila ? "informar_lista_de_espera" : "informar_prazo_e_link_de_pagamento",
        data: { registrationId: inscricao.id, tournamentId: args.tournamentId, tournamentName: categoria.torneioNome, categoryId: args.categoryId, categoryName: categoria.nome },
      };
    }

    const pix = await buildPixForRegistration(inscricao.id, athlete.id);
    return {
      ok: true,
      tool: "create_tournament_registration",
      status: "created",
      message: pix ? "Inscricao criada com sucesso e Pix gerado." : "Inscricao criada com sucesso.",
      nextAction: pix ? "informar_pix_e_status_ao_atleta" : "informar_status_da_inscricao",
      data: {
        registrationId: inscricao.id,
        tournamentId: args.tournamentId,
        tournamentName: categoria.torneioNome,
        categoryId: args.categoryId,
        categoryName: categoria.nome,
        athlete: {
          id: athlete.id,
          nome: athlete.nome,
          email: athlete.email,
          telefone: athlete.telefone,
        },
        partner: {
          id: partner.id,
          nome: partner.nome,
          email: partner.email,
          telefone: partner.telefone,
          playnaquadraAtletaId: partner.playnaquadraAtletaId,
        },
        teamName: (args.teamName || "").trim() || null,
        pix,
      },
    };
  } catch (e: any) {
    return {
      ok: false,
      tool: "create_tournament_registration",
      status: "error",
      message: e?.message || "Falha ao criar inscricao",
      nextAction: "informar_falha_na_inscricao",
      data: {
        tournamentId: args.tournamentId,
        tournamentName: categoria.torneioNome,
        categoryId: args.categoryId,
        categoryName: categoria.nome,
        partnerId: args.partnerId,
        errorDetail: e?.message || "Falha ao criar inscricao",
      },
    };
  }
}

const CAMPOS_DE_CONTATO = /^(email|telefone|whatsapp|whatsappSuffix|telefoneMasked|athleteEmail|athletePhone|partnerWhatsapp|identityHint|playnaquadraAtletaId)$/;

/**
 * O chat do site e aberto e a identidade e so digitada: nenhum contato de atleta pode chegar ao navegador nem ao
 * modelo. Sobra o email mascarado, para diferenciar homonimos; a escolha e feita pelo numero da opcao (id).
 */
export function ocultarContatos(valor: unknown, campo = ""): unknown {
  if (campo === "pix") return valor; // chave Pix da organizacao: publica, e o copia e cola nao pode mudar
  if (CAMPOS_DE_CONTATO.test(campo)) return null;
  if (typeof valor === "string") {
    return valor
      .replace(/([A-Z0-9._%+-]{1,2})[A-Z0-9._%+-]*@([A-Z0-9.-]+\.[A-Z]{2,})/gi, "$1***@$2")
      .replace(/ \(final do WhatsApp: \d+\)| \| final do WhatsApp: \d+/g, "");
  }
  if (Array.isArray(valor)) return valor.map((item) => ocultarContatos(item));
  if (valor && typeof valor === "object" && !(valor instanceof Date)) {
    return Object.fromEntries(Object.entries(valor).map(([chave, item]) => [chave, ocultarContatos(item, chave)]));
  }
  return valor;
}

export async function executeAiTool(name: string, rawArgs: string, context: ToolExecutionContext): Promise<ToolResult> {
  const result = await executarFerramenta(name, rawArgs, context);
  return context.channel === "webchat" ? (ocultarContatos(result) as ToolResult) : result;
}

async function executarFerramenta(name: string, rawArgs: string, context: ToolExecutionContext): Promise<ToolResult> {
  switch (name as AiToolName) {
    case "check_player_registration":
      return await checkPlayerRegistration(parseArgs<CheckPlayerRegistrationArgs>(rawArgs), context);
    case "get_player_profile_status":
      return await getPlayerProfileStatus(parseArgs<GetPlayerProfileStatusArgs>(rawArgs), context);
    case "get_available_categories":
      return await getAvailableCategories(parseArgs<GetAvailableCategoriesArgs>(rawArgs), context);
    case "get_tournament_schedule":
      return await getTournamentSchedule(parseArgs<GetTournamentScheduleArgs>(rawArgs), context);
    case "validate_partner":
      return await validatePartner(parseArgs<ValidatePartnerArgs>(rawArgs), context);
    case "create_tournament_registration":
      return await createTournamentRegistration(parseArgs<CreateTournamentRegistrationArgs>(rawArgs), context);
    default:
      return {
        ok: false,
        tool: "check_player_registration",
        status: "unknown_tool",
        message: `Tool nao suportada: ${name}`,
        data: { requestedTool: name },
      };
  }
}
