import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Calendar, MapPin, Search, Trophy } from "lucide-react";
import { LigasDestaque } from "@/components/publico/ligas-destaque";
import { getAppAtletaUrl } from "@/lib/app-atleta-url";
import { mesAno } from "@/lib/etapas-liga";
import { cn, formatarDataOnly } from "@/lib/utils";
import { torneioResultadosService, type PodioCategoria } from "@/services/torneio-resultados.service";
import { listarTorneiosPublicos, type SituacaoTorneio, type TorneioPublico } from "@/services/torneios-publicos.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Torneios | Play Na Quadra",
  description: "Torneios com inscrições abertas, em andamento e resultados.",
};

const SITUACOES: { id: SituacaoTorneio; param: string; titulo: string; ponto: string }[] = [
  { id: "INSCRICOES", param: "inscricoes", titulo: "Inscrições abertas", ponto: "bg-green-600" },
  { id: "ANDAMENTO", param: "andamento", titulo: "Em andamento", ponto: "bg-blue-600" },
  { id: "EM_BREVE", param: "em-breve", titulo: "Em breve", ponto: "bg-amber-500" },
  { id: "ENCERRADO", param: "encerrados", titulo: "Encerrados", ponto: "bg-slate-400" },
];

/** Encerrados na visao geral; o restante fica no filtro. */
const ENCERRADOS_NA_CAPA = 6;

type Filtros = { q?: string; situacao?: string; esporte?: string };

function url(f: Filtros) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `/torneios?${s}` : "/torneios";
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const texto = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function quando(t: TorneioPublico) {
  if (t.semData) return `${mesAno(t.dataInicio)}, dia a definir`;
  if (t.prorrogado) return `Desde ${formatarDataOnly(t.dataInicio)}`;
  if (t.dataFim <= t.dataInicio) return formatarDataOnly(t.dataInicio);
  return `${formatarDataOnly(t.dataInicio)} a ${formatarDataOnly(t.dataFim)}`;
}

function Capa({ torneio, className }: { torneio: TorneioPublico; className?: string }) {
  return (
    <div className={cn("shrink-0 overflow-hidden bg-slate-100", className)}>
      {torneio.bannerUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={torneio.bannerUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full w-full items-center justify-center text-slate-400">
          <Trophy className="h-1/3 max-h-10 w-1/3" />
        </span>
      )}
    </div>
  );
}

function DataELocal({ torneio }: { torneio: TorneioPublico }) {
  return (
    <div className="space-y-1 text-sm text-slate-600">
      <p className="flex items-start gap-2">
        <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
        {quando(torneio)}
      </p>
      <p className="flex items-start gap-2">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
        <span className="line-clamp-1">{torneio.local}</span>
      </p>
    </div>
  );
}

function CardInscricoes({ torneio, hrefApp }: { torneio: TorneioPublico; hrefApp: string }) {
  const lotado = torneio.vagas === 0;
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <Capa torneio={torneio} className="aspect-video w-full" />
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div>
          {torneio.esporte && <p className="text-sm text-slate-500">{torneio.esporte}</p>}
          <h3 className="line-clamp-2 text-lg font-bold leading-snug text-[#0c2340]">{torneio.nome}</h3>
        </div>
        <DataELocal torneio={torneio} />
        <p className="text-sm text-slate-600">
          {plural(torneio.categorias, "categoria", "categorias")}
          {torneio.vagas !== null && (
            <>
              {" · "}
              <span className={cn("font-semibold", lotado ? "text-amber-800" : "text-green-800")}>
                {lotado ? "Vagas preenchidas" : plural(torneio.vagas, "vaga disponível", "vagas disponíveis")}
              </span>
            </>
          )}
        </p>
        <div className="mt-auto flex flex-wrap gap-2 pt-1">
          {(!lotado || torneio.listaEspera) && (
            <a
              href={hrefApp}
              className="inline-flex h-10 items-center rounded-lg bg-[#c2410c] px-4 text-sm font-semibold text-white hover:bg-[#9a3412]"
            >
              {lotado ? "Entrar na lista de espera" : "Fazer inscrição"}
            </a>
          )}
          <Link
            href={`/torneios/${torneio.slug}`}
            className="inline-flex h-10 items-center rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Ver detalhes
          </Link>
        </div>
      </div>
    </article>
  );
}

/** Em andamento e em breve: o card inteiro abre o torneio. */
function CardLinha({ torneio }: { torneio: TorneioPublico }) {
  const andamento = torneio.situacao === "ANDAMENTO";
  return (
    <Link
      href={`/torneios/${torneio.slug}`}
      className="group flex gap-4 rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-400"
    >
      <Capa torneio={torneio} className="h-24 w-24 rounded-xl sm:h-28 sm:w-28" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div>
          {torneio.esporte && <p className="text-sm text-slate-500">{torneio.esporte}</p>}
          <h3 className="line-clamp-2 font-bold leading-snug text-[#0c2340]">{torneio.nome}</h3>
        </div>
        <DataELocal torneio={torneio} />
        <p className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
          <span className="text-slate-600">
            {andamento && torneio.jogosDisputados > 0
              ? plural(torneio.jogosDisputados, "jogo disputado", "jogos disputados")
              : plural(torneio.categorias, "categoria", "categorias")}
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-[#c2410c]">
            {andamento ? "Acompanhar" : "Ver detalhes"}
            <ArrowRight className="h-4 w-4" />
          </span>
        </p>
      </div>
    </Link>
  );
}

function LinhaEncerrado({ torneio, podios }: { torneio: TorneioPublico; podios: PodioCategoria[] }) {
  return (
    <li>
      <Link
        href={`/torneios/${torneio.slug}`}
        className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-2 p-4 transition-colors hover:bg-slate-50 md:grid-cols-[6rem_minmax(0,3fr)_minmax(0,2fr)_1.25rem]"
      >
        <Capa torneio={torneio} className="h-14 w-14 rounded-lg md:h-[3.375rem] md:w-24" />
        <div className="min-w-0">
          <h3 className="line-clamp-2 font-semibold leading-snug text-[#0c2340]">{torneio.nome}</h3>
          <p className="text-sm text-slate-600">
            {quando(torneio)} · {torneio.local}
          </p>
        </div>
        <div className="col-start-2 min-w-0 text-sm md:col-start-auto">
          {torneio.cancelado ? (
            <span className="font-semibold text-red-700">Cancelado</span>
          ) : podios.length > 0 ? (
            <div className="flex items-start gap-2">
              <Trophy className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900">{podios[0].campeaoNome}</p>
                <p className="truncate text-slate-600">
                  {podios[0].categoriaNome}
                  {podios.length > 1 && ` e mais ${plural(podios.length - 1, "categoria", "categorias")}`}
                </p>
              </div>
            </div>
          ) : null}
        </div>
        <ArrowRight className="hidden h-5 w-5 text-slate-400 md:block" />
      </Link>
    </li>
  );
}

function Filtro({ href, ativo, children }: { href: string; ativo: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={ativo ? "page" : undefined}
      className={cn(
        "inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border px-3.5 text-sm font-semibold transition-colors",
        ativo ? "border-[#0c2340] bg-[#0c2340] text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
      )}
    >
      {children}
    </Link>
  );
}

export default async function TorneiosPage({
  searchParams,
}: {
  searchParams: Promise<Record<keyof Filtros, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const q = texto(params.q);
  const todos = await listarTorneiosPublicos();
  const esportes = [...new Set(todos.flatMap((t) => t.esporte ?? []))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const esporte = esportes.find((e) => e === texto(params.esporte));
  const situacao = SITUACOES.find((s) => s.param === texto(params.situacao));
  const filtros: Filtros = { q, situacao: situacao?.param, esporte };

  const busca = semAcento(q);
  const achados = todos.filter(
    (t) => (!esporte || t.esporte === esporte) && (!busca || semAcento(`${t.nome} ${t.local}`).includes(busca))
  );
  const quantos = (id: SituacaoTorneio) => achados.filter((t) => t.situacao === id).length;

  const secoes = SITUACOES.filter((s) => !situacao || s.id === situacao.id).map((s) => {
    const lista = achados.filter((t) => t.situacao === s.id);
    const resumir = s.id === "ENCERRADO" && !situacao && !q && lista.length > ENCERRADOS_NA_CAPA;
    return { ...s, total: lista.length, resumir, lista: resumir ? lista.slice(0, ENCERRADOS_NA_CAPA) : lista };
  });
  // "nada aberto agora" responde a duvida de quem chega; as outras situacoes vazias so somem
  const visiveis = secoes.filter((s) => s.total > 0 || (s.id === "INSCRICOES" && !q && !situacao));

  const encerrados = visiveis.find((s) => s.id === "ENCERRADO")?.lista ?? [];
  const podios = await torneioResultadosService.listarPodiosPorTorneioIds(encerrados.map((t) => t.id));
  const hrefApp = getAppAtletaUrl();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="container mx-auto space-y-8 px-4 py-8 md:px-6 md:py-10">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-[#0c2340]">Torneios</h1>
            <p className="mt-1 text-slate-600">Inscreva-se, acompanhe os jogos e veja os resultados.</p>
          </div>
          <form action="/torneios" className="relative w-full md:w-80">
            {situacao && <input type="hidden" name="situacao" value={situacao.param} />}
            {esporte && <input type="hidden" name="esporte" value={esporte} />}
            <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-slate-400" />
            <input
              key={q}
              type="search"
              name="q"
              defaultValue={q}
              aria-label="Buscar por nome ou local"
              placeholder="Buscar por nome ou local"
              className="h-11 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3 text-base text-slate-900 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-[#0c2340] md:text-sm"
            />
          </form>
        </div>

        <LigasDestaque />

        <nav aria-label="Filtrar torneios" className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            <Filtro href={url({ ...filtros, situacao: undefined })} ativo={!situacao}>
              Todos
            </Filtro>
            {SITUACOES.filter((s) => s.id !== "EM_BREVE" || quantos(s.id) > 0 || situacao?.id === s.id).map((s) => (
              <Filtro key={s.id} href={url({ ...filtros, situacao: s.param })} ativo={situacao?.id === s.id}>
                {s.titulo}
                <span className={cn("tabular-nums", situacao?.id === s.id ? "text-slate-300" : "text-slate-500")}>{quantos(s.id)}</span>
              </Filtro>
            ))}
          </div>
          {esportes.length > 1 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {[undefined, ...esportes].map((e) => (
                <Link
                  key={e ?? "todos"}
                  href={url({ ...filtros, esporte: e })}
                  scroll={false}
                  aria-current={esporte === e ? "page" : undefined}
                  className={cn(
                    "py-2 underline-offset-8",
                    esporte === e ? "font-semibold text-[#0c2340] underline decoration-2" : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  {e ?? "Todos os esportes"}
                </Link>
              ))}
            </div>
          )}
        </nav>

        {visiveis.map((s) => (
          <section key={s.id} aria-labelledby={`secao-${s.param}`}>
            <h2 id={`secao-${s.param}`} className="mb-4 flex items-center gap-2.5 text-xl font-bold text-[#0c2340]">
              <span className={cn("h-2.5 w-2.5 rounded-full", s.ponto)} />
              {s.titulo}
            </h2>
            {s.total === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-300 p-5 text-slate-600">
                Nenhum torneio com inscrições abertas no momento.
              </p>
            ) : s.id === "INSCRICOES" ? (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {s.lista.map((t) => (
                  <CardInscricoes key={t.id} torneio={t} hrefApp={hrefApp} />
                ))}
              </div>
            ) : s.id === "ENCERRADO" ? (
              <>
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  {s.lista.map((t) => (
                    <LinhaEncerrado key={t.id} torneio={t} podios={podios.get(t.id) ?? []} />
                  ))}
                </ul>
                {s.resumir && (
                  <Link
                    href={url({ ...filtros, situacao: s.param })}
                    className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:border-slate-400"
                  >
                    Ver todos os {s.total} encerrados
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                )}
              </>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {s.lista.map((t) => (
                  <CardLinha key={t.id} torneio={t} />
                ))}
              </div>
            )}
          </section>
        ))}

        {visiveis.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-slate-600">
            <p>Nenhum torneio encontrado com esses filtros.</p>
            <Link href="/torneios" className="mt-3 inline-block font-semibold text-[#c2410c] hover:underline">
              Ver todos os torneios
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
