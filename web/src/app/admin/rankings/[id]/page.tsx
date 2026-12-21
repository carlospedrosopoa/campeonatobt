"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Medal, Pencil, Plus, Trash2, Trophy, UserPlus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Alert, Badge, Button, Card, CardHeader, EmptyState, GENERO_LABEL, PageHeader } from "@/components/admin/ui";
import { RankingForm, campo, formatarData, pontosParaForm, rotuloJanela } from "@/components/admin/rankings/ranking-form";
import type { FaixaColocacao } from "@/db/schema";
import { FAIXAS, FAIXA_LABEL } from "@/lib/faixas-colocacao";

type Genero = "MASCULINO" | "FEMININO" | "MISTO" | "LIVRE";
type Ranking = {
  id: string;
  nome: string;
  descricao: string | null;
  janelaMeses: number;
  janelaEtapas: number | null;
  imagemUrl: string | null;
  pontosColocacao: Partial<Record<FaixaColocacao, number>> | null;
};
type Atleta = { usuarioId: string; nome: string; fotoUrl: string | null; permanente: number; entrada: number };
type Lancamento = {
  id: string;
  usuarioId: string;
  atleta: string;
  tipo: "INICIAL" | "MANUAL" | "TORNEIO";
  pontos: number;
  dataReferencia: string;
  observacao: string | null;
  torneio: string | null;
  torneioId: string | null;
  torneioCategoriaId: string | null;
  colocacao: FaixaColocacao | null;
};
type Categoria = { id: string; nome: string; genero: Genero | null; inicioEntrada: string | null; atletas: Atleta[]; lancamentos: Lancamento[] };
type Temporada = { id: string; nome: string; liga: string; torneioIds: string[] };
type Dados = { ranking: Ranking; temporadas: Temporada[]; categorias: Categoria[] };
type AtletaPlay = { id: string; nome: string; email: string; telefone?: string | null; fotoUrl?: string | null };
type Criterio = "temporada" | "entrada" | "permanente";
type Linha = Atleta & { temporada: number };
const CRITERIO_LABEL: Record<Criterio, string> = { temporada: "Temporada", entrada: "Entrada", permanente: "Permanente" };
const COLUNA_LABEL: Record<Criterio, string> = { temporada: "Temp.", entrada: "Entrada", permanente: "Perm." };

const TIPO: Record<Lancamento["tipo"], { label: string; tone: "info" | "neutral" | "signal" }> = {
  INICIAL: { label: "Inicial", tone: "info" },
  MANUAL: { label: "Manual", tone: "neutral" },
  TORNEIO: { label: "Torneio", tone: "signal" },
};
const GENEROS: Genero[] = ["MASCULINO", "FEMININO", "MISTO", "LIVRE"];

function hoje() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

function sinal(p: number) {
  return p > 0 ? `+${p}` : String(p);
}

function Avatar({ nome, fotoUrl }: { nome: string; fotoUrl: string | null }) {
  if (fotoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={fotoUrl} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />;
  }
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sand-2 text-xs font-extrabold text-ink-2">
      {nome.slice(0, 1).toUpperCase()}
    </div>
  );
}

/** Lancamento conta no criterio? Entrada: a partir do inicio da janela; temporada: so as etapas dela. */
function contaNo(criterio: Criterio, l: Lancamento, inicioEntrada: string | null, etapas: Set<string>) {
  if (criterio === "entrada") return !inicioEntrada || l.dataReferencia >= inicioEntrada;
  if (criterio === "temporada") return !!l.torneioId && etapas.has(l.torneioId);
  return true;
}

/** Desempate pelos torneios que contam no criterio: melhor colocacao, numero de etapas e etapa mais recente. */
function desempateTorneios(lancamentos: Lancamento[], usuarioId: string, conta: (l: Lancamento) => boolean) {
  const torneios = lancamentos.filter((l) => l.usuarioId === usuarioId && l.tipo === "TORNEIO" && l.colocacao && conta(l));
  return {
    melhor: Math.min(FAIXAS.length, ...torneios.map((l) => FAIXAS.indexOf(l.colocacao!))),
    etapas: torneios.length,
    ultima: torneios.reduce((m, l) => (l.dataReferencia > m ? l.dataReferencia : m), ""),
  };
}

/**
 * Ordena pelo criterio; empate: melhor colocacao em torneio, mais etapas, etapa mais recente, o outro criterio, nome.
 * Empate em tudo (menos o nome) divide a posicao.
 */
function classificar(atletas: Linha[], criterio: Criterio, lancamentos: Lancamento[], conta: (l: Lancamento) => boolean) {
  const outro: Criterio = criterio === "permanente" ? "entrada" : "permanente";
  const comDesempate = atletas.map((a) => ({ ...a, d: desempateTorneios(lancamentos, a.usuarioId, conta) }));
  const comparar = (a: (typeof comDesempate)[number], b: (typeof comDesempate)[number]) =>
    b[criterio] - a[criterio] ||
    a.d.melhor - b.d.melhor ||
    b.d.etapas - a.d.etapas ||
    b.d.ultima.localeCompare(a.d.ultima) ||
    b[outro] - a[outro];
  const ordenados = comDesempate.sort((a, b) => comparar(a, b) || a.nome.localeCompare(b.nome, "pt-BR"));
  let posicao = 0;
  return ordenados.map((a, i) => {
    const ant = ordenados[i - 1];
    if (!ant || comparar(ant, a) !== 0) posicao = i + 1;
    return { ...a, posicao };
  });
}

export default function RankingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [categoriaId, setCategoriaId] = useState<string | null>(null);
  const [formCategoria, setFormCategoria] = useState<"nova" | "editar" | null>(null);
  const [adicionando, setAdicionando] = useState(false);
  const [lancandoPara, setLancandoPara] = useState<string | null>(null);
  const [lancandoTorneio, setLancandoTorneio] = useState(false);
  const [criterio, setCriterio] = useState<Criterio>("entrada");
  const [temporadaId, setTemporadaId] = useState<string | null>(null);
  const abriu = useRef(false);

  const carregar = useCallback(async () => {
    const res = await fetch(`/api/v1/admin/rankings/${id}`, { cache: "no-store" });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setErro(data?.error || "Não foi possível carregar o ranking");
      return null;
    }
    setDados(data);
    // ranking de liga abre na temporada mais recente
    if (!abriu.current) {
      abriu.current = true;
      if ((data as Dados).temporadas.length) setCriterio("temporada");
    }
    return data as Dados;
  }, [id]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const categoria = useMemo(() => {
    if (!dados) return null;
    return dados.categorias.find((c) => c.id === categoriaId) ?? dados.categorias[0] ?? null;
  }, [dados, categoriaId]);

  const temporada = useMemo(() => {
    if (!dados?.temporadas.length) return null;
    return dados.temporadas.find((t) => t.id === temporadaId) ?? dados.temporadas[dados.temporadas.length - 1];
  }, [dados, temporadaId]);

  const classificacao = useMemo(() => {
    if (!categoria) return [];
    const etapas = new Set(temporada?.torneioIds ?? []);
    const conta = (l: Lancamento) => contaNo(criterio, l, categoria.inicioEntrada, etapas);
    const linhas: Linha[] = categoria.atletas.map((a) => ({
      ...a,
      temporada: categoria.lancamentos
        .filter((l) => l.usuarioId === a.usuarioId && contaNo("temporada", l, null, etapas))
        .reduce((s, l) => s + l.pontos, 0),
    }));
    // na temporada so entra quem jogou alguma etapa dela
    const participantes =
      criterio === "temporada"
        ? linhas.filter((a) => categoria.lancamentos.some((l) => l.usuarioId === a.usuarioId && contaNo("temporada", l, null, etapas)))
        : linhas;
    return classificar(participantes, criterio, categoria.lancamentos, conta);
  }, [categoria, criterio, temporada]);
  const criterios: Criterio[] = temporada ? ["temporada", "entrada", "permanente"] : ["entrada", "permanente"];

  async function acao(body: Record<string, unknown>) {
    const res = await fetch(`/api/v1/admin/rankings/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error || "Não foi possível salvar");
    await carregar();
    return data;
  }

  async function acaoComAviso(body: Record<string, unknown>) {
    setErro(null);
    try {
      await acao(body);
    } catch (e: any) {
      setErro(e.message);
    }
  }

  function trocarCategoria(cid: string) {
    setCategoriaId(cid);
    setAdicionando(false);
    setLancandoPara(null);
    setLancandoTorneio(false);
    setFormCategoria(null);
  }

  if (!dados) {
    return <div className="mx-auto max-w-5xl">{erro ? <Alert>{erro}</Alert> : <p className="text-sm text-muted">Carregando…</p>}</div>;
  }

  const { ranking, categorias } = dados;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader
        eyebrow="Ranking"
        title={ranking.nome}
        description={
          <>
            Entrada: pontos d{ranking.janelaEtapas ? "as" : "os"} {rotuloJanela(ranking.janelaMeses, ranking.janelaEtapas)}
            {ranking.janelaEtapas ? " de cada categoria" : ""} · Permanente: todos os pontos
            {dados.temporadas.length > 0 && ` · Temporada: etapas da ${dados.temporadas[0].liga}`}
            <span className="block">
              {ranking.pontosColocacao
                ? `Torneios: ${FAIXAS.filter((f) => ranking.pontosColocacao?.[f] != null)
                    .map((f) => `${FAIXA_LABEL[f]} ${ranking.pontosColocacao![f]}`)
                    .join(" · ")}`
                : "Sem pontos por colocação em torneios (defina em Editar)"}
            </span>
            {ranking.descricao && <span className="block text-muted">{ranking.descricao}</span>}
          </>
        }
        actions={
          !editando && (
            <>
              <Button icon={<Pencil />} onClick={() => setEditando(true)}>
                Editar
              </Button>
              <Button
                variant="danger"
                icon={<Trash2 />}
                onClick={async () => {
                  if (!confirm(`Excluir o ranking "${ranking.nome}" com todas as categorias, atletas e pontos?`)) return;
                  const res = await fetch(`/api/v1/admin/rankings/${id}`, { method: "DELETE" });
                  if (res.ok) router.push("/admin/rankings");
                  else setErro((await res.json().catch(() => null))?.error || "Não foi possível excluir");
                }}
              >
                Excluir
              </Button>
            </>
          )
        }
      />

      {erro && <Alert>{erro}</Alert>}

      {editando ? (
        <Card className="p-4 sm:p-5">
          <RankingForm
            inicial={{
              nome: ranking.nome,
              descricao: ranking.descricao ?? "",
              janelaMeses: String(ranking.janelaMeses),
              janelaEtapas: ranking.janelaEtapas ? String(ranking.janelaEtapas) : "",
              imagemUrl: ranking.imagemUrl ?? "",
              pontosColocacao: pontosParaForm(ranking.pontosColocacao),
            }}
            textoBotao="Salvar"
            onCancelar={() => setEditando(false)}
            onSalvar={async (d) => {
              const res = await fetch(`/api/v1/admin/rankings/${id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(d),
              });
              const data = await res.json().catch(() => null);
              if (!res.ok) throw new Error(data?.error || "Não foi possível salvar");
              setEditando(false);
              await carregar();
            }}
          />
        </Card>
      ) : (
        ranking.imagemUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={ranking.imagemUrl} alt="" className="max-h-56 w-full rounded-[14px] object-cover" />
        )
      )}

      <div className="flex flex-wrap items-center gap-2">
        {categorias.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => trocarCategoria(c.id)}
            className={cn(
              "h-9 rounded-full border px-4 text-[13px] font-bold transition-colors",
              c.id === categoria?.id ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:bg-sand"
            )}
          >
            {c.nome}
            <span className={cn("ml-1.5 text-xs", c.id === categoria?.id ? "text-white/70" : "text-muted")}>{c.atletas.length}</span>
          </button>
        ))}
        {formCategoria !== "nova" && (
          <Button size="sm" variant="ghost" icon={<Plus />} onClick={() => setFormCategoria("nova")}>
            Categoria
          </Button>
        )}
      </div>

      {formCategoria === "nova" && (
        <CategoriaForm
          textoBotao="Criar categoria"
          onCancelar={() => setFormCategoria(null)}
          onSalvar={async (nome, genero) => {
            const nova = await acao({ acao: "criarCategoria", nome, genero });
            setFormCategoria(null);
            if (nova?.id) setCategoriaId(nova.id);
          }}
        />
      )}

      {categorias.length === 0 ? (
        formCategoria !== "nova" && (
          <EmptyState
            icon={<Medal />}
            title="Crie as categorias do ranking"
            description="Ex.: Masculina C, Feminina B, Mista. Cada categoria tem a sua classificação."
            action={
              <Button variant="primary" icon={<Plus />} onClick={() => setFormCategoria("nova")}>
                Nova categoria
              </Button>
            }
          />
        )
      ) : (
        categoria && (
          <>
            {formCategoria === "editar" && (
              <CategoriaForm
                inicial={{ nome: categoria.nome, genero: categoria.genero }}
                textoBotao="Salvar categoria"
                onCancelar={() => setFormCategoria(null)}
                onSalvar={async (nome, genero) => {
                  await acao({ acao: "editarCategoria", categoriaId: categoria.id, nome, genero });
                  setFormCategoria(null);
                }}
              />
            )}

            <Card>
              <CardHeader
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    {categoria.nome}
                    {categoria.genero && <Badge tone="neutral">{GENERO_LABEL[categoria.genero] ?? categoria.genero}</Badge>}
                  </span>
                }
                description={`${categoria.atletas.length} ${categoria.atletas.length === 1 ? "atleta" : "atletas"}`}
                actions={
                  <>
                    {criterio === "temporada" && dados.temporadas.length > 1 && (
                      <select
                        aria-label="Temporada"
                        className="h-9 rounded-[10px] border border-line bg-white px-2 text-[13px] font-bold text-ink"
                        value={temporada?.id ?? ""}
                        onChange={(e) => setTemporadaId(e.target.value)}
                      >
                        {dados.temporadas.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.nome}
                          </option>
                        ))}
                      </select>
                    )}
                    <div className="flex rounded-[10px] border border-line p-0.5" role="group" aria-label="Ordenar por">
                      {criterios.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCriterio(c)}
                          className={cn(
                            "h-8 rounded-[8px] px-3 text-[13px] font-bold",
                            criterio === c ? "bg-ink text-white" : "text-ink-2 hover:bg-sand"
                          )}
                        >
                          {c === "temporada" && dados.temporadas.length === 1 ? temporada!.nome : CRITERIO_LABEL[c]}
                        </button>
                      ))}
                    </div>
                    {!lancandoTorneio && (
                      <Button icon={<Trophy />} aria-label="Lançar torneio" title="Lançar torneio" onClick={() => setLancandoTorneio(true)}>
                        <span className="hidden lg:inline">Lançar torneio</span>
                      </Button>
                    )}
                    {!adicionando && (
                      <Button variant="primary" icon={<UserPlus />} onClick={() => setAdicionando(true)}>
                        Adicionar atleta
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" aria-label="Editar categoria" icon={<Pencil />} onClick={() => setFormCategoria("editar")} />
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label="Excluir categoria"
                      icon={<Trash2 />}
                      onClick={() => {
                        if (confirm(`Excluir a categoria "${categoria.nome}" com os atletas e pontos dela?`)) {
                          setCategoriaId(null);
                          void acaoComAviso({ acao: "excluirCategoria", categoriaId: categoria.id });
                        }
                      }}
                    />
                  </>
                }
              />
              {lancandoTorneio && (
                <LancarTorneio
                  key={categoria.id}
                  rankingId={id}
                  categoriaId={categoria.id}
                  categoriaNome={categoria.nome}
                  temTabela={!!ranking.pontosColocacao}
                  onCancelar={() => setLancandoTorneio(false)}
                  onLancado={async () => {
                    await carregar();
                    setLancandoTorneio(false);
                  }}
                />
              )}
              {adicionando && (
                <AdicionarAtleta
                  onCancelar={() => setAdicionando(false)}
                  onAdicionar={(b) => acao({ acao: "adicionarAtleta", categoriaId: categoria.id, ...b })}
                />
              )}
              {classificacao.length === 0 ? (
                <div className="p-4">
                  <EmptyState icon={<Medal />} title="Nenhum atleta nesta categoria" description="Adicione os atletas e, se for o caso, a pontuação inicial de cada um." />
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-3 border-b border-line px-4 py-2 text-[11px] font-extrabold uppercase tracking-[0.06em] text-muted sm:px-5">
                    <span className="w-7" />
                    <span className="flex-1">Atleta</span>
                    {criterios.map((c) => (
                      <span key={c} className={cn("w-12 shrink-0 text-right sm:w-16", criterio === c ? "text-ink" : criterios.length > 2 && "hidden sm:block")}>
                        {COLUNA_LABEL[c]}
                      </span>
                    ))}
                    <span className="w-[88px] shrink-0 sm:w-[140px]" />
                  </div>
                  <ul className="divide-y divide-line">
                    {classificacao.map((l) => (
                      <li key={l.usuarioId} className="px-4 py-3 sm:px-5">
                        <div className="flex items-center gap-3">
                          <span className="w-7 text-right font-display text-lg font-bold text-ink-2">{l.posicao}º</span>
                          <span className="flex min-w-0 flex-1 items-center gap-2">
                            <Avatar nome={l.nome} fotoUrl={l.fotoUrl} />
                            <span className="truncate text-sm font-bold text-ink">{l.nome}</span>
                          </span>
                          {criterios.map((c) => (
                            <span
                              key={c}
                              className={cn(
                                "w-12 shrink-0 text-right font-display text-lg font-bold sm:w-16 sm:text-xl",
                                criterio === c ? "text-ink" : cn("text-muted", criterios.length > 2 && "hidden sm:block")
                              )}
                            >
                              {l[c]}
                            </span>
                          ))}
                          <span className="flex w-[88px] shrink-0 justify-end gap-1 sm:w-[140px]">
                            <Button size="sm" icon={<Plus />} onClick={() => setLancandoPara(lancandoPara === l.usuarioId ? null : l.usuarioId)}>
                              <span className="hidden sm:inline">Pontos</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Remover ${l.nome}`}
                              icon={<X />}
                              onClick={() => {
                                if (confirm(`Remover ${l.nome} de ${categoria.nome}? Os pontos dele nesta categoria também saem.`)) {
                                  void acaoComAviso({ acao: "removerAtleta", categoriaId: categoria.id, usuarioId: l.usuarioId });
                                }
                              }}
                            />
                          </span>
                        </div>
                        {lancandoPara === l.usuarioId && (
                          <LancarPontos
                            onCancelar={() => setLancandoPara(null)}
                            onLancar={async (b) => {
                              await acao({ acao: "lancar", categoriaId: categoria.id, usuarioId: l.usuarioId, ...b });
                              setLancandoPara(null);
                            }}
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Card>

            <Card>
              <CardHeader
                title={`Lançamentos · ${categoria.nome}`}
                description={
                  categoria.inicioEntrada
                    ? `Pontos com data a partir de ${formatarData(categoria.inicioEntrada)} contam na entrada; os anteriores só no permanente.`
                    : "Todos os pontos contam na entrada e no permanente."
                }
              />
              {categoria.lancamentos.length === 0 ? (
                <p className="p-4 text-sm text-muted sm:px-5">Nenhum lançamento ainda.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {categoria.lancamentos.map((l) => {
                    const naEntrada = !categoria.inicioEntrada || l.dataReferencia >= categoria.inicioEntrada;
                    return (
                      <li key={l.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                        <span className={cn("w-12 shrink-0 text-right font-display text-lg font-bold", l.pontos < 0 ? "text-red-700" : "text-[#17663f]")}>
                          {sinal(l.pontos)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-ink">{l.atleta}</span>
                            <Badge tone={TIPO[l.tipo].tone}>{TIPO[l.tipo].label}</Badge>
                            {l.colocacao && <Badge tone="neutral">{FAIXA_LABEL[l.colocacao]}</Badge>}
                            {!naEntrada && <Badge tone="warning">Só permanente</Badge>}
                          </div>
                          {(l.observacao || l.torneio) && <p className="text-[13px] text-ink-2">{l.observacao || l.torneio}</p>}
                          <p className="text-xs text-muted">{formatarData(l.dataReferencia)}</p>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Excluir lançamento"
                          icon={<Trash2 />}
                          onClick={() => {
                            if (confirm(`Excluir o lançamento de ${sinal(l.pontos)} para ${l.atleta}?`)) {
                              void acaoComAviso({ acao: "excluirLancamento", lancamentoId: l.id });
                            }
                          }}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </>
        )
      )}
    </div>
  );
}

function CategoriaForm({
  inicial,
  textoBotao,
  onSalvar,
  onCancelar,
}: {
  inicial?: { nome: string; genero: Genero | null };
  textoBotao: string;
  onSalvar: (nome: string, genero: Genero | "") => Promise<void>;
  onCancelar: () => void;
}) {
  const [nome, setNome] = useState(inicial?.nome ?? "");
  const [genero, setGenero] = useState<Genero | "">(inicial?.genero ?? "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  return (
    <Card className="p-4">
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setSalvando(true);
          setErro(null);
          try {
            await onSalvar(nome, genero);
          } catch (err: any) {
            setErro(err.message);
          } finally {
            setSalvando(false);
          }
        }}
      >
        {erro && <Alert>{erro}</Alert>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_180px_auto]">
          <input autoFocus className={campo} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome da categoria (ex.: Masculina C)" aria-label="Nome da categoria" />
          <select className={campo} value={genero} onChange={(e) => setGenero(e.target.value as Genero | "")} aria-label="Gênero">
            <option value="">Gênero (opcional)</option>
            {GENEROS.map((g) => (
              <option key={g} value={g}>
                {GENERO_LABEL[g] ?? g}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <Button type="submit" variant="primary" disabled={salvando}>
              {textoBotao}
            </Button>
            <Button variant="ghost" onClick={onCancelar}>
              Cancelar
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}

function AdicionarAtleta({
  onAdicionar,
  onCancelar,
}: {
  onAdicionar: (b: { atleta: AtletaPlay; pontosIniciais: string; observacao: string; dataReferencia: string }) => Promise<unknown>;
  onCancelar: () => void;
}) {
  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState<AtletaPlay[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [atleta, setAtleta] = useState<AtletaPlay | null>(null);
  const [pontos, setPontos] = useState("");
  const [observacao, setObservacao] = useState("");
  const [dataReferencia, setDataReferencia] = useState(hoje());
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const q = busca.trim();
    if (atleta || q.length < 2) {
      setResultados([]);
      return;
    }
    const t = setTimeout(async () => {
      setBuscando(true);
      try {
        const res = await fetch(`/api/v1/admin/playnaquadra/atletas?q=${encodeURIComponent(q)}&limite=8`, { cache: "no-store" });
        if (res.ok) setResultados((await res.json()).atletas || []);
      } finally {
        setBuscando(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [busca, atleta]);

  const temPontos = pontos !== "" && pontos !== "0";

  return (
    <form
      className="space-y-3 border-b border-line bg-sand p-4 sm:px-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!atleta) {
          setErro("Busque e selecione o atleta");
          return;
        }
        setSalvando(true);
        setErro(null);
        try {
          await onAdicionar({ atleta, pontosIniciais: pontos, observacao, dataReferencia });
          // deixa o formulario aberto para incluir o proximo atleta
          setAtleta(null);
          setBusca("");
          setPontos("");
          setObservacao("");
        } catch (err: any) {
          setErro(err.message);
        } finally {
          setSalvando(false);
        }
      }}
    >
      {erro && <Alert>{erro}</Alert>}
      {atleta ? (
        <div className="flex items-center gap-3 rounded-[10px] border border-line bg-white px-3 py-2">
          <Avatar nome={atleta.nome} fotoUrl={atleta.fotoUrl ?? null} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold text-ink">{atleta.nome}</div>
            <div className="truncate text-xs text-muted">{atleta.email}</div>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setAtleta(null)}>
            Trocar
          </Button>
        </div>
      ) : (
        <div className="relative">
          <input
            autoFocus
            className={campo}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar atleta no Play na Quadra (nome ou e-mail)"
          />
          {(resultados.length > 0 || buscando) && (
            <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-[10px] border border-line bg-white shadow-lg">
              {buscando && resultados.length === 0 && <p className="px-3 py-2 text-sm text-muted">Buscando…</p>}
              {resultados.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-sand"
                  onClick={() => setAtleta(a)}
                >
                  <Avatar nome={a.nome} fotoUrl={a.fotoUrl ?? null} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-ink">{a.nome}</span>
                    <span className="block truncate text-xs text-muted">{a.email}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[130px_160px_1fr]">
        <label className="block space-y-1">
          <span className="text-[13px] font-bold text-ink">Pontuação inicial</span>
          <input type="number" step={1} className={campo} value={pontos} onChange={(e) => setPontos(e.target.value)} placeholder="0" />
        </label>
        <label className="block space-y-1">
          <span className="text-[13px] font-bold text-ink">Data dos pontos</span>
          <input type="date" className={campo} value={dataReferencia} onChange={(e) => setDataReferencia(e.target.value)} disabled={!temPontos} />
        </label>
        <label className="col-span-2 block space-y-1 sm:col-span-1">
          <span className="text-[13px] font-bold text-ink">Observação {temPontos ? "(obrigatória)" : "(opcional)"}</span>
          <input className={campo} value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Ex.: pontos herdados do ranking 2026" />
        </label>
      </div>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={salvando}>
          {salvando ? "Adicionando…" : "Adicionar"}
        </Button>
        <Button variant="ghost" onClick={onCancelar}>
          Fechar
        </Button>
      </div>
    </form>
  );
}

function LancarPontos({
  onLancar,
  onCancelar,
}: {
  onLancar: (b: { pontos: string; observacao: string; dataReferencia: string }) => Promise<void>;
  onCancelar: () => void;
}) {
  const [pontos, setPontos] = useState("");
  const [observacao, setObservacao] = useState("");
  const [dataReferencia, setDataReferencia] = useState(hoje());
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  return (
    <form
      className="mt-3 space-y-2 rounded-[10px] bg-sand p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setSalvando(true);
        setErro(null);
        try {
          await onLancar({ pontos, observacao, dataReferencia });
        } catch (err: any) {
          setErro(err.message);
        } finally {
          setSalvando(false);
        }
      }}
    >
      {erro && <Alert>{erro}</Alert>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[110px_150px_1fr_auto]">
        <input autoFocus type="number" step={1} className={campo} value={pontos} onChange={(e) => setPontos(e.target.value)} placeholder="+10 ou -5" aria-label="Pontos" />
        <input type="date" className={campo} value={dataReferencia} onChange={(e) => setDataReferencia(e.target.value)} aria-label="Data dos pontos" />
        <input className={cn(campo, "col-span-2 sm:col-span-1")} value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Motivo do lançamento" aria-label="Observação" />
        <div className="col-span-2 flex gap-2 sm:col-span-1">
          <Button type="submit" variant="dark" disabled={salvando}>
            Lançar
          </Button>
          <Button variant="ghost" onClick={onCancelar}>
            Cancelar
          </Button>
        </div>
      </div>
    </form>
  );
}

type TorneioLista = {
  id: string;
  nome: string;
  dataInicio: string;
  categorias: { id: string; nome: string; genero: Genero; lancadaEm: string | null }[];
};
type Previa = {
  torneio: string;
  categoria: string;
  dataReferencia: string;
  rankingCategoria: string;
  jaLancadoEm: string | null;
  linhas: { usuarioId: string; nome: string; equipeId: string; faixa: FaixaColocacao; pontos: number }[];
  avisos: string[];
};

/** Escolhe a categoria de um torneio, mostra os pontos pela colocacao final e lanca (ou relanca) no ranking. */
function LancarTorneio({
  rankingId,
  categoriaId,
  categoriaNome,
  temTabela,
  onCancelar,
  onLancado,
}: {
  rankingId: string;
  categoriaId: string;
  categoriaNome: string;
  temTabela: boolean;
  onCancelar: () => void;
  onLancado: () => Promise<void>;
}) {
  const [torneios, setTorneios] = useState<TorneioLista[] | null>(null);
  const [torneioId, setTorneioId] = useState("");
  const [torneioCategoriaId, setTorneioCategoriaId] = useState("");
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const post = useCallback(
    async (body: Record<string, unknown>) => {
      const res = await fetch(`/api/v1/admin/rankings/${rankingId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, categoriaId }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Não foi possível carregar");
      return data;
    },
    [rankingId, categoriaId]
  );

  useEffect(() => {
    if (!temTabela) return;
    post({ acao: "torneios" })
      .then(setTorneios)
      .catch((e) => setErro(e.message));
  }, [post, temTabela]);

  useEffect(() => {
    setPrevia(null);
    setErro(null);
    if (!torneioCategoriaId) return;
    setCarregando(true);
    post({ acao: "previaTorneio", torneioCategoriaId })
      .then(setPrevia)
      .catch((e) => setErro(e.message))
      .finally(() => setCarregando(false));
  }, [post, torneioCategoriaId]);

  const torneio = torneios?.find((t) => t.id === torneioId);
  const duplas = previa
    ? Array.from(new Set(previa.linhas.map((l) => l.equipeId))).map((equipeId) => {
        const atletas = previa.linhas.filter((l) => l.equipeId === equipeId);
        return { equipeId, faixa: atletas[0].faixa, pontos: atletas[0].pontos, nomes: atletas.map((a) => a.nome).join(" / ") };
      })
    : [];

  return (
    <div className="space-y-3 border-b border-line bg-sand p-4 sm:px-5">
      <p className="text-sm font-bold text-ink">Lançar pontos de um torneio em {categoriaNome}</p>
      {!temTabela && <Alert tone="warning">Defina a tabela de pontos por colocação (Editar, no topo da página) antes de lançar torneios.</Alert>}
      {erro && <Alert>{erro}</Alert>}
      {temTabela && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <select
            className={campo}
            value={torneioId}
            onChange={(e) => {
              setTorneioId(e.target.value);
              setTorneioCategoriaId("");
            }}
            aria-label="Torneio"
          >
            <option value="">{torneios ? "Escolha o torneio" : "Carregando torneios…"}</option>
            {torneios?.map((t) => (
              <option key={t.id} value={t.id}>
                {formatarData(String(t.dataInicio).slice(0, 10))} · {t.nome}
              </option>
            ))}
          </select>
          <select
            className={campo}
            value={torneioCategoriaId}
            onChange={(e) => setTorneioCategoriaId(e.target.value)}
            disabled={!torneio}
            aria-label="Categoria do torneio"
          >
            <option value="">Escolha a categoria</option>
            {torneio?.categorias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
                {c.lancadaEm ? ` (já lançada em ${c.lancadaEm})` : ""}
              </option>
            ))}
          </select>
        </div>
      )}
      {carregando && <p className="text-sm text-muted">Calculando a colocação final…</p>}
      {previa && (
        <div className="space-y-2">
          {previa.jaLancadoEm && (
            <Alert tone="warning">
              Esta categoria já foi lançada em {previa.jaLancadoEm}. Lançar de novo substitui aqueles pontos pelos de agora.
            </Alert>
          )}
          {previa.avisos.map((a) => (
            <p key={a} className="text-[13px] font-semibold text-amber-800">
              {a}
            </p>
          ))}
          <p className="text-xs text-muted">
            {previa.torneio} · {previa.categoria} · pontos com data de {formatarData(previa.dataReferencia)} · cada atleta da dupla recebe os pontos
          </p>
          <ul className="divide-y divide-line rounded-[10px] border border-line bg-white">
            {duplas.map((d) => (
              <li key={d.equipeId} className="flex items-center gap-3 px-3 py-2">
                <span className="w-28 shrink-0 text-xs font-bold uppercase tracking-[0.04em] text-ink-2">{FAIXA_LABEL[d.faixa]}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{d.nomes}</span>
                <span className="font-display text-lg font-bold text-[#17663f]">+{d.pontos}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex gap-2">
        {previa && (
          <Button
            variant="primary"
            disabled={carregando}
            onClick={async () => {
              setCarregando(true);
              setErro(null);
              try {
                await post({ acao: "lancarTorneio", torneioCategoriaId });
                await onLancado();
              } catch (e: any) {
                setErro(e.message);
              } finally {
                setCarregando(false);
              }
            }}
          >
            {previa.jaLancadoEm ? "Relançar pontos" : `Lançar ${previa.linhas.length} atletas`}
          </Button>
        )}
        <Button variant="ghost" onClick={onCancelar}>
          Fechar
        </Button>
      </div>
    </div>
  );
}
