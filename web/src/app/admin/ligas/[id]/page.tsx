"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { CalendarDays, Copy, Download, ExternalLink, EyeOff, Flag, Globe, MapPin, Medal, Pencil, Plus, Trash2, X } from "lucide-react";
import { Alert, Badge, Button, buttonClass, Card, CardHeader, EmptyState, LinkButton, PageHeader, TorneioStatusBadge } from "@/components/admin/ui";
import { AcessosLiga } from "@/components/admin/ligas/acessos";
import { GerarEtapa, modelosDaProximaEtapa } from "@/components/admin/ligas/gerar-etapa";
import { LigaForm, repasseParaForm, type OpcaoRanking } from "@/components/admin/ligas/liga-form";
import { RepasseLiga, type FinanceiroEtapa, type Repasse } from "@/components/admin/ligas/repasse";
import { agruparEtapas, contarEtapas, textoEtapas, textoQuando } from "@/lib/etapas-liga";
import { cn } from "@/lib/utils";
import { campo, formatarData } from "@/components/admin/rankings/ranking-form";

type CategoriaEtapa = { id: string; nome: string; genero: string; lancadaEm: string | null };
type Etapa = {
  id: string;
  numero: number;
  temporadaId: string;
  nivel: string | null;
  torneioId: string;
  torneio: string;
  slug: string;
  dataInicio: string;
  dias: string[];
  /** a arena ainda nao definiu o dia */
  semData: boolean;
  local: string;
  status: string;
  oculto: boolean;
  sede: string | null;
  cobrancaPor: "ARENA" | "PLAY";
  repasseFeitoEm: string | null;
  repasseValor: number;
  repasseObs: string | null;
  financeiro: FinanceiroEtapa;
  categorias: CategoriaEtapa[];
};
type Temporada = { id: string; nome: string; ordem: number; etapas: Etapa[] };
type Liga = {
  id: string;
  nome: string;
  slug: string;
  descricao: string | null;
  logoUrl: string | null;
  rankingId: string | null;
  ranking: string | null;
  repasse: Repasse | null;
  publicada: boolean;
};
type Dados = { liga: Liga; temporadas: Temporada[]; rankings: OpcaoRanking[] };
type TorneioOpcao = { id: string; nome: string; dataInicio: string; local: string; status: string };

const NIVEIS = ["D", "C", "B", "A"];

export default function LigaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [novaTemporada, setNovaTemporada] = useState(false);
  const [aba, setAba] = useState<"etapas" | "repasse" | "acessos">("etapas");

  const carregar = useCallback(async () => {
    const res = await fetch(`/api/v1/admin/ligas/${id}`, { cache: "no-store" });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setErro(data?.error || "Não foi possível carregar a liga");
      return;
    }
    setDados(data);
  }, [id]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function acao(body: Record<string, unknown>) {
    const res = await fetch(`/api/v1/admin/ligas/${id}`, {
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

  if (!dados) {
    return <div className="mx-auto max-w-5xl">{erro ? <Alert>{erro}</Alert> : <p className="text-sm text-muted">Carregando…</p>}</div>;
  }

  const { liga, temporadas, rankings } = dados;
  const etapas = temporadas.flatMap((t) => t.etapas);
  const comEtapaVisivel = etapas.some((e) => !e.oculto && e.status !== "RASCUNHO");
  // fora do ar e sem etapa visivel, a pagina so abre com a chave da previa
  const publicada = liga.publicada || comEtapaVisivel;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader
        eyebrow="Liga"
        title={liga.nome}
        description={
          <>
            {liga.rankingId ? (
              <>
                Pontos no ranking{" "}
                <Link href={`/admin/rankings/${liga.rankingId}`} className="font-bold text-ink underline underline-offset-2">
                  {liga.ranking}
                </Link>
              </>
            ) : (
              "Sem ranking: escolha em Editar o ranking que recebe os pontos das etapas"
            )}
            {liga.descricao && <span className="block text-muted">{liga.descricao}</span>}
          </>
        }
        actions={
          !editando && (
            <>
              {etapas.length > 0 && (
                <LinkButton href={`/ligas/${liga.slug}${publicada ? "" : `?previa=${liga.id}`}`} target="_blank" icon={<ExternalLink />}>
                  {publicada ? "Página pública" : "Ver prévia"}
                </LinkButton>
              )}
              {etapas.length > 0 && !publicada && (
                <Button
                  variant="primary"
                  icon={<Globe />}
                  onClick={() => {
                    if (confirm("Abrir a página da liga para todos? Etapas em rascunho ou ocultas aparecem no calendário como inscrições em breve, e ninguém consegue se inscrever nelas.")) {
                      void acaoComAviso({ acao: "publicar", publicada: true });
                    }
                  }}
                >
                  Publicar página
                </Button>
              )}
              {liga.publicada && !comEtapaVisivel && (
                <Button
                  icon={<EyeOff />}
                  onClick={() => {
                    if (confirm("Tirar a página da liga do ar? Quem abrir o link não vai mais encontrar a página.")) {
                      void acaoComAviso({ acao: "publicar", publicada: false });
                    }
                  }}
                >
                  Tirar do ar
                </Button>
              )}
              <Button icon={<Pencil />} onClick={() => setEditando(true)}>
                Editar
              </Button>
              <Button
                variant="danger"
                icon={<Trash2 />}
                onClick={async () => {
                  if (!confirm(`Excluir a liga "${liga.nome}" com as temporadas? Os torneios e os pontos do ranking continuam.`)) return;
                  const res = await fetch(`/api/v1/admin/ligas/${id}`, { method: "DELETE" });
                  if (res.ok) router.push("/admin/ligas");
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

      {editando && (
        <Card className="p-4 sm:p-5">
          <LigaForm
            rankings={rankings}
            inicial={{
              nome: liga.nome,
              descricao: liga.descricao ?? "",
              logoUrl: liga.logoUrl ?? "",
              rankingId: liga.rankingId ?? "",
              repasse: repasseParaForm(liga.repasse),
            }}
            textoBotao="Salvar"
            onCancelar={() => setEditando(false)}
            onSalvar={async (d) => {
              const res = await fetch(`/api/v1/admin/ligas/${id}`, {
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
      )}

      {temporadas.length > 0 && (
        <div className="flex w-fit rounded-[10px] border border-line bg-white p-0.5" role="tablist">
          {(["etapas", "repasse", "acessos"] as const).map((a) => (
            <button
              key={a}
              type="button"
              role="tab"
              aria-selected={aba === a}
              onClick={() => setAba(a)}
              className={cn("h-9 rounded-[8px] px-4 text-[13px] font-bold", aba === a ? "bg-ink text-white" : "text-ink-2 hover:bg-sand")}
            >
              {{ etapas: "Etapas", repasse: "Repasse", acessos: "Acessos" }[a]}
            </button>
          ))}
        </div>
      )}

      {aba === "acessos" && temporadas.length > 0 ? (
        <AcessosLiga ligaId={id} slug={liga.slug} arenas={[...new Set(etapas.map((e) => e.local))]} />
      ) : aba === "repasse" && temporadas.length > 0 ? (
        <RepasseLiga
          liga={liga.nome}
          repasse={liga.repasse}
          temporadas={temporadas}
          onRegistrar={async (etapaId, feitoEm, valor, obs) => {
            await acao({ acao: "repasse", etapaId, feitoEm, valor, obs });
          }}
        />
      ) : temporadas.length === 0 && !novaTemporada ? (
        <EmptyState
          icon={<Flag />}
          title="Crie a primeira temporada"
          description="Uma temporada é o conjunto das etapas dela, com qualquer número de etapas e sem depender do ano."
          action={
            <Button variant="primary" icon={<Plus />} onClick={() => setNovaTemporada(true)}>
              Nova temporada
            </Button>
          }
        />
      ) : (
        [...temporadas].reverse().map((t) => (
          <TemporadaCard
            key={t.id}
            temporada={t}
            temporadas={temporadas}
            rankingId={liga.rankingId}
            acao={acao}
            acaoComAviso={acaoComAviso}
          />
        ))
      )}

      {aba !== "etapas" && temporadas.length > 0 ? null : novaTemporada ? (
        <NomeForm
          inicial={`Temporada ${temporadas.length + 1}`}
          textoBotao="Criar temporada"
          onCancelar={() => setNovaTemporada(false)}
          onSalvar={async (nome) => {
            await acao({ acao: "criarTemporada", nome });
            setNovaTemporada(false);
          }}
        />
      ) : (
        temporadas.length > 0 && (
          <Button icon={<Plus />} onClick={() => setNovaTemporada(true)}>
            Nova temporada
          </Button>
        )
      )}
    </div>
  );
}

function TemporadaCard({
  temporada,
  temporadas,
  rankingId,
  acao,
  acaoComAviso,
}: {
  temporada: Temporada;
  temporadas: Temporada[];
  rankingId: string | null;
  acao: (body: Record<string, unknown>) => Promise<unknown>;
  acaoComAviso: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [adicionando, setAdicionando] = useState(false);
  const [gerando, setGerando] = useState(false);
  const modelos = modelosDaProximaEtapa(temporada, temporadas);
  const [renomeando, setRenomeando] = useState(false);
  const total = temporada.etapas.length;

  return (
    <Card>
      <CardHeader
        title={temporada.nome}
        description={`${textoEtapas(contarEtapas(temporada.etapas))} · ${total} ${total === 1 ? "torneio" : "torneios"}`}
        actions={
          <>
            {!adicionando && !gerando && (
              <>
                {modelos.length > 0 && (
                  <Button variant="primary" icon={<Copy />} onClick={() => setGerando(true)}>
                    Gerar {Math.min(...modelos.map((m) => m.numero))}ª Etapa
                  </Button>
                )}
                <Button variant={modelos.length > 0 ? undefined : "primary"} icon={<Plus />} onClick={() => setAdicionando(true)}>
                  Adicionar torneio
                </Button>
              </>
            )}
            <Button size="sm" variant="ghost" aria-label="Renomear temporada" icon={<Pencil />} onClick={() => setRenomeando(true)} />
            <Button
              size="sm"
              variant="ghost"
              aria-label="Excluir temporada"
              icon={<Trash2 />}
              onClick={() => {
                if (confirm(`Excluir "${temporada.nome}"? As etapas deixam de ser da liga (os torneios e os pontos lançados continuam).`)) {
                  void acaoComAviso({ acao: "excluirTemporada", temporadaId: temporada.id });
                }
              }}
            />
          </>
        }
      />
      {renomeando && (
        <div className="border-b border-line p-4 sm:px-5">
          <NomeForm
            inicial={temporada.nome}
            textoBotao="Salvar"
            onCancelar={() => setRenomeando(false)}
            onSalvar={async (nome) => {
              await acao({ acao: "renomearTemporada", temporadaId: temporada.id, nome });
              setRenomeando(false);
            }}
          />
        </div>
      )}
      {gerando && (
        <GerarEtapa
          modelos={modelos}
          etapas={temporadas.flatMap((t) => t.etapas)}
          onCancelar={() => setGerando(false)}
          onGerar={async (itens) => {
            await acao({ acao: "gerarEtapa", temporadaId: temporada.id, itens });
            setGerando(false);
          }}
        />
      )}
      {adicionando && (
        <AdicionarEtapa
          onCancelar={() => setAdicionando(false)}
          onAdicionar={async (torneioId, nivel) => {
            await acao({ acao: "adicionarEtapa", temporadaId: temporada.id, torneioId, nivel });
            setAdicionando(false);
          }}
        />
      )}
      {total === 0 ? (
        <p className="p-4 text-sm text-muted sm:px-5">Nenhuma etapa ainda. Vincule os torneios desta temporada, inclusive os rascunhos: o primeiro de cada nível forma a 1ª Etapa, o segundo a 2ª, e assim por diante.</p>
      ) : (
        <div className="divide-y divide-line">
          {agruparEtapas(temporada.etapas).map((g) => (
            <section key={g.numero}>
              <h3 className="bg-sand px-4 py-2 text-[13px] font-extrabold text-ink sm:px-5">{g.numero}ª Etapa</h3>
              <ul className="divide-y divide-line">
                {g.torneios.map((e) => (
                  <EtapaLinha key={e.id} etapa={e} temporadas={temporadas} rankingId={rankingId} acao={acao} acaoComAviso={acaoComAviso} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Card>
  );
}

function EtapaLinha({
  etapa,
  temporadas,
  rankingId,
  acao,
  acaoComAviso,
}: {
  etapa: Etapa;
  temporadas: Temporada[];
  rankingId: string | null;
  acao: (body: Record<string, unknown>) => Promise<unknown>;
  acaoComAviso: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [editando, setEditando] = useState(false);
  const [definindo, setDefinindo] = useState(false);
  const [data, setData] = useState("");
  const [nivel, setNivel] = useState(etapa.nivel ?? "");
  const [temporadaId, setTemporadaId] = useState(etapa.temporadaId);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const lancadas = etapa.categorias.filter((c) => c.lancadaEm).length;

  return (
    <li className="px-4 py-3 sm:px-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {etapa.nivel && <Badge tone="dark">Categoria {etapa.nivel}</Badge>}
            <Link href={`/admin/torneios/${etapa.slug}`} className="text-sm font-bold text-ink hover:underline">
              {etapa.torneio}
            </Link>
            <TorneioStatusBadge status={etapa.status} />
          </div>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted">
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="h-3.5 w-3.5" />
              {textoQuando(etapa)}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" />
              {etapa.local}
            </span>
          </p>
          {etapa.categorias.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {etapa.categorias.map((c) => (
                <Badge key={c.id} tone={c.lancadaEm ? "success" : "neutral"}>
                  {c.nome}
                  {c.lancadaEm ? ` → ${c.lancadaEm}` : ""}
                </Badge>
              ))}
            </div>
          )}
        </div>
        <span className="flex shrink-0 items-center gap-1">
          {etapa.semData && (
            <Button size="sm" variant="primary" icon={<CalendarDays />} aria-label="Definir data" onClick={() => setDefinindo(!definindo)}>
              <span className="hidden sm:inline">Definir data</span>
            </Button>
          )}
          <a
            href={`/api/v1/torneios/${etapa.slug}/card-liga?tipo=divulgacao`}
            download={`divulgacao-${etapa.slug}.png`}
            className={buttonClass("secondary", "sm")}
            title="Baixar o card de divulgação da etapa"
          >
            <Download />
            <span className="hidden sm:inline">Divulgação</span>
          </a>
          {rankingId && etapa.categorias.length > 0 && lancadas < etapa.categorias.length && etapa.status !== "RASCUNHO" && (
            <LinkButton size="sm" href={`/admin/rankings/${rankingId}`} icon={<Medal />} title="Lançar os pontos no ranking">
              <span className="hidden sm:inline">Lançar</span>
            </LinkButton>
          )}
          <Button size="sm" variant="ghost" aria-label="Editar nível e temporada" icon={<Pencil />} onClick={() => setEditando(!editando)} />
          <Button
            size="sm"
            variant="ghost"
            aria-label="Tirar da liga"
            icon={<X />}
            onClick={() => {
              if (confirm(`Tirar "${etapa.torneio}" da liga? O torneio e os pontos já lançados continuam.`)) {
                void acaoComAviso({ acao: "removerEtapa", etapaId: etapa.id });
              }
            }}
          />
        </span>
      </div>
      {definindo && etapa.semData && (
        <form
          className="mt-3 flex flex-wrap items-end gap-2 rounded-[12px] bg-sand p-3"
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (!data) return setErro("Informe a data da etapa");
            setSalvando(true);
            setErro(null);
            try {
              await acao({ acao: "definirData", etapaId: etapa.id, data });
              setDefinindo(false);
            } catch (e: any) {
              setErro(e.message);
            } finally {
              setSalvando(false);
            }
          }}
        >
          {erro && <Alert className="w-full">{erro}</Alert>}
          <p className="w-full text-[13px] text-ink-2">Os horários das categorias continuam os mesmos. Se a etapa tiver mais de um dia, informe o primeiro.</p>
          <label className="block space-y-1">
            <span className="block text-[13px] font-bold text-ink">Data</span>
            <input type="date" className={campo.replace("w-full", "w-44")} value={data} onChange={(ev) => setData(ev.target.value)} />
          </label>
          <Button type="submit" variant="primary" disabled={salvando}>
            {salvando ? "Salvando…" : "Salvar data"}
          </Button>
          <Button variant="ghost" onClick={() => setDefinindo(false)}>
            Cancelar
          </Button>
        </form>
      )}
      {editando && (
        <form
          className="mt-3 flex flex-wrap items-end gap-2 rounded-[12px] bg-sand p-3"
          onSubmit={async (ev) => {
            ev.preventDefault();
            setSalvando(true);
            setErro(null);
            try {
              await acao({ acao: "editarEtapa", etapaId: etapa.id, nivel, temporadaId });
              setEditando(false);
            } catch (e: any) {
              setErro(e.message);
            } finally {
              setSalvando(false);
            }
          }}
        >
          {erro && <Alert className="w-full">{erro}</Alert>}
          <NivelCampo valor={nivel} onChange={setNivel} />
          {temporadas.length > 1 && (
            <label className="block space-y-1">
              <span className="text-[13px] font-bold text-ink">Temporada</span>
              <select className={campo.replace("w-full", "w-44")} value={temporadaId} onChange={(ev) => setTemporadaId(ev.target.value)}>
                {temporadas.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Button type="submit" variant="primary" disabled={salvando}>
            {salvando ? "Salvando…" : "Salvar"}
          </Button>
          <Button variant="ghost" onClick={() => setEditando(false)}>
            Cancelar
          </Button>
        </form>
      )}
    </li>
  );
}

function NivelCampo({ valor, onChange }: { valor: string; onChange: (v: string) => void }) {
  return (
    <label className="block space-y-1">
      <span className="text-[13px] font-bold text-ink">Nível</span>
      <input
        className={`${campo.replace("w-full", "w-24")} uppercase`}
        list="liga-niveis"
        value={valor}
        maxLength={20}
        placeholder="D"
        onChange={(e) => onChange(e.target.value)}
      />
      <datalist id="liga-niveis">
        {NIVEIS.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
    </label>
  );
}

function AdicionarEtapa({ onAdicionar, onCancelar }: { onAdicionar: (torneioId: string, nivel: string) => Promise<void>; onCancelar: () => void }) {
  const { id } = useParams<{ id: string }>();
  const [torneios, setTorneios] = useState<TorneioOpcao[] | null>(null);
  const [torneioId, setTorneioId] = useState("");
  const [nivel, setNivel] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/v1/admin/ligas/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "torneios" }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || "Não foi possível carregar os torneios");
        setTorneios(data.torneios);
      })
      .catch((e) => setErro(e.message));
  }, [id]);

  return (
    <form
      className="flex flex-wrap items-end gap-2 border-b border-line bg-sand p-4 sm:px-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!torneioId) return setErro("Escolha o torneio");
        setSalvando(true);
        setErro(null);
        try {
          await onAdicionar(torneioId, nivel);
        } catch (err: any) {
          setErro(err.message);
        } finally {
          setSalvando(false);
        }
      }}
    >
      {erro && <Alert className="w-full">{erro}</Alert>}
      <label className="block min-w-0 flex-1 basis-64 space-y-1">
        <span className="text-[13px] font-bold text-ink">Torneio</span>
        <select className={campo} value={torneioId} onChange={(e) => setTorneioId(e.target.value)} disabled={!torneios}>
          <option value="">{torneios ? "Escolha o torneio" : "Carregando…"}</option>
          {torneios?.map((t) => (
            <option key={t.id} value={t.id}>
              {formatarData(t.dataInicio)} · {t.nome} · {t.local}
            </option>
          ))}
        </select>
      </label>
      <NivelCampo valor={nivel} onChange={setNivel} />
      <Button type="submit" variant="primary" disabled={salvando}>
        {salvando ? "Adicionando…" : "Adicionar"}
      </Button>
      <Button variant="ghost" onClick={onCancelar}>
        Cancelar
      </Button>
    </form>
  );
}

function NomeForm({
  inicial,
  textoBotao,
  onSalvar,
  onCancelar,
}: {
  inicial: string;
  textoBotao: string;
  onSalvar: (nome: string) => Promise<void>;
  onCancelar: () => void;
}) {
  const [nome, setNome] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setSalvando(true);
        setErro(null);
        try {
          await onSalvar(nome);
        } catch (err: any) {
          setErro(err.message);
        } finally {
          setSalvando(false);
        }
      }}
    >
      {erro && <Alert className="w-full">{erro}</Alert>}
      <label className="block min-w-0 flex-1 basis-56 space-y-1">
        <span className="text-[13px] font-bold text-ink">Nome da temporada</span>
        <input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} autoFocus />
      </label>
      <Button type="submit" variant="primary" disabled={salvando}>
        {salvando ? "Salvando…" : textoBotao}
      </Button>
      <Button variant="ghost" onClick={onCancelar}>
        Cancelar
      </Button>
    </form>
  );
}
