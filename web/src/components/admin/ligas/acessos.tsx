"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Link2, RefreshCw } from "lucide-react";
import { Alert, Button, Card, CardHeader, EmptyState, StatCard } from "@/components/admin/ui";
import { campo } from "@/components/admin/rankings/ranking-form";
import { cn } from "@/lib/utils";
import type { ResumoAcessos } from "@/services/liga-acessos.service";

const PERIODOS = [
  { dias: 1, nome: "Hoje" },
  { dias: 7, nome: "7 dias" },
  { dias: 30, nome: "30 dias" },
  { dias: 0, nome: "Tudo" },
];

const hoje = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const somarDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const diaCurto = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const semNumero = (arena: string) => arena.replace(/\s*-\s*\d+$/, "");

/** Mesma regra do servidor (marcaDoLink): so letras, numeros e hifen. */
const marca = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-+|-+$/g, "");

/** Acessos da pagina publica da liga, com os links de divulgacao. */
export function AcessosLiga({ ligaId, slug, arenas }: { ligaId: string; slug: string; arenas: string[] }) {
  const [dias, setDias] = useState(7);
  const [dados, setDados] = useState<ResumoAcessos | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [vez, setVez] = useState(0);

  useEffect(() => {
    let vale = true;
    setErro(null);
    fetch(`/api/v1/admin/ligas/${ligaId}/acessos${dias ? `?dias=${dias}` : ""}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!r.ok) throw new Error(d?.error || "Não foi possível carregar os acessos");
        if (vale) setDados(d);
      })
      .catch((e: Error) => vale && setErro(e.message));
    return () => {
      vale = false;
    };
  }, [ligaId, dias, vez]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex w-fit rounded-[10px] border border-line bg-white p-0.5" role="group" aria-label="Período">
          {PERIODOS.map((p) => (
            <button
              key={p.dias}
              type="button"
              aria-pressed={dias === p.dias}
              onClick={() => setDias(p.dias)}
              className={cn("h-9 rounded-[8px] px-3 text-[13px] font-bold", dias === p.dias ? "bg-ink text-white" : "text-ink-2 hover:bg-sand")}
            >
              {p.nome}
            </button>
          ))}
        </div>
        <Button icon={<RefreshCw />} onClick={() => setVez((v) => v + 1)}>
          Atualizar
        </Button>
      </div>

      {erro && <Alert>{erro}</Alert>}
      {!dados ? !erro && <p className="text-sm text-muted">Carregando…</p> : <Numeros dados={dados} dias={dias} />}
      <LinksDivulgacao slug={slug} arenas={arenas} />
    </div>
  );
}

function Numeros({ dados: d, dias }: { dados: ResumoAcessos; dias: number }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Visitantes" value={d.visitantes} hint={d.visitantes ? `${Math.round((d.celular / d.visitantes) * 100)}% pelo celular` : undefined} />
        <StatCard label="Visitas" value={d.visitas} />
        <StatCard label="Tocaram em Inscrever" value={d.tocaram} hint={d.visitantes ? `${Math.round((d.tocaram / d.visitantes) * 100)}% dos visitantes` : undefined} />
        <StatCard label="Duplas inscritas" value={d.inscricoes} hint="no período, por qualquer caminho" />
      </div>

      {!d.desde ? (
        <Card>
          <EmptyState title="Ainda sem visitas" description="Os números aparecem aqui assim que alguém abrir a página pública da liga." />
        </Card>
      ) : (
        <>
          {dias !== 1 && <PorDia dados={d} dias={dias} />}
          <div className="grid gap-5 lg:grid-cols-2">
            <Origens origens={d.origens} />
            <Card>
              <CardHeader title="Por etapa" description="Pessoas que tocaram em cada botão e duplas inscritas no período" />
              <div className="overflow-x-auto px-4 py-2 sm:px-5">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted">
                    <tr>
                      <th className="py-2 pr-2 font-semibold">Etapa</th>
                      <th className="px-2 py-2 text-right font-semibold">Detalhes</th>
                      <th className="px-2 py-2 text-right font-semibold">Inscrever</th>
                      <th className="py-2 pl-2 text-right font-semibold">Duplas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.etapas.map((e) => (
                      <tr key={e.id} className="border-t border-line">
                        <td className="py-2.5 pr-2">
                          <span className="block font-bold text-ink">{e.nivel ? `Categoria ${e.nivel}` : semNumero(e.local)}</span>
                          {e.nivel && <span className="block text-xs text-muted">{semNumero(e.local)}</span>}
                        </td>
                        <td className="px-2 text-right tabular-nums">{e.detalhes}</td>
                        <td className="px-2 text-right tabular-nums">{e.tocaram}</td>
                        <td className="pl-2 text-right font-bold tabular-nums">{e.inscricoes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {d.etapas.length === 0 && <p className="py-4 text-sm text-muted">Nenhuma etapa com inscrições abertas.</p>}
              </div>
            </Card>
          </div>
          <p className="text-xs text-muted">
            Contando desde {diaCurto(d.desde)}. O número de visitantes é aproximado: quem usa dois aparelhos, ou volta em outro dia, conta de novo. Quem está logado como administrador ou organizador não entra na conta.
          </p>
        </>
      )}
    </>
  );
}

/** Uma barra por dia; dias sem visita aparecem vazios. */
function PorDia({ dados: d, dias }: { dados: ResumoAcessos; dias: number }) {
  const [foco, setFoco] = useState<number | null>(null);
  const fim = hoje();
  const primeiro = dias ? somarDias(fim, 1 - dias) : d.desde!;
  const mapa = new Map(d.porDia.map((p) => [p.dia, p]));
  const lista: ResumoAcessos["porDia"] = [];
  for (let dia = primeiro; dia <= fim; dia = somarDias(dia, 1)) lista.push(mapa.get(dia) ?? { dia, visitas: 0, visitantes: 0 });
  const maior = Math.max(1, ...lista.map((p) => p.visitantes));
  const passo = Math.ceil(lista.length / 7);
  const mostrado = foco === null ? null : lista[foco];

  return (
    <Card>
      <CardHeader
        title="Visitantes por dia"
        description={
          mostrado
            ? `${diaCurto(mostrado.dia)}: ${plural(mostrado.visitantes, "visitante", "visitantes")}, ${plural(mostrado.visitas, "visita", "visitas")}`
            : `Maior dia: ${plural(maior === 1 && !d.visitantes ? 0 : maior, "visitante", "visitantes")}. Toque numa barra para ver o dia.`
        }
      />
      <div className="px-4 pb-4 pt-5 sm:px-5">
        <ul className="flex h-40 items-end gap-0.5 border-b border-line" onMouseLeave={() => setFoco(null)}>
          {lista.map((p, i) => (
            <li key={p.dia} className="h-full min-w-0 flex-1">
              <button
                type="button"
                aria-label={`${diaCurto(p.dia)}: ${plural(p.visitantes, "visitante", "visitantes")}`}
                onMouseEnter={() => setFoco(i)}
                onFocus={() => setFoco(i)}
                onClick={() => setFoco(i)}
                className="flex h-full w-full flex-col items-center justify-end"
              >
                {lista.length <= 10 && p.visitantes > 0 && <span className="mb-1 text-xs font-bold tabular-nums text-ink-2">{p.visitantes}</span>}
                <span
                  className={cn("w-full max-w-10 rounded-t", foco === i ? "bg-ocean-strong" : "bg-ocean")}
                  style={{ height: p.visitantes ? `max(3px, ${(p.visitantes / maior) * 84}%)` : 0 }}
                />
              </button>
            </li>
          ))}
        </ul>
        <div aria-hidden className="mt-1.5 flex gap-0.5 text-[11px] text-muted">
          {lista.map((p, i) => (
            <span key={p.dia} className="flex min-w-0 flex-1 justify-center overflow-visible whitespace-nowrap">
              {(lista.length - 1 - i) % passo === 0 ? diaCurto(p.dia) : ""}
            </span>
          ))}
        </div>
      </div>
    </Card>
  );
}

function Origens({ origens }: { origens: ResumoAcessos["origens"] }) {
  const maior = Math.max(1, ...origens.map((o) => o.visitantes));
  return (
    <Card>
      <CardHeader title="De onde vieram" description="Visitantes e, entre eles, quantos tocaram em Inscrever" />
      <ul className="space-y-3.5 px-4 py-4 sm:px-5">
        {origens.map((o) => (
          <li key={`${o.link}-${o.nome}`}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-1.5 font-bold text-ink">
                {o.link && <Link2 className="h-3.5 w-3.5 shrink-0 text-muted" aria-label="Link de divulgação" />}
                <span className="truncate">{o.link ? o.nome.replaceAll("-", " ") : o.nome}</span>
              </span>
              <span className="shrink-0 text-xs text-ink-2">
                <strong className="text-sm tabular-nums text-ink">{o.visitantes}</strong>
                {o.tocaram > 0 && ` · ${plural(o.tocaram, "tocou", "tocaram")} em Inscrever`}
              </span>
            </div>
            <div className="mt-1.5 h-2 rounded bg-sand-2">
              <div className="h-2 rounded bg-ocean" style={{ width: `${(o.visitantes / maior) * 100}%` }} />
            </div>
          </li>
        ))}
        {origens.length === 0 && <li className="text-sm text-muted">Sem visitas no período.</li>}
      </ul>
    </Card>
  );
}

function LinksDivulgacao({ slug, arenas }: { slug: string; arenas: string[] }) {
  const [copiado, setCopiado] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [base, setBase] = useState("");
  useEffect(() => setBase(`${window.location.origin}/ligas/${slug}`), [slug]);

  const copiar = useCallback(
    async (rotulo: string) => {
      const link = `${base}?de=${marca(rotulo)}`;
      try {
        await navigator.clipboard.writeText(link);
        setCopiado(rotulo);
        setTimeout(() => setCopiado(null), 2500);
      } catch {
        window.prompt("Copie o link:", link);
      }
    },
    [base],
  );

  const prontos = ["Story", "Vídeo", "Bio do Instagram", "WhatsApp", ...arenas.map(semNumero)];
  return (
    <Card>
      <CardHeader title="Links de divulgação" description="Use um link em cada lugar: o painel mostra quantas pessoas cada um trouxe." />
      <div className="space-y-4 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap gap-2">
          {prontos.map((r) => (
            <Button key={r} size="sm" icon={copiado === r ? <Check /> : <Copy />} onClick={() => void copiar(r)}>
              {copiado === r ? "Link copiado" : r}
            </Button>
          ))}
        </div>
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (marca(nome)) void copiar(nome.trim());
          }}
        >
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            maxLength={40}
            aria-label="Nome do novo link"
            placeholder="Outro lugar. Ex.: grupo da escola"
            className={cn(campo, "sm:max-w-xs")}
          />
          <Button type="submit" disabled={!marca(nome)} icon={copiado && copiado === nome.trim() ? <Check /> : <Copy />}>
            {copiado && copiado === nome.trim() ? "Link copiado" : "Copiar link"}
          </Button>
        </form>
        {marca(nome) && <p className="break-all text-xs text-muted">{`${base}?de=${marca(nome)}`}</p>}
      </div>
    </Card>
  );
}
