"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Check, CheckCircle2, Clock, Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import { textoDoPrazo } from "@/lib/vaga-prazo";
import type { OpcoesPagamento } from "@/services/cobranca-online.service";
import { Cartao, type CartaoHandle } from "./cartao";

type Metodo = "PIX" | "CARTAO";
type Cobranca = {
  id: string;
  metodo: Metodo;
  status: "PENDENTE" | "PAGA" | "CANCELADA" | "DEVOLVIDA" | "INCERTA";
  valor: number;
  atletas: string[];
  pixCopiaCola: string | null;
  expiraEm: string | null;
};
type Opcoes = Omit<OpcoesPagamento, "aberta"> & { aberta: Cobranca | null };
type Item = Opcoes["itens"][number];

const BRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const chave = (i: Item) => `${i.inscricaoId}:${i.usuarioId}`;
const lista = (nomes: string[]) => new Intl.ListFormat("pt-BR").format(nomes);
const mascaraCpf = (v: string) =>
  v.replace(/\D/g, "").slice(0, 11).replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3}\.\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, (m, a, b, pos) => (pos === 8 ? `${a}-${b}` : m));
const campo = "h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900";
const principal = "flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#c2410c] px-4 font-semibold text-white hover:bg-[#9a3412] disabled:opacity-50";

function mensagem(d: any, padrao: string) {
  return typeof d?.error === "string" && d.error !== "Erro interno do servidor" ? d.error : padrao;
}

export function PagarInscricao({ codigo, inicial }: { codigo: string; inicial: Opcoes }) {
  const [dados, setDados] = useState(inicial);
  const [cobranca, setCobranca] = useState<Cobranca | null>(inicial.aberta);
  const url = `/api/public/pagar/${codigo}`;

  const recarregar = useCallback(async () => {
    const res = await fetch(url, { cache: "no-store" }).catch(() => null);
    const d = res?.ok ? await res.json().catch(() => null) : null;
    if (d) setDados(d);
  }, [url]);

  const aPagar = dados.itens.filter((i) => !i.pago && i.valor > 0);
  const pagos = dados.itens.filter((i) => i.pago);

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:py-10">
      <div className="mx-auto max-w-md space-y-4">
        <header className="flex items-center gap-3">
          {dados.torneio.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={dados.torneio.logoUrl} alt="" className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 bg-white object-contain" />
          )}
          <div className="min-w-0">
            <p className="text-sm text-slate-600">Pagamento da inscrição</p>
            <h1 className="text-xl font-bold leading-tight text-[#0c2340]">{dados.torneio.nome}</h1>
            <p className="text-sm text-slate-700">{dados.atleta}</p>
          </div>
        </header>

        {cobranca ? (
          <Acompanhar url={url} cobranca={cobranca} onMudou={setCobranca} onVoltar={() => setCobranca(null)} recarregar={recarregar} restam={aPagar.length > 0} />
        ) : aPagar.length > 0 && dados.online ? (
          <Formulario key={aPagar.map(chave).join()} url={url} dados={dados} itens={aPagar} onCobranca={setCobranca} recarregar={recarregar} />
        ) : dados.semVaga.length > 0 && !dados.itens.length ? null : (
          <SemPagamento dados={dados} pendente={aPagar.length > 0} pago={pagos.length > 0} />
        )}
        {!cobranca && dados.semVaga.map((s) => <SemVaga key={s.inscricaoId} {...s} />)}

        {pagos.length > 0 && !(cobranca?.status === "PAGA") && aPagar.length > 0 && (
          <p className="text-center text-sm text-slate-600">
            Já pago: {lista(pagos.map((i) => `${i.atleta} (${i.categoria})`))}
          </p>
        )}
        <p className="text-center text-xs text-slate-500">Pagamento processado pelo Mercado Pago{dados.recebedor ? ` para ${dados.recebedor}` : ""}.</p>
      </div>
    </div>
  );
}

function Cartaz({ icone, titulo, children }: { icone?: React.ReactNode; titulo: string; children?: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 text-center">
      {icone}
      <h2 className="text-xl font-bold text-[#0c2340]">{titulo}</h2>
      {children}
    </section>
  );
}

const Pago = () => <CheckCircle2 className="mx-auto h-12 w-12 text-green-600" aria-hidden />;

function SemVaga({ categoria, posicao }: { categoria: string; posicao: number | null }) {
  return posicao ? (
    <Cartaz titulo={`${posicao}º na lista de espera`}>
      <p className="text-slate-600">{categoria} está cheia. Se abrir uma vaga, avisamos vocês pelo WhatsApp e pelo app. Não é preciso pagar nada agora.</p>
    </Cartaz>
  ) : (
    <Cartaz titulo="O prazo para pagar terminou">
      <p className="text-slate-600">A vaga de vocês em {categoria} passou para outra dupla. Se ainda quiserem jogar, façam uma nova inscrição no app do atleta.</p>
    </Cartaz>
  );
}

function SemPagamento({ dados, pendente, pago }: { dados: Opcoes; pendente: boolean; pago: boolean }) {
  const texto = "text-slate-600";
  if (dados.torneio.cancelado) return <Cartaz titulo="Este torneio foi cancelado"><p className={texto}>Fale com a organização se você já pagou.</p></Cartaz>;
  if (!pendente && pago) return <Cartaz icone={<Pago />} titulo="Inscrição paga"><p className={texto}>Não há mais nada a pagar neste torneio.</p></Cartaz>;
  if (!pendente) return <Cartaz titulo="Nada a pagar"><p className={texto}>Não encontramos inscrição sua com pagamento pendente. Se isso estiver errado, fale com a organização.</p></Cartaz>;
  if (dados.cobrancaPor === "ARENA") return <Cartaz titulo="Pagamento direto na arena"><p className={texto}>As inscrições deste torneio são cobradas pela arena sede.</p></Cartaz>;
  return <Cartaz titulo="Pagamento indisponível agora"><p className={texto}>Tente de novo mais tarde ou fale com a organização.</p></Cartaz>;
}

function Formulario({ url, dados, itens, onCobranca, recarregar }: { url: string; dados: Opcoes; itens: Item[]; onCobranca: (c: Cobranca) => void; recarregar: () => Promise<void> }) {
  // comeca com a parte de quem abriu o link; se ja pagou a dele, com a da dupla
  const [marcados, setMarcados] = useState(() => new Set((itens.some((i) => i.meu) ? itens.filter((i) => i.meu) : itens).map(chave)));
  const [metodo, setMetodo] = useState<Metodo>("PIX");
  const [cpf, setCpf] = useState("");
  const [email, setEmail] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const cartao = useRef<CartaoHandle>(null);
  const escolhidos = itens.filter((i) => marcados.has(chave(i)));
  const total = escolhidos.reduce((s, i) => s + Math.round(i.valor * 100), 0) / 100;

  async function pagar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;
    setErro(null);
    if (metodo === "CARTAO" && cpf.replace(/\D/g, "").length !== 11) return setErro("Informe o CPF completo.");
    setEnviando(true);
    try {
      const dadosCartao = metodo === "CARTAO" ? await cartao.current?.gerar(cpf) : undefined;
      let res: Response;
      try {
        res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ metodo, cpf: metodo === "CARTAO" ? cpf : undefined, email: email || undefined, cartao: dadosCartao, itens: escolhidos.map((i) => ({ inscricaoId: i.inscricaoId, usuarioId: i.usuarioId })) }),
        });
      } catch {
        throw new Error(metodo === "CARTAO" ? "A conexão caiu durante o pagamento. Recarregue a página e confira antes de tentar de novo." : "Sem conexão. Tente de novo.");
      }
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status === 409) await recarregar();
        throw new Error(mensagem(d, "Não foi possível concluir o pagamento. Tente de novo em instantes."));
      }
      if (d.status === "CANCELADA") throw new Error(metodo === "CARTAO" ? "O cartão foi recusado e nada foi cobrado. Confira os dados, use outro cartão ou pague com Pix." : "Não foi possível gerar o Pix. Tente de novo.");
      onCobranca(d);
      if (d.status === "PAGA") await recarregar();
    } catch (x: any) {
      setErro(x.message);
    } finally {
      setEnviando(false);
    }
  }

  const prazo = itens.map((i) => i.prazo).filter(Boolean).sort((a, b) => +new Date(a!) - +new Date(b!))[0];

  return (
    <form onSubmit={pagar} noValidate className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      {prazo && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
          {new Date(prazo) > new Date() ? (
            <>
              <strong>Pague até {textoDoPrazo(new Date(prazo))}.</strong> Basta um dos dois pagar para garantir a vaga da dupla.
            </>
          ) : (
            <>
              <strong>O prazo para pagar terminou, mas vocês continuam inscritos.</strong> Paguem agora para garantir a vaga: se a categoria encher, ela pode passar para outra dupla.
            </>
          )}
        </p>
      )}
      <fieldset className="space-y-2" disabled={enviando}>
        <legend className="mb-2 font-bold text-[#0c2340]">O que você vai pagar</legend>
        {itens.map((i) => (
          <label key={chave(i)} className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 p-3 has-[:checked]:border-[#0c2340]">
            <input
              type="checkbox"
              className="h-5 w-5 shrink-0 accent-[#0c2340]"
              checked={marcados.has(chave(i))}
              onChange={(e) => {
                const novo = new Set(marcados);
                if (e.target.checked) novo.add(chave(i));
                else novo.delete(chave(i));
                setMarcados(novo);
              }}
            />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-slate-900">{i.atleta}</span>
              <span className="block text-sm text-slate-600">
                {i.categoria}
                {!i.meu && " · sua dupla"}
              </span>
            </span>
            <span className="font-semibold tabular-nums text-slate-900">{BRL(i.valor)}</span>
          </label>
        ))}
      </fieldset>

      {dados.metodos.length > 1 && (
        <fieldset disabled={enviando}>
          <legend className="mb-2 font-bold text-[#0c2340]">Como pagar</legend>
          <div className="grid grid-cols-2 gap-2">
            {dados.metodos.map((m) => (
              <label key={m} className="flex h-12 cursor-pointer items-center justify-center rounded-lg border border-slate-300 text-center text-sm font-semibold text-slate-700 has-[:checked]:border-[#0c2340] has-[:checked]:bg-[#0c2340] has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-offset-2">
                <input type="radio" name="metodo" className="sr-only" checked={metodo === m} onChange={() => { setMetodo(m); setErro(null); }} />
                {m === "PIX" ? "Pix" : "Crédito à vista"}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {metodo === "CARTAO" && dados.chavePublica && <Cartao ref={cartao} chave={dados.chavePublica} />}

      {metodo === "CARTAO" && (
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-slate-700">CPF do titular do cartão</span>
          <input className={campo} inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" value={cpf} onChange={(e) => setCpf(mascaraCpf(e.target.value))} disabled={enviando} />
        </label>
      )}
      {dados.precisaEmail && (
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-slate-700">E-mail para o comprovante</span>
          <input className={campo} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={enviando} />
        </label>
      )}

      {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}
      <button type="submit" className={principal} disabled={enviando || total <= 0}>
        {enviando ? "Aguarde…" : metodo === "PIX" ? `Gerar Pix de ${BRL(total)}` : `Pagar ${BRL(total)}`}
      </button>
    </form>
  );
}

function Acompanhar({ url, cobranca, onMudou, onVoltar, recarregar, restam }: { url: string; cobranca: Cobranca; onMudou: (c: Cobranca) => void; onVoltar: () => void; recarregar: () => Promise<void>; restam: boolean }) {
  const [qr, setQr] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [conferindo, setConferindo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const { id, status, pixCopiaCola } = cobranca;

  const conferir = useCallback(async () => {
    const res = await fetch(`${url}/cobrancas/${id}`, { cache: "no-store" }).catch(() => null);
    const c: Cobranca | null = res?.ok ? await res.json().catch(() => null) : null;
    if (!c) return null;
    if (c.status !== "PENDENTE") {
      await recarregar();
      onMudou(c);
    }
    return c.status;
  }, [url, id, recarregar, onMudou]);

  // aviso do banco leva segundos: confere enquanto a pagina esta aberta e ao voltar do app do banco
  useEffect(() => {
    if (status !== "PENDENTE") return;
    let timer: ReturnType<typeof setTimeout>;
    let vivo = true;
    const inicio = Date.now();
    const passo = async () => {
      if (!document.hidden) await conferir();
      if (vivo) timer = setTimeout(passo, Date.now() - inicio < 5 * 60_000 ? 5_000 : 20_000);
    };
    timer = setTimeout(passo, 4_000);
    const voltou = () => !document.hidden && void conferir();
    document.addEventListener("visibilitychange", voltou);
    return () => {
      vivo = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", voltou);
    };
  }, [status, conferir]);

  useEffect(() => {
    if (pixCopiaCola) QRCode.toString(pixCopiaCola, { type: "svg", margin: 1 }).then((svg) => setQr(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`), () => setQr(null));
  }, [pixCopiaCola]);

  const quem = `${BRL(cobranca.valor)} · ${lista(cobranca.atletas)}`;
  const voltar = (texto: string) => (
    <button type="button" onClick={onVoltar} className="min-h-11 text-sm font-semibold text-[#0c2340] underline underline-offset-4">
      {texto}
    </button>
  );

  if (status === "PAGA")
    return (
      <Cartaz icone={<Pago />} titulo="Pagamento confirmado">
        <p className="text-slate-600">{quem}</p>
        {restam && voltar("Pagar outra inscrição")}
      </Cartaz>
    );
  if (status !== "PENDENTE")
    return (
      <Cartaz titulo={status === "DEVOLVIDA" ? "Pagamento devolvido" : cobranca.metodo === "CARTAO" ? "Cartão recusado" : "Este Pix não vale mais"}>
        {status === "CANCELADA" && <p className="text-slate-600">Nada foi cobrado.</p>}
        {restam && voltar("Pagar de novo")}
      </Cartaz>
    );
  if (cobranca.metodo === "CARTAO")
    return (
      <Cartaz icone={<Clock className="mx-auto h-12 w-12 text-amber-600" aria-hidden />} titulo="Pagamento em análise">
        <p className="text-slate-600">{quem}</p>
        <p className="text-slate-600">O Mercado Pago está conferindo o cartão. Não pague de novo: a inscrição é confirmada sozinha quando sair a aprovação.</p>
      </Cartaz>
    );

  return (
    <Cartaz titulo="Pague com Pix">
      <p className="text-slate-600">{quem}</p>
      {pixCopiaCola ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr && <img src={qr} alt="QR Code do Pix" className="mx-auto h-56 w-56" />}
          <p className="text-sm text-slate-600">Leia o QR Code no app do seu banco ou copie o código e use Pix Copia e Cola.</p>
          <p className="break-all rounded-lg bg-slate-50 p-3 text-left font-mono text-xs text-slate-700">{pixCopiaCola}</p>
          <button
            type="button"
            className={principal}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(pixCopiaCola);
                setCopiado(true);
                setTimeout(() => setCopiado(false), 2500);
              } catch {
                setAviso("Não deu para copiar. Selecione o código acima.");
              }
            }}
          >
            {copiado ? <Check className="h-5 w-5" aria-hidden /> : <Copy className="h-5 w-5" aria-hidden />}
            {copiado ? "Código copiado" : "Copiar código Pix"}
          </button>
        </>
      ) : (
        <p className="text-slate-600">O código ainda não chegou. Volte e gere de novo.</p>
      )}
      <button
        type="button"
        disabled={conferindo}
        className={cn(principal, "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50")}
        onClick={async () => {
          setConferindo(true);
          setAviso(null);
          const s = await conferir();
          setConferindo(false);
          if (s === "PENDENTE") setAviso("O pagamento ainda não apareceu. Costuma levar alguns segundos.");
          else if (!s) setAviso("Não deu para conferir agora. Tente de novo.");
        }}
      >
        {conferindo ? "Conferindo…" : "Já paguei"}
      </button>
      <p aria-live="polite" className="text-sm text-slate-600">
        {aviso ?? "Esta página confirma sozinha quando o Pix cair."}
      </p>
      {cobranca.expiraEm && (
        <p className="text-xs text-slate-500">
          Vale até {new Date(cobranca.expiraEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
        </p>
      )}
      {voltar("Mudar o que vou pagar")}
    </Cartaz>
  );
}
