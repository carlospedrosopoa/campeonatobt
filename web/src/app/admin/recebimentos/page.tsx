"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Wallet } from "lucide-react";
import { Alert, Badge, Button, Card, CardHeader, PageHeader } from "@/components/admin/ui";
import { campo } from "@/components/admin/rankings/ranking-form";

type Dados = {
  disponivel: boolean;
  conta: { apelido: string | null; mpContaId: string | null; publicKey: string | null; atualizadoEm: string } | null;
};

const URL_API = "/api/v1/admin/conta-recebimento";
const URL_AVISO = "https://payhub.playnaquadra.com.br/api/payments/webhook-mercadopago";
const VAZIO = { publicKey: "", token: "", webhookSecret: "" };

const CAMPOS: { nome: keyof typeof VAZIO; rotulo: string; dica: string; segredo: boolean }[] = [
  { nome: "publicKey", rotulo: "Public Key", dica: "APP_USR-…", segredo: false },
  { nome: "token", rotulo: "Access Token", dica: "APP_USR-…", segredo: true },
  { nome: "webhookSecret", rotulo: "Assinatura secreta do webhook", dica: "Aparece depois de salvar o webhook", segredo: true },
];

export default function RecebimentosPage() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [form, setForm] = useState(VAZIO);
  const [editando, setEditando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  async function chamar(init?: RequestInit) {
    const res = await fetch(URL_API, { cache: "no-store", ...init });
    const d = await res.json().catch(() => null);
    if (!res.ok) throw new Error(d?.error || "Não foi possível carregar a conta");
    setDados(d);
  }

  useEffect(() => {
    chamar().catch((e) => setErro(e.message));
  }, []);

  async function enviar(init: RequestInit) {
    setSalvando(true);
    setErro(null);
    try {
      await chamar(init);
      setForm(VAZIO);
      setEditando(false);
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  }

  const conta = dados?.conta;
  const mostrarForm = dados?.disponivel && (!conta || editando);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Recebimentos" description="Receba as inscrições dos seus torneios direto na sua conta do Mercado Pago." />
      {erro && <Alert>{erro}</Alert>}
      {dados && !dados.disponivel && <Alert>O cadastro de contas ainda não está disponível. Fale com o Play Na Quadra.</Alert>}

      {conta && (
        <Card>
          <CardHeader title="Sua conta" description="Vale para os torneios em que você é o organizador principal e a cobrança está como Organizador (online)." />
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <Wallet className="h-5 w-5 shrink-0 text-ink-2" aria-hidden />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink">{conta.apelido}</p>
                <p className="text-xs text-muted">Conta {conta.mpContaId} no Mercado Pago</p>
              </div>
              <Badge tone="success">Conectada</Badge>
            </div>
            {!editando && (
              <div className="flex gap-2">
                <Button size="sm" onClick={() => setEditando(true)}>
                  Trocar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={salvando}
                  onClick={() => {
                    if (confirm("Remover a sua conta do Mercado Pago? As credenciais são apagadas.")) void enviar({ method: "DELETE" });
                  }}
                >
                  Remover
                </Button>
              </div>
            )}
          </div>
        </Card>
      )}

      {mostrarForm && (
        <Card>
          <CardHeader title={conta ? "Trocar a conta" : "Conectar a sua conta"} description="Os dados ficam no painel de desenvolvedores do Mercado Pago, na conta que vai receber." />
          <div className="space-y-5 p-4 sm:px-5">
            <ol className="list-decimal space-y-2 pl-5 text-sm text-ink-2">
              <li>
                Entre em{" "}
                <a href="https://www.mercadopago.com.br/developers/panel/app" target="_blank" rel="noreferrer" className="font-bold text-ink underline">
                  Suas integrações
                </a>{" "}
                e crie uma aplicação de pagamentos online.
              </li>
              <li>Em Credenciais de produção, copie a Public Key e o Access Token.</li>
              <li>
                Em Webhooks, no modo de produção, informe o endereço abaixo e marque o evento Order (Mercado Pago):
                <span className="mt-1.5 flex flex-wrap items-center gap-2">
                  <code className="min-w-0 break-all rounded-[8px] bg-sand px-2 py-1 text-xs text-ink">{URL_AVISO}</code>
                  <Button
                    size="sm"
                    icon={copiado ? <Check /> : <Copy />}
                    onClick={async () => {
                      await navigator.clipboard.writeText(URL_AVISO);
                      setCopiado(true);
                      setTimeout(() => setCopiado(false), 2000);
                    }}
                  >
                    {copiado ? "Copiado" : "Copiar"}
                  </Button>
                </span>
              </li>
              <li>Salve o webhook e copie a assinatura secreta que aparece.</li>
            </ol>
            <form
              className="space-y-4"
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault();
                void enviar({ method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
              }}
            >
              {CAMPOS.map((c) => (
                <label key={c.nome} className="block space-y-1">
                  <span className="text-[13px] font-bold text-ink">{c.rotulo}</span>
                  <input
                    className={campo}
                    type={c.segredo ? "password" : "text"}
                    autoComplete={c.segredo ? "new-password" : "off"}
                    spellCheck={false}
                    placeholder={c.dica}
                    value={form[c.nome]}
                    onChange={(e) => setForm((f) => ({ ...f, [c.nome]: e.target.value }))}
                  />
                </label>
              ))}
              <p className="text-[13px] text-ink-2">O Access Token e a assinatura ficam criptografados e não aparecem mais depois de salvos, nem para você nem para o Play Na Quadra.</p>
              <div className="flex gap-2">
                <Button type="submit" variant="primary" disabled={salvando || Object.values(form).some((v) => !v.trim())}>
                  {salvando ? "Conferindo no Mercado Pago…" : "Salvar conta"}
                </Button>
                {conta && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setForm(VAZIO);
                      setEditando(false);
                    }}
                  >
                    Cancelar
                  </Button>
                )}
              </div>
            </form>
          </div>
        </Card>
      )}
    </div>
  );
}
