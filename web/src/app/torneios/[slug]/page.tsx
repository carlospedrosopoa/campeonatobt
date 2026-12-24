import { notFound } from "next/navigation";
import { torneiosService } from "@/services/torneios.service";
import { categoriasService } from "@/services/categorias.service";
import { apoiadoresService } from "@/services/apoiadores.service";
import { torneioResultadosService } from "@/services/torneio-resultados.service";
import { BarChart3, Calendar, Clock, MapPin, Trophy, Users, Info, Ticket, Smartphone, Tv } from "lucide-react";
import Link from "next/link";
import { getAppAtletaUrl } from "@/lib/app-atleta-url";
import { formatarDataOnly } from "@/lib/utils";
import { ligaDoTorneio } from "@/services/liga-publica.service";
import { cardLigaDoTorneio } from "@/services/card-liga.service";

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export default async function TorneioDetalhesPage({ params }: PageProps) {
  const { slug } = await params;
  const torneio = await torneiosService.buscarPorSlug(slug);

  if (!torneio || torneio.oculto) {
    notFound();
  }

  const categorias = await categoriasService.listarPorTorneio(torneio.id);
  const podiosCategorias = await torneioResultadosService.listarPodioPorTorneio(torneio.id);
  const apoiadores = await apoiadoresService.listarPorTorneio(torneio.id);
  const liga = await ligaDoTorneio(torneio.id);
  // etapa da Liga sem banner enviado: a capa leva o escudo da Liga e o logo da arena sede
  const capaLiga = liga && !torneio.bannerUrl ? await cardLigaDoTorneio(torneio.id) : null;
  const hrefInscricao = getAppAtletaUrl();

  function formatarDataHoraCategoria(value: any) {
    if (!value) return null;
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    const s = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
    return s.replace(",", "");
  }

  return (
    <div className="flex flex-col min-h-screen bg-slate-50">
      {/* Banner Header */}
      <div className={`relative w-full min-h-[300px] md:min-h-[400px] bg-slate-900 overflow-hidden group ${capaLiga ? "" : "md:aspect-[4/1]"}`}>
        {torneio.bannerUrl ? (
          <img 
            src={torneio.bannerUrl} 
            alt={torneio.nome}
            className="w-full h-full object-cover opacity-60 group-hover:scale-105 transition-transform duration-700"
          />
        ) : capaLiga ? (
          <div
            className="absolute inset-0 border-b-8 border-[#f27a1e] bg-[#122b40]"
            style={{
              backgroundImage:
                "linear-gradient(90deg, #122b40 25%, transparent), repeating-linear-gradient(49deg, rgba(255,255,255,.12) 0 3px, transparent 3px 44px), repeating-linear-gradient(-49deg, rgba(255,255,255,.12) 0 3px, transparent 3px 44px)",
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-r from-blue-900 to-slate-900">
            <Trophy className="h-24 w-24 text-white/20" />
          </div>
        )}
        
        <div
          className={
            capaLiga
              ? "relative flex min-h-[300px] flex-col justify-end p-6 pb-10 md:min-h-[400px] md:p-12 md:pb-14"
              : "absolute inset-0 bg-gradient-to-t from-slate-900/90 to-transparent flex flex-col justify-end p-6 md:p-12"
          }
        >
          <div className="container mx-auto">
            {capaLiga && (
              <div className="mb-6 flex items-center gap-4">
                {[capaLiga.logoLigaUrl, capaLiga.logoArenaUrl].map((src, i) =>
                  src ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={i} src={src} alt={i ? torneio.local : liga?.nome} className="h-28 w-28 rounded-2xl bg-[#f5f2ea] object-contain md:h-40 md:w-40" />
                  ) : null
                )}
              </div>
            )}
            <div className="inline-block rounded-full bg-orange-500 px-3 py-1 text-xs font-bold text-white mb-4 uppercase tracking-wide">
              {torneio.esporteNome}
            </div>
            <h1 className="text-3xl md:text-5xl font-bold text-white mb-4 shadow-sm">
              {torneio.nome}
            </h1>
            <div className="flex flex-wrap gap-4 text-white/90 text-sm md:text-base">
              <div className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-orange-400" />
                <span>
                  {formatarDataOnly(torneio.dataInicio)} 
                  {torneio.dataFim ? ` até ${formatarDataOnly(torneio.dataFim)}` : ''}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="h-5 w-5 text-orange-400" />
                <span>{torneio.local}</span>
              </div>
              {liga && (
                <Link href={`/ligas/${liga.slug}`} className="flex items-center gap-2 font-semibold underline underline-offset-4">
                  <Trophy className="h-5 w-5 text-orange-400" />
                  Etapa da {liga.nome}: ver ranking e calendário
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Conteúdo Principal */}
      <div className="container mx-auto px-4 py-8 pb-28 lg:pb-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Coluna Esquerda: Informações e Categorias */}
          <div className="lg:col-span-2 space-y-8">
            
            {/* Sobre o Torneio */}
            <section className="bg-white rounded-xl p-6 shadow-sm border border-slate-100">
              <div className="flex items-center gap-2 mb-4 border-b border-slate-100 pb-2">
                <Info className="h-5 w-5 text-blue-600" />
                <h2 className="text-xl font-bold text-slate-800">Sobre o Torneio</h2>
              </div>
              <div className="prose prose-slate max-w-none text-gray-600">
                {torneio.descricao ? (
                  <p className="whitespace-pre-wrap">{torneio.descricao}</p>
                ) : (
                  <p className="italic text-gray-400">Nenhuma descrição informada.</p>
                )}
              </div>
            </section>

            {/* Categorias */}
            <section className="bg-white rounded-xl p-6 shadow-sm border border-slate-100">
              <div className="flex items-center gap-2 mb-6 border-b border-slate-100 pb-2">
                <Users className="h-5 w-5 text-blue-600" />
                <h2 className="text-xl font-bold text-slate-800">Categorias</h2>
              </div>
              
              {categorias.length > 0 ? (
                <div
                  className={`grid grid-cols-1 gap-4 ${
                    categorias.length === 1 ? "mx-auto w-full max-w-2xl" : "md:grid-cols-2"
                  }`}
                >
                  {categorias.map((cat) => (
                    <div key={cat.id} className="flex items-center justify-between p-4 rounded-lg bg-slate-50 border border-slate-100 hover:border-blue-200 transition-colors">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-bold text-slate-700">{cat.nome}</h3>
                          {formatarDataHoraCategoria((cat as any).dataHorario) ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
                              <Clock className="h-3.5 w-3.5 text-slate-400" />
                              {formatarDataHoraCategoria((cat as any).dataHorario)}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-gray-500 uppercase tracking-wider">{cat.genero}</p>
                      </div>
                      <Link 
                        href={`/torneios/${torneio.slug}/categoria/${cat.slug}`}
                        className="text-sm font-medium text-blue-600 hover:text-blue-800"
                      >
                        Acessar categoria &rarr;
                      </Link>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-gray-400 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                  Nenhuma categoria cadastrada ainda.
                </div>
              )}
            </section>

            {torneio.status === "FINALIZADO" && podiosCategorias.length > 0 ? (
              <section className="bg-white rounded-xl p-6 shadow-sm border border-amber-100">
                <div className="flex items-center gap-2 mb-6 border-b border-amber-100 pb-2">
                  <Trophy className="h-5 w-5 text-amber-500" />
                  <h2 className="text-xl font-bold text-slate-800">Campeoes do Torneio</h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {podiosCategorias.map((podio) => (
                    <div key={podio.categoriaId} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="font-bold text-slate-900">{podio.categoriaNome}</div>
                        <Link
                          href={`/torneios/${torneio.slug}/categoria/${podio.categoriaSlug}`}
                          className="text-xs font-semibold text-blue-600 hover:text-blue-800"
                        >
                          Ver categoria
                        </Link>
                      </div>
                      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                          <div className="text-xs font-bold uppercase tracking-wide text-amber-700">Ouro</div>
                          <div className="mt-1 font-semibold text-slate-900">{podio.campeaoNome}</div>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-3">
                          <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Prata</div>
                          <div className="mt-1 font-semibold text-slate-900">{podio.viceNome}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {apoiadores.length > 0 ? (
              <section className="bg-white rounded-xl p-6 shadow-sm border border-slate-100">
                <div className="flex items-center gap-2 mb-6 border-b border-slate-100 pb-2">
                  <Trophy className="h-5 w-5 text-orange-500" />
                  <h2 className="text-xl font-bold text-slate-800">Apoiadores</h2>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-5">
                  {apoiadores.map((apoiador) => {
                    if (!apoiador.logoUrl) return null;
                    const card = (
                      <div className="h-full rounded-xl border border-slate-100 bg-white p-4 flex items-center justify-center hover:border-orange-200 transition-colors">
                        <img
                          src={apoiador.logoUrl}
                          alt={apoiador.nome}
                          className="h-24 w-24 rounded-xl object-contain"
                        />
                      </div>
                    );
                    if (apoiador.siteUrl) {
                      return (
                        <a key={apoiador.id} href={apoiador.siteUrl} target="_blank" rel="noreferrer">
                          {card}
                        </a>
                      );
                    }
                    return <div key={apoiador.id}>{card}</div>;
                  })}
                </div>
              </section>
            ) : null}

          </div>

          {/* Coluna Direita: Status e Ações */}
          <div className="lg:col-span-1 space-y-6">
            <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-100 sticky top-24">
              <h3 className="text-lg font-bold text-slate-800 mb-4">Status do Evento</h3>
              
              <div className="space-y-4">
                <div className="flex justify-between items-center py-2 border-b border-slate-50">
                  <span className="text-gray-600">Situação</span>
                  <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase
                    ${torneio.status === 'ABERTO' ? 'bg-green-100 text-green-700' : 
                      torneio.status === 'EM_ANDAMENTO' ? 'bg-blue-100 text-blue-700' : 
                      torneio.status === 'FINALIZADO' ? 'bg-slate-200 text-slate-700' : 
                      torneio.status === 'CANCELADO' ? 'bg-red-100 text-red-700' : 
                      'bg-yellow-100 text-yellow-700'}`}>
                    {torneio.status}
                  </span>
                </div>
                
                <div className="flex justify-between items-center py-2 border-b border-slate-50">
                  <span className="text-gray-600">Total de Categorias</span>
                  <span className="font-semibold text-slate-900">{categorias.length}</span>
                </div>

                <Link
                  href={hrefInscricao}
                  className="w-full mt-4 bg-orange-500 text-white font-bold py-3 rounded-lg flex items-center justify-center gap-2 hover:bg-orange-600"
                >
                  <Ticket className="h-5 w-5" />
                  Inscrições pelo App do Atleta
                </Link>

                <div className="rounded-lg border border-orange-100 bg-orange-50 px-4 py-3 text-sm text-orange-900">
                  As inscrições dos atletas são feitas exclusivamente pelo App do Atleta em{" "}
                  <span className="font-semibold">atleta.playnaquadra.com.br</span>.
                </div>

                <Link
                  href={`/torneios/${torneio.slug}/atletas`}
                  className="w-full mt-3 bg-slate-900 text-white font-bold py-3 rounded-lg flex items-center justify-center gap-2 hover:bg-slate-800"
                >
                  <BarChart3 className="h-5 w-5" />
                  Dashboard de Atletas
                </Link>

                <Link
                  href={`/torneios/${torneio.slug}/jogos-do-dia`}
                  className="w-full mt-3 bg-white text-slate-900 font-bold py-3 rounded-lg flex items-center justify-center gap-2 border border-slate-200 hover:bg-slate-50"
                >
                  <Calendar className="h-5 w-5" />
                  Jogos do dia
                </Link>

                <Link
                  href={`/torneios/${torneio.slug}/painel-quadras`}
                  className="w-full mt-3 bg-white text-slate-900 font-bold py-3 rounded-lg flex items-center justify-center gap-2 border border-slate-200 hover:bg-slate-50"
                >
                  <Tv className="h-5 w-5" />
                  Painel de quadras ao vivo
                </Link>
              </div>
            </div>
          </div>

        </div>
      </div>

      <div className="fixed bottom-0 left-0 right-0 z-50 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden">
        <div className="container mx-auto px-4 py-3">
          <div className="grid gap-3 grid-cols-1">
            <Link
              href={hrefInscricao}
              className="bg-orange-500 text-white font-extrabold py-3.5 rounded-xl flex items-center justify-center gap-2 hover:bg-orange-600"
            >
              <Smartphone className="h-5 w-5" />
              Abrir App do Atleta
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
