"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CreditCard } from "lucide-react";
import { Alert, Badge, Button, Card, CardHeader, type BadgeTone } from "@/components/admin/ui";
import { PRAZOS_VAGA } from "@/lib/vaga-prazo";
import { campo } from "@/components/admin/rankings/ranking-form";

type Status = "PENDENTE" | "PAGA" | "CANCELADA" | "DEVOLVIDA" | "INCERTA";
type Pagamento = {
  id: string;
  pagador: string | null;
  metodo: "PIX" | "CARTAO";
  status: Status;
  valor: number;
  taxa: number | null;
  criadoEm: string;
  pagoEm: string | null;
  itens: { atleta: string; valor: number; problema: "DUPLICADO" | "SEM_INSCRICAO" | "SEM_VAGA" | null }[];
};
type Dados = {
  cobrancaPor: "ARENA" | "PLAY" | "ORGANIZADOR";
  cobrancaFormas: "PIX" | "PIX_CARTAO";
  vagaPrazoHoras: number | null;
  podeMudar: boolean;
  souOrganizador: boolean;
  playDisponivel: boolean;
  organizador: { nome: string; temConta: boolean };
  recebedor: { nome: string; pronto: boolean } | null;
  pagamentos: Pagamento[];
};

const STATUS: Record<Status, { nome: string; tom: BadgeTone }> = {
  PENDENTE: { nome: "Aguardando", tom: "warning" },
  PAGA: { nome: "Pago", tom: "success" },
  CANCELADA: { nome: "Não pago", tom: "neutral" },
  DEVOLVIDA: { nome: "Devolvido", tom: "neutral" },
  INCERTA: { nome: "Conferir no Mercado Pago", tom: "danger" },
};

const BRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const quando = (d: string) => new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Quem cobra as inscricoes do torneio e os pagamentos online recebidos. */
export function CobrancaOnline({ slug, atualizar, onPagamentos }: { slug: string; atualizar: unknown; onPagamentos: () => void }) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [por, setPor] = useState<Dados["cobrancaPor"]>("ARENA");
  const [formas, setFormas] = useState<Dados["cobrancaFormas"]>("PIX");
  const [horas, setHoras] = useState<number | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const pagas = useRef<number | null>(null);
  const avisar = useRef(onPagamentos);
  avisar.current = onPagamentos;
  const url = `/api/v1/torneios/${slug}/cobranca/config`;

  const carregar = useCallback(async () => {
    const res = await fetch(url, { cache: "no-store" });
    const d = await res.json().catch(() => null);
    if (!res.ok) throw new Error(d?.error || "Falha ao carregar a cobrança online");
    setDados(d);
    setPor(d.cobrancaPor);
    setFormas(d.cobrancaFormas);
    setHoras(d.vagaPrazoHoras);
    // a consulta confere os pendentes no Mercado Pago: se algum caiu agora, a lista de atletas muda
    const total = (d as Dados).pagamentos.filter((p) => p.status === "PAGA").length;
    if (pagas.current !== null && total !== pagas.current) avisar.current();
    pagas.current = total;
  }, [url]);

  useEffect(() => {
    carregar().catch((e) => setErro(e.message));
  }, [carregar, atualizar]);

  if (!dados) return erro ? <Alert>{erro}</Alert> : null;
  const online = por !== "ARENA";
  const semConta = por === "ORGANIZADOR" && !dados.organizador.temConta;
  const mudou = por !== dados.cobrancaPor || formas !== dados.cobrancaFormas || (online && horas !== dados.vagaPrazoHoras);
  const problemas = dados.pagamentos.filter((p) => p.status === "INCERTA" || (p.status === "PAGA" && p.itens.some((i) => i.problema)));

  async function salvar() {
    setSalvando(true);
    setErro(null);
    try {
      const res = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cobrancaPor: por, cobrancaFormas: formas, vagaPrazoHoras: online ? horas : null }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error || "Falha ao salvar");
      await carregar();
      // os links de pagamento da lista dependem de quem cobra
      avisar.current();
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Quem cobra as inscrições"
        description={
          dados.cobrancaPor !== "ARENA"
            ? `${dados.recebedor?.nome}, online · ${dados.cobrancaFormas === "PIX_CARTAO" ? "Pix e cartão de crédito à vista" : "só Pix"}${dados.vagaPrazoHoras ? ` · ${dados.vagaPrazoHoras} h para pagar e garantir a vaga` : ""}`
            : "Arena sede, pela comanda dela"
        }
      />
      <div className="space-y-4 p-4 sm:px-5">
        {dados.podeMudar && (
          <div className="flex flex-wrap items-end gap-3">
            <label className="block min-w-0 flex-1 basis-56 space-y-1">
              <span className="text-[13px] font-bold text-ink">Quem cobra</span>
              <select className={campo} value={por} onChange={(e) => setPor(e.target.value as Dados["cobrancaPor"])}>
                <option value="ARENA">Arena sede (comanda)</option>
                <option value="PLAY">Play Na Quadra (online)</option>
                <option value="ORGANIZADOR">Organizador: {dados.organizador.nome} (online)</option>
              </select>
            </label>
            {online && (
              <label className="block min-w-0 flex-1 basis-56 space-y-1">
                <span className="text-[13px] font-bold text-ink">Formas aceitas</span>
                <select className={campo} value={formas} onChange={(e) => setFormas(e.target.value as Dados["cobrancaFormas"])}>
                  <option value="PIX">Só Pix</option>
                  <option value="PIX_CARTAO">Pix e cartão de crédito (à vista)</option>
                </select>
              </label>
            )}
            {online && (
              <label className="block min-w-0 flex-1 basis-56 space-y-1">
                <span className="text-[13px] font-bold text-ink">Prazo para garantir a vaga</span>
                <select className={campo} value={horas ?? ""} onChange={(e) => setHoras(e.target.value ? Number(e.target.value) : null)}>
                  <option value="">Sem prazo</option>
                  {PRAZOS_VAGA.map((h) => (
                    <option key={h} value={h}>
                      {h} horas
                    </option>
                  ))}
                </select>
              </label>
            )}
            <Button variant="primary" disabled={!mudou || salvando || semConta} onClick={() => void salvar()}>
              {salvando ? "Salvando…" : "Salvar"}
            </Button>
          </div>
        )}
        {por === "PLAY" && !dados.playDisponivel && (
          <p className="text-[13px] text-[#8a5a00]">A conta do Mercado Pago do Play Na Quadra ainda não está cadastrada no servidor. Sem ela, não há cobrança online.</p>
        )}
        {semConta && (
          <p className="text-[13px] text-[#8a5a00]">
            {dados.souOrganizador ? (
              <>
                Cadastre primeiro a sua conta do Mercado Pago em{" "}
                <Link href="/admin/recebimentos" className="font-bold underline">
                  Recebimentos
                </Link>
                .
              </>
            ) : (
              <>{dados.organizador.nome} precisa entrar com o próprio login e cadastrar a conta do Mercado Pago em Recebimentos.</>
            )}
          </p>
        )}
        {por === "ORGANIZADOR" && !semConta && (
          <p className="text-[13px] text-ink-2">O valor das inscrições cai direto na conta do Mercado Pago de {dados.organizador.nome}. Não há repasse do Play Na Quadra.</p>
        )}
        {dados.cobrancaPor === "ORGANIZADOR" && dados.recebedor && !dados.recebedor.pronto && (
          <Alert>A conta do Mercado Pago de {dados.recebedor.nome} não está disponível: os atletas não conseguem pagar agora.</Alert>
        )}
        {online && dados.cobrancaPor === "ARENA" && (
          <p className="text-[13px] text-[#8a5a00]">
            A arena deixa de gerar comandas deste torneio. Se ela já gerou alguma, peça para cancelar antes: o atleta seria cobrado duas vezes.
          </p>
        )}
        {online && horas !== null && (
          <p className="text-[13px] text-ink-2">
            A dupla reserva a vaga ao se inscrever e a garante quando um dos dois paga. Passado o prazo, a dupla continua inscrita e pode pagar, mas perde a vaga se a categoria encher e houver outra dupla na lista de espera. Nenhuma vaga cai entre 22h e 9h.
            {dados.vagaPrazoHoras === null && " Vale para as próximas inscrições; quem já está inscrito continua com a vaga."}
          </p>
        )}
        {erro && <Alert>{erro}</Alert>}
        {problemas.length > 0 && (
          <Alert>
            {problemas.length === 1 ? "Um pagamento precisa" : `${problemas.length} pagamentos precisam`} de atenção: confira abaixo e, se for o caso, devolva pelo painel do Mercado Pago.
          </Alert>
        )}

        {dados.pagamentos.length > 0 && (
          <ul className="divide-y divide-line rounded-[12px] border border-line">
            {dados.pagamentos.map((p) => (
              <li key={p.id} className="space-y-1 px-3 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-bold text-ink">
                    {p.metodo === "CARTAO" && <CreditCard className="h-4 w-4" aria-hidden />}
                    {BRL(p.valor)} · {p.metodo === "PIX" ? "Pix" : "Cartão"}
                  </span>
                  <Badge tone={STATUS[p.status].tom}>{STATUS[p.status].nome}</Badge>
                </div>
                <p className="text-[13px] text-ink-2">
                  {p.itens.map((i) => i.atleta).join(", ")}
                  {p.pagador && !(p.itens.length === 1 && p.itens[0].atleta === p.pagador) && ` · por ${p.pagador}`}
                </p>
                <p className="text-xs text-muted">
                  {p.pagoEm ? `Pago em ${quando(p.pagoEm)}` : `Gerado em ${quando(p.criadoEm)}`}
                  {p.taxa != null && ` · taxa ${BRL(p.taxa)}`}
                </p>
                {p.status === "PAGA" &&
                  p.itens
                    .filter((i) => i.problema)
                    .map((i, n) => (
                      <p key={n} className="text-[13px] font-bold text-[#8a5a00]">
                        {i.atleta}: {i.problema === "DUPLICADO" ? "esta inscrição já estava paga" : i.problema === "SEM_VAGA" ? "pagou depois de perder a vaga, e a categoria está cheia" : "a inscrição foi cancelada ou trocou de atleta"} ({BRL(i.valor)} a devolver)
                      </p>
                    ))}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
