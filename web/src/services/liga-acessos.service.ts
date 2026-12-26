import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";

const TIPOS = ["VISITA", "INSCREVER", "DETALHES"];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ROBO = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|monitor|curl|wget|python|axios|node/i;

export type ResumoAcessos = {
  visitas: number;
  visitantes: number;
  tocaram: number;
  celular: number;
  /** duplas inscritas no periodo em todas as etapas, por qualquer caminho */
  inscricoes: number;
  porDia: { dia: string; visitas: number; visitantes: number }[];
  origens: { nome: string; link: boolean; visitantes: number; tocaram: number }[];
  etapas: { id: string; nivel: string | null; local: string; tocaram: number; detalhes: number; inscricoes: number }[];
  /** primeiro dia com contagem */
  desde: string | null;
};

const texto = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** "Story Vision" → "story-vision": o que vem no endereco e livre, e so letras, numeros e hifen sao guardados. */
export function marcaDoLink(v: unknown) {
  const s = texto(v, 120)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40)
    .replace(/^-+|-+$/g, "");
  return s || null;
}

/** O Instagram e o Facebook abrem a pagina no navegador deles; o WhatsApp quase nunca diz de onde a pessoa veio. */
function origemDaVisita(veioDe: string, navegador: string) {
  let site = "";
  try {
    site = new URL(veioDe).hostname.replace(/^www\./, "");
  } catch {}
  if (/instagram/i.test(navegador) || /(^|\.)instagram\./.test(site)) return "Instagram";
  if (/whatsapp/i.test(navegador) || /whatsapp/.test(site)) return "WhatsApp";
  if (/FBAN|FBAV/.test(navegador) || /(^|\.)facebook\./.test(site)) return "Facebook";
  if (!site) return "Direto";
  if (/(^|\.)google\./.test(site) || /quicksearchbox/.test(site)) return "Google";
  if (site.endsWith("playnaquadra.com.br")) return "Play Na Quadra";
  return site.slice(0, 60);
}

/**
 * Guarda a visita ou o toque num botao. O visitante e um codigo feito do endereco de internet e do navegador, com a chave
 * do servidor e o dia: serve para nao contar em dobro no mesmo dia e nao permite saber quem e. Nada fica no aparelho.
 * A mesma acao do mesmo visitante em 30 minutos conta uma vez.
 */
export async function registrarAcesso(
  slug: string,
  corpo: { tipo?: unknown; etapaId?: unknown; link?: unknown; veioDe?: unknown },
  quem: { ip: string; navegador: string },
) {
  const tipo = texto(corpo.tipo, 20);
  if (!TIPOS.includes(tipo) || !quem.navegador || ROBO.test(quem.navegador)) return;
  const etapaId = tipo !== "VISITA" && typeof corpo.etapaId === "string" && UUID.test(corpo.etapaId) ? corpo.etapaId : null;
  const dia = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const visitante = createHmac("sha256", process.env.JWT_SECRET || "dev-secret-123")
    .update(`acesso-liga|${dia}|${quem.ip}|${quem.navegador}`)
    .digest("hex")
    .slice(0, 24);
  const origem = origemDaVisita(texto(corpo.veioDe, 1000), quem.navegador);
  const celular = /mobi|android|iphone|ipad/i.test(quem.navegador);

  await db.execute(sql`
    insert into liga_acessos (liga_id, etapa_id, tipo, visitante, origem, link, celular)
    select l.id, e.id, ${tipo}, ${visitante}, ${origem}, ${marcaDoLink(corpo.link)}, ${celular}
    from ligas l
    left join (
      select le.id, lt.liga_id from liga_etapas le join liga_temporadas lt on lt.id = le.temporada_id
    ) e on e.liga_id = l.id and e.id = ${etapaId}::uuid
    where l.slug = ${slug}
      and not exists (
        select 1 from liga_acessos a
        where a.liga_id = l.id and a.visitante = ${visitante} and a.tipo = ${tipo}
          and a.etapa_id is not distinct from e.id and a.criado_em > now() - interval '30 minutes'
      )`);
}

/** Numeros da pagina no periodo: hoje (1), ultimos 7 ou 30 dias (com hoje) ou desde o inicio (null). */
export async function resumoAcessos(ligaId: string, dias: number | null): Promise<ResumoAcessos> {
  const hoje = sql`(now() at time zone 'America/Sao_Paulo')::date`;
  const inicio = dias ? sql`${hoje} - ${dias - 1}::int` : sql`date '2000-01-01'`;
  const dia = sql`(a.criado_em at time zone 'America/Sao_Paulo')::date`;
  const doPeriodo = sql`from liga_acessos a where a.liga_id = ${ligaId}::uuid and ${dia} >= ${inicio}`;

  const [totais, porDia, origens, etapas] = await Promise.all([
    db.execute(sql`
      select count(*) filter (where tipo = 'VISITA')::int as visitas,
        count(distinct visitante) filter (where tipo = 'VISITA')::int as visitantes,
        count(distinct visitante) filter (where tipo = 'INSCREVER')::int as tocaram,
        count(distinct visitante) filter (where tipo = 'VISITA' and celular)::int as celular,
        (select min((criado_em at time zone 'America/Sao_Paulo')::date)::text from liga_acessos where liga_id = ${ligaId}::uuid) as desde
      ${doPeriodo}`),
    db.execute(sql`
      select ${dia}::text as dia, count(*)::int as visitas, count(distinct visitante)::int as visitantes
      ${doPeriodo} and a.tipo = 'VISITA' group by 1 order by 1`),
    db.execute(sql`
      select coalesce(link, origem) as nome, link is not null as link,
        count(distinct visitante) filter (where tipo = 'VISITA')::int as visitantes,
        count(distinct visitante) filter (where tipo = 'INSCREVER')::int as tocaram
      ${doPeriodo} group by 1, 2 order by 3 desc, 4 desc, 1`),
    // data_inscricao e gravada em UTC
    db.execute(sql`
      select e.id, e.nivel, t.local, t.status, t.oculto,
        (select count(distinct a.visitante) ${doPeriodo} and a.etapa_id = e.id and a.tipo = 'INSCREVER')::int as tocaram,
        (select count(distinct a.visitante) ${doPeriodo} and a.etapa_id = e.id and a.tipo = 'DETALHES')::int as detalhes,
        (select count(*) from inscricoes i where i.torneio_id = t.id and i.status <> 'RECUSADA'
          and (i.data_inscricao at time zone 'UTC' at time zone 'America/Sao_Paulo')::date >= ${inicio})::int as inscricoes
      from liga_etapas e
      join liga_temporadas lt on lt.id = e.temporada_id
      join torneios t on t.id = e.torneio_id
      where lt.liga_id = ${ligaId}::uuid
      order by t.data_inicio, e.nivel`),
  ]);

  const linhas = etapas as unknown as (ResumoAcessos["etapas"][number] & { status: string; oculto: boolean })[];
  const t = totais[0] as unknown as Omit<ResumoAcessos, "inscricoes" | "porDia" | "origens" | "etapas">;
  return {
    ...t,
    inscricoes: linhas.reduce((s, e) => s + e.inscricoes, 0),
    porDia: porDia as unknown as ResumoAcessos["porDia"],
    origens: origens as unknown as ResumoAcessos["origens"],
    etapas: linhas
      .filter((e) => (!e.oculto && e.status !== "RASCUNHO") || e.tocaram || e.detalhes || e.inscricoes)
      .map(({ status: _s, oculto: _o, ...e }) => e),
  };
}
