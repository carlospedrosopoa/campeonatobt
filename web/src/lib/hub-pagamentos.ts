/**
 * Hub de pagamentos do ecossistema (repositorio `pagamentos`), so com Mercado Pago.
 * O dinheiro cai na conta do Play Na Quadra: o token vai sempre no pedido. Sem ele nunca chamar o hub,
 * que usaria o token padrao dele, talvez de outra conta.
 */

export type StatusHub = "PENDING" | "PAID" | "CANCELED" | "REFUNDED";

/** `semResposta`: a chamada nao terminou, entao nao se sabe se o hub cobrou. */
export class ErroHub extends Error {
  constructor(
    message: string,
    public semResposta: boolean,
    public status: number | null = null,
    public codigo: string | null = null
  ) {
    super(message);
  }
}

function config() {
  const baseUrl = (process.env.HUB_PAYMENTS_BASE_URL || "").trim().replace(/\/+$/, "").replace(/\/api$/i, "");
  const apiKey = (process.env.HUB_PAYMENTS_API_KEY || "").trim();
  const token = (process.env.MERCADOPAGO_ACCESS_TOKEN || "").trim();
  const webhookSecret = (process.env.MERCADOPAGO_WEBHOOK_SECRET || "").trim();
  return { baseUrl, apiKey, token, webhookSecret };
}

/** Conta que recebe: a do Play Na Quadra ou a de um organizador. */
export type ContaMercadoPago = { token: string; webhookSecret: string; publicKey: string };

export function hubLigado() {
  const c = config();
  return Boolean(c.baseUrl && c.apiKey);
}

/** Conta do Play Na Quadra; nulo se falta algo no servidor. */
export function contaDoPlay(): ContaMercadoPago | null {
  const { token, webhookSecret } = config();
  const publicKey = (process.env.MERCADOPAGO_PUBLIC_KEY || "").trim();
  return hubLigado() && token && webhookSecret && publicKey ? { token, webhookSecret, publicKey } : null;
}

export function chaveDoHub() {
  return config().apiKey;
}

async function chamar(path: string, init: { method: "GET" | "POST"; headers?: Record<string, string>; body?: unknown }, timeoutMs: number) {
  const { baseUrl, apiKey } = config();
  if (!baseUrl || !apiKey) throw new ErroHub("Pagamento online não configurado", false);
  let res: Response;
  let texto: string;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      method: init.method,
      headers: { "x-api-key": apiKey, ...(init.body ? { "content-type": "application/json" } : {}), ...init.headers },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    texto = await res.text();
  } catch {
    throw new ErroHub("O pagamento online não respondeu", true);
  }
  let json: any = null;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {}
  // 502 a 504 vem do servidor na frente do hub: o pedido pode ter sido processado
  if (!res.ok) throw new ErroHub(String(json?.details || json?.error || `Hub respondeu ${res.status}`), res.status >= 502, res.status, json?.code ?? null);
  if (!json?.transaction_id) throw new ErroHub("Resposta inesperada do hub", true);
  return json;
}

const statusHub = (v: unknown): StatusHub => {
  const s = String(v ?? "").toUpperCase();
  return s === "PAID" || s === "CANCELED" || s === "REFUNDED" ? s : "PENDING";
};
const emReais = (centavos: unknown) => (typeof centavos === "number" ? centavos / 100 : null);

export type SituacaoHub = { transacaoId: string; status: StatusHub; taxa: number | null };

export async function criarPagamentoHub(p: {
  conta: ContaMercadoPago;
  pedido: string;
  valorCentavos: number;
  descricao: string;
  cliente: { nome: string; email: string; cpf: string | null };
  ip: string | null;
  cartao?: { token: string; bandeira: string };
  /** validade do Pix; o Mercado Pago aceita a partir de 30 minutos */
  pixMinutos?: number;
}): Promise<SituacaoHub & { pixCopiaCola: string | null; pixExpiraEm: string | null }> {
  const { token, webhookSecret } = p.conta;
  const json = await chamar(
    "/api/payments/create",
    {
      method: "POST",
      headers: {
        "x-mercadopago-token": token,
        "x-mercadopago-webhook-secret": webhookSecret,
        ...(p.ip ? { "x-end-user-ip": p.ip } : {}),
      },
      body: {
        provider: "MERCADO_PAGO",
        project_name: "GESTAO_TORNEIOS",
        order_id: p.pedido,
        amount: p.valorCentavos,
        customer_email: p.cliente.email,
        customer_name: p.cliente.nome,
        ...(p.cliente.cpf ? { customer_tax_id: p.cliente.cpf } : {}),
        payment_method: p.cartao ? "CREDIT_CARD" : "PIX",
        // cartao sempre a vista
        ...(p.cartao ? { card_token: p.cartao.token, payment_method_id: p.cartao.bandeira, installments: 1 } : {}),
        ...(!p.cartao && p.pixMinutos ? { pix_expiration_minutes: p.pixMinutos } : {}),
        metadata: { description: p.descricao },
      },
    },
    25_000
  );
  return {
    transacaoId: String(json.transaction_id),
    status: statusHub(json.status),
    taxa: emReais(json.fee_amount),
    pixCopiaCola: json.qr_code?.text ?? null,
    pixExpiraEm: json.qr_code?.expiration_date ?? null,
  };
}

/** O hub confirma a situacao direto no Mercado Pago. */
export async function consultarPagamentoHub(transacaoId: string): Promise<SituacaoHub> {
  const json = await chamar(`/api/payments/status?transaction_id=${encodeURIComponent(transacaoId)}`, { method: "GET" }, 15_000);
  return { transacaoId, status: statusHub(json.status), taxa: emReais(json.fee_amount) };
}
