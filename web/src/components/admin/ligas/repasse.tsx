"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, Undo2, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { Alert, Badge, Button, Card, CardHeader, EmptyState } from "@/components/admin/ui";
import { campo, formatarData } from "@/components/admin/rankings/ranking-form";
import { textoQuando } from "@/lib/etapas-liga";

export type Repasse = { arena: number; operacao: number; plataforma: number };
export type FinanceiroEtapa = { inscricoes: number; pagas: number; recebido: number; aReceber: number; taxa: number };
export type EtapaRepasse = {
  id: string;
  numero: number;
  nivel: string | null;
  torneio: string;
  slug: string;
  dias: string[];
  semData: boolean;
  local: string;
  /** quem recebeu dos atletas: quem recebe repassa a parte do outro */
  cobrancaPor: "ARENA" | "PLAY";
  repasseFeitoEm: string | null;
  /** total ja repassado, no sentido de quem cobrou para o outro */
  repasseValor: number;
  repasseObs: string | null;
  financeiro: FinanceiroEtapa;
};
export type TemporadaRepasse = { id: string; nome: string; etapas: EtapaRepasse[] };

const BRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function hoje() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

/** Divisao de uma etapa: cada inscricao paga (por atleta) gera a parte da arena, da operacao e da plataforma. */
export function calcularRepasse(f: FinanceiroEtapa, r: Repasse) {
  const arena = f.pagas * r.arena;
  const operacao = f.pagas * r.operacao;
  const plataforma = f.pagas * r.plataforma;
  const diferenca = Math.round((f.recebido - (arena + operacao + plataforma)) * 100) / 100;
  return { arena, operacao, plataforma, diferenca };
}

/** Quanto muda de maos: quem cobrou fica com a sua parte e repassa a do outro. */
function acerto(e: EtapaRepasse, r: Repasse) {
  const c = calcularRepasse(e.financeiro, r);
  return e.cobrancaPor === "PLAY" ? { ...c, repassar: c.arena } : { ...c, repassar: c.operacao + c.plataforma };
}

function extrato(liga: string, temporada: string, e: EtapaRepasse, r: Repasse) {
  const c = acerto(e, r);
  const play = e.cobrancaPor === "PLAY";
  return [
    `*${liga} · ${temporada} · ${e.numero}ª Etapa${e.nivel ? ` · Categoria ${e.nivel}` : ""}*`,
    `${e.torneio} · ${textoQuando(e)}`,
    `Arena sede: ${e.local}`,
    "",
    `Inscrições cobradas por: ${play ? "Play Na Quadra" : "arena sede"}`,
    `Inscrições pagas: ${e.financeiro.pagas} · Recebido: ${BRL(e.financeiro.recebido)}`,
    `${play ? "Repasse à arena" : "Parte da arena"} (${e.financeiro.pagas} × ${BRL(r.arena)}): ${play ? `*${BRL(c.arena)}*` : BRL(c.arena)}`,
    `Operação/troféus: ${BRL(c.operacao)}`,
    `Plataforma: ${BRL(c.plataforma)}`,
    ...(play ? [] : [`Repasse da arena ao Play Na Quadra: *${BRL(c.repassar)}*`]),
    ...(e.financeiro.aReceber > 0 ? [`Ainda a receber dos atletas: ${BRL(e.financeiro.aReceber)}`] : []),
    ...(e.repasseFeitoEm ? [`Repassado em ${formatarData(e.repasseFeitoEm)}: ${BRL(e.repasseValor)}${e.repasseObs ? ` · ${e.repasseObs}` : ""}`] : []),
  ].join("\n");
}

/** Repasse de cada etapa a arena sede, com totais por arena da temporada. */
export function RepasseLiga({
  liga,
  repasse,
  temporadas,
  onRegistrar,
}: {
  liga: string;
  repasse: Repasse | null;
  temporadas: TemporadaRepasse[];
  onRegistrar: (etapaId: string, feitoEm: string, valor: number, obs: string) => Promise<void>;
}) {
  if (!repasse) {
    return (
      <EmptyState
        icon={<Wallet />}
        title="Defina a divisão do repasse"
        description="Em Editar, informe quanto de cada inscrição paga vai para a arena sede, a operação e a plataforma."
      />
    );
  }
  if (!temporadas.some((t) => t.etapas.length)) {
    return <EmptyState icon={<Wallet />} title="Nenhuma etapa ainda" description="Vincule os torneios às temporadas para ver o repasse de cada etapa." />;
  }
  return (
    <>
      {[...temporadas].reverse().map((t) => (
        <TemporadaRepasseCard key={t.id} liga={liga} repasse={repasse} temporada={t} onRegistrar={onRegistrar} />
      ))}
    </>
  );
}

function TemporadaRepasseCard({
  liga,
  repasse,
  temporada,
  onRegistrar,
}: {
  liga: string;
  repasse: Repasse;
  temporada: TemporadaRepasse;
  onRegistrar: (etapaId: string, feitoEm: string, valor: number, obs: string) => Promise<void>;
}) {
  const porArena = new Map<string, { nome: string; total: number; repassado: number; deve: number; pagou: number }>();
  let operacao = 0;
  let plataforma = 0;
  let taxa = 0;
  for (const e of temporada.etapas) {
    const c = acerto(e, repasse);
    // o local e texto livre do torneio: ignora espacos e maiusculas para nao separar a mesma arena
    const nome = e.local.trim().replace(/\s+/g, " ");
    const a = porArena.get(nome.toLowerCase()) ?? { nome, total: 0, repassado: 0, deve: 0, pagou: 0 };
    if (e.cobrancaPor === "PLAY") {
      a.total += c.arena;
      a.repassado += e.repasseValor;
    } else {
      a.deve += c.repassar;
      a.pagou += e.repasseValor;
    }
    porArena.set(nome.toLowerCase(), a);
    operacao += c.operacao;
    plataforma += c.plataforma;
    taxa += e.financeiro.taxa;
  }

  return (
    <Card>
      <CardHeader
        title={`${temporada.nome} · Repasse`}
        description={`Por inscrição paga: ${BRL(repasse.arena)} arena · ${BRL(repasse.operacao)} operação · ${BRL(repasse.plataforma)} plataforma`}
      />
      {temporada.etapas.length === 0 ? (
        <p className="p-4 text-sm text-muted sm:px-5">Nenhuma etapa nesta temporada.</p>
      ) : (
        <>
          <ul className="divide-y divide-line">
            {temporada.etapas.map((e) => (
              <EtapaRepasseLinha
                key={e.id}
                etapa={e}
                repasse={repasse}
                textoExtrato={extrato(liga, temporada.nome, e, repasse)}
                onRegistrar={onRegistrar}
              />
            ))}
          </ul>
          <div className="space-y-2 border-t border-line bg-sand px-4 py-4 sm:px-5">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-muted">Totais da temporada</p>
            <ul className="space-y-1">
              {[...porArena.entries()].map(([chave, v]) => (
                <li key={chave} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                  <span className="font-bold text-ink">{v.nome}</span>
                  <span className="flex flex-col text-ink-2 sm:items-end">
                    {(v.total > 0 || v.repassado > 0 || !(v.deve || v.pagou)) && <SaldoArena rotulo="A arena recebe" total={v.total} feito={v.repassado} />}
                    {(v.deve > 0 || v.pagou > 0) && <SaldoArena rotulo="A arena repassa" total={v.deve} feito={v.pagou} />}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-sm text-ink-2">
              Operação/troféus <span className="font-bold text-ink">{BRL(operacao)}</span> · Plataforma{" "}
              <span className="font-bold text-ink">{BRL(plataforma)}</span>
              {taxa > 0 && (
                <>
                  {" "}
                  · Taxa do Mercado Pago <span className="font-bold text-ink">{BRL(taxa)}</span>
                </>
              )}
            </p>
          </div>
        </>
      )}
    </Card>
  );
}

function SaldoArena({ rotulo, total, feito }: { rotulo: string; total: number; feito: number }) {
  const falta = Math.round((total - feito) * 100) / 100;
  return (
    <span>
      {rotulo} <span className="font-bold text-ink">{BRL(total)}</span>
      {falta > 0 ? (
        <span className="text-[#8a5a00]"> · falta repassar {BRL(falta)}</span>
      ) : (
        feito > 0 && <span className="text-[#17663f]"> · repassado{falta < 0 && ` ${BRL(-falta)} a mais`}</span>
      )}
    </span>
  );
}

function Valor({ rotulo, valor, destaque }: { rotulo: string; valor: string; destaque?: boolean }) {
  return (
    <div className={cn("rounded-[10px] px-3 py-2", destaque ? "bg-ink text-white" : "bg-sand")}>
      <p className={cn("text-[11px] font-bold", destaque ? "text-white/70" : "text-muted")}>{rotulo}</p>
      <p className="font-display text-lg font-bold leading-tight">{valor}</p>
    </div>
  );
}

function EtapaRepasseLinha({
  etapa,
  repasse,
  textoExtrato,
  onRegistrar,
}: {
  etapa: EtapaRepasse;
  repasse: Repasse;
  textoExtrato: string;
  onRegistrar: (etapaId: string, feitoEm: string, valor: number, obs: string) => Promise<void>;
}) {
  const [marcando, setMarcando] = useState(false);
  const [data, setData] = useState(hoje());
  const [obs, setObs] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const f = etapa.financeiro;
  const c = acerto(etapa, repasse);
  const play = etapa.cobrancaPor === "PLAY";
  // inscricoes pagas (ou canceladas) depois do repasse mudam o valor
  const falta = Math.round((c.repassar - etapa.repasseValor) * 100) / 100;

  async function registrar(feitoEm: string, observacao: string) {
    setSalvando(true);
    setErro(null);
    try {
      await onRegistrar(etapa.id, feitoEm, feitoEm ? c.repassar : 0, observacao);
      setMarcando(false);
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <li className="space-y-3 px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-muted">
            {etapa.numero}ª Etapa
            {etapa.nivel && ` · Categoria ${etapa.nivel}`} · {textoQuando(etapa)}
          </p>
          <Link href={`/admin/torneios/${etapa.slug}/cobranca`} className="text-sm font-bold text-ink hover:underline">
            {etapa.torneio}
          </Link>
          <p className="text-xs text-muted">
            {etapa.local} · {play ? "cobrança do Play Na Quadra" : "cobrança da arena"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {etapa.repasseFeitoEm ? (
            <Badge tone={falta === 0 ? "success" : "warning"}>
              {BRL(etapa.repasseValor)} em {formatarData(etapa.repasseFeitoEm)}
            </Badge>
          ) : (
            f.pagas > 0 && <Badge tone="warning">Repasse pendente</Badge>
          )}
          <Button
            size="sm"
            icon={copiado ? <Check /> : <Copy />}
            onClick={async () => {
              await navigator.clipboard.writeText(textoExtrato);
              setCopiado(true);
              setTimeout(() => setCopiado(false), 2000);
            }}
          >
            {copiado ? "Copiado" : "Copiar extrato"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Valor rotulo={`Recebido · ${f.pagas} de ${f.inscricoes} pagas`} valor={BRL(f.recebido)} />
        <Valor rotulo="Arena sede" valor={BRL(c.arena)} destaque={play} />
        <Valor rotulo="Operação/troféus" valor={BRL(c.operacao)} />
        <Valor rotulo="Plataforma" valor={BRL(c.plataforma)} />
      </div>

      {f.pagas > 0 && (
        <p className="text-[13px] text-ink-2">
          {play ? "O Play Na Quadra recebeu dos atletas e repassa à arena " : "A arena recebeu dos atletas e repassa ao Play Na Quadra "}
          <span className="font-bold text-ink">{BRL(c.repassar)}</span>.
          {f.taxa > 0 && ` Taxa do Mercado Pago: ${BRL(f.taxa)}, sai da parte da plataforma, que fica com ${BRL(c.plataforma - f.taxa)}.`}
        </p>
      )}

      {f.aReceber > 0 && (
        <p className="text-[13px] text-[#8a5a00]">
          {f.inscricoes - f.pagas} {f.inscricoes - f.pagas === 1 ? "inscrição ainda não paga" : "inscrições ainda não pagas"} ({BRL(f.aReceber)}): entram no
          repasse quando forem pagas.
        </p>
      )}
      {c.diferenca !== 0 && (
        <p className="text-[13px] text-[#8a5a00]">
          O recebido está {BRL(Math.abs(c.diferenca))} {c.diferenca > 0 ? "acima" : "abaixo"} da divisão: há inscrição paga com valor diferente de{" "}
          {BRL(repasse.arena + repasse.operacao + repasse.plataforma)} (desconto, cortesia ou valor da categoria). Confira na cobrança do torneio.
        </p>
      )}
      {etapa.repasseFeitoEm && falta !== 0 && (
        <p className="text-[13px] font-bold text-[#8a5a00]">
          {falta > 0
            ? `Falta repassar ${BRL(falta)}: entrou pagamento depois do repasse.`
            : `Foram repassados ${BRL(-falta)} a mais: houve cancelamento ou devolução depois do repasse.`}
        </p>
      )}
      {etapa.repasseObs && <p className="text-[13px] text-ink-2">Obs.: {etapa.repasseObs}</p>}

      {erro && <Alert>{erro}</Alert>}
      {marcando ? (
        <form
          className="flex flex-wrap items-end gap-2 rounded-[12px] bg-sand p-3"
          onSubmit={(ev) => {
            ev.preventDefault();
            void registrar(data, obs);
          }}
        >
          <label className="block space-y-1">
            <span className="text-[13px] font-bold text-ink">Data do repasse</span>
            <input type="date" className={campo.replace("w-full", "w-44")} value={data} onChange={(e) => setData(e.target.value)} />
          </label>
          <label className="block min-w-0 flex-1 basis-56 space-y-1">
            <span className="text-[13px] font-bold text-ink">Observação (opcional)</span>
            <input className={campo} value={obs} placeholder="Pix, comprovante, ajuste…" onChange={(e) => setObs(e.target.value)} />
          </label>
          <Button type="submit" variant="primary" disabled={salvando || !data}>
            {salvando ? "Salvando…" : `Confirmar ${BRL(etapa.repasseFeitoEm ? falta : c.repassar)}`}
          </Button>
          <Button variant="ghost" onClick={() => setMarcando(false)}>
            Cancelar
          </Button>
        </form>
      ) : etapa.repasseFeitoEm ? (
        <div className="flex flex-wrap gap-2">
          {falta > 0 && (
            <Button
              size="sm"
              variant="dark"
              icon={<Check />}
              onClick={() => {
                setObs(etapa.repasseObs ?? "");
                setMarcando(true);
              }}
            >
              Registrar a diferença
            </Button>
          )}
        <Button
          size="sm"
          variant="ghost"
          icon={<Undo2 />}
          disabled={salvando}
          onClick={() => {
            if (confirm("Desfazer o registro do repasse desta etapa?")) void registrar("", "");
          }}
        >
          Desfazer repasse
        </Button>
        </div>
      ) : (
        f.pagas > 0 && (
          <Button size="sm" variant="dark" icon={<Check />} onClick={() => setMarcando(true)}>
            {play ? "Registrar repasse à arena" : "Registrar repasse da arena"}
          </Button>
        )
      )}
    </li>
  );
}
