import { and, eq, notInArray } from "drizzle-orm";
import { db } from "@/db";
import { contasRecebimento, torneios, usuarios } from "@/db/schema";
import { abrir, cofreConfigurado, guardar } from "@/lib/cofre";
import { contaDoPlay, hubLigado, type ContaMercadoPago } from "@/lib/hub-pagamentos";

export class ErroConta extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message);
  }
}

const contexto = (usuarioId: string, campo: "token" | "webhook") => `conta-recebimento:${usuarioId}:${campo}`;

/** O dono ve so o que nao e segredo. */
export async function verConta(usuarioId: string) {
  const [c] = await db.select().from(contasRecebimento).where(eq(contasRecebimento.usuarioId, usuarioId)).limit(1);
  return {
    disponivel: hubLigado() && cofreConfigurado(),
    conta: c?.tokenEnc ? { apelido: c.mpApelido, mpContaId: c.mpContaId, publicKey: c.publicKey, atualizadoEm: c.atualizadoEm } : null,
  };
}

/** Confere no Mercado Pago de quem e o token. */
async function donoDoToken(token: string) {
  const base = (process.env.MERCADOPAGO_API_URL || "https://api.mercadopago.com").replace(/\/+$/, "");
  let res: Response;
  try {
    res = await fetch(`${base}/users/me`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
  } catch {
    throw new ErroConta("O Mercado Pago não respondeu. Tente de novo em instantes.", 502);
  }
  if (res.status === 400 || res.status === 401 || res.status === 403) throw new ErroConta("O Mercado Pago não reconheceu este Access Token. Copie de novo em Credenciais de produção.");
  const d = await res.json().catch(() => null);
  if (!res.ok || !d?.id) throw new ErroConta("O Mercado Pago não respondeu. Tente de novo em instantes.", 502);
  if (d.site_id && d.site_id !== "MLB") throw new ErroConta("Use uma conta do Mercado Pago do Brasil");
  return { id: String(d.id), apelido: String(d.nickname || d.email || d.id) };
}

export async function salvarConta(usuarioId: string, d: { publicKey?: unknown; token?: unknown; webhookSecret?: unknown }) {
  if (!hubLigado() || !cofreConfigurado()) throw new ErroConta("O cadastro de contas ainda não está disponível", 503);
  const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const [publicKey, token, webhookSecret] = [texto(d.publicKey), texto(d.token), texto(d.webhookSecret)];
  if (!publicKey || !token || !webhookSecret) throw new ErroConta("Preencha os três campos");
  if ([publicKey, token, webhookSecret].some((v) => v.length > 300 || !/^[\x21-\x7e]+$/.test(v))) throw new ErroConta("Há espaço ou caractere inválido em um dos campos. Copie de novo.");
  if (/^TEST-/i.test(token) || /^TEST-/i.test(publicKey)) throw new ErroConta("Estas são credenciais de teste. Use as de produção.");
  if (!/^APP_USR-\d+-.+-\d+$/.test(token)) throw new ErroConta(/^APP_USR-[0-9a-f]{8}-/i.test(token) ? "No campo Access Token está a Public Key. Confira os campos." : "O Access Token de produção começa com APP_USR-");
  if (!/^APP_USR-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(publicKey)) throw new ErroConta("A Public Key não parece correta. Copie de novo em Credenciais de produção.");
  if (webhookSecret === token || webhookSecret.startsWith("APP_USR-")) throw new ErroConta("A assinatura secreta é a que aparece na tela de Webhooks, não uma credencial");

  const dono = await donoDoToken(token);
  const campos = {
    mpContaId: dono.id,
    mpApelido: dono.apelido,
    publicKey,
    tokenEnc: guardar(token, contexto(usuarioId, "token")),
    webhookSecretEnc: guardar(webhookSecret, contexto(usuarioId, "webhook")),
    atualizadoEm: new Date(),
  };
  await db.insert(contasRecebimento).values({ usuarioId, ...campos }).onConflictDoUpdate({ target: contasRecebimento.usuarioId, set: campos });
  return verConta(usuarioId);
}

/** Apaga as credenciais; a linha fica, para os torneios que ja usaram a conta. */
export async function removerConta(usuarioId: string) {
  await db.transaction(async (tx) => {
    const [c] = await tx.select({ id: contasRecebimento.id }).from(contasRecebimento).where(eq(contasRecebimento.usuarioId, usuarioId)).for("update");
    if (!c) return;
    const [emUso] = await tx
      .select({ nome: torneios.nome })
      .from(torneios)
      .where(and(eq(torneios.cobrancaContaId, c.id), eq(torneios.cobrancaPor, "PLAY"), notInArray(torneios.status, ["FINALIZADO", "CANCELADO"])))
      .limit(1);
    if (emUso) throw new ErroConta(`O torneio "${emUso.nome}" recebe por esta conta. Troque quem cobra nele antes de remover.`, 409);
    await tx
      .update(contasRecebimento)
      .set({ tokenEnc: null, webhookSecretEnc: null, publicKey: null, mpApelido: null, mpContaId: null, atualizadoEm: new Date() })
      .where(eq(contasRecebimento.id, c.id));
  });
  return verConta(usuarioId);
}

/** Conta pronta do organizador, para vincular a um torneio dele. */
export async function contaDoOrganizador(usuarioId: string) {
  const [c] = await db.select({ id: contasRecebimento.id, token: contasRecebimento.tokenEnc }).from(contasRecebimento).where(eq(contasRecebimento.usuarioId, usuarioId)).limit(1);
  return c?.token && cofreConfigurado() ? c.id : null;
}

/** Quem recebe a cobranca online do torneio; contaId nulo = Play Na Quadra. */
export async function recebedor(contaId: string | null): Promise<{ nome: string; conta: ContaMercadoPago | null }> {
  if (!contaId) return { nome: "Play Na Quadra", conta: contaDoPlay() };
  const [c] = await db
    .select({ usuarioId: contasRecebimento.usuarioId, nome: usuarios.nome, publicKey: contasRecebimento.publicKey, token: contasRecebimento.tokenEnc, webhook: contasRecebimento.webhookSecretEnc })
    .from(contasRecebimento)
    .innerJoin(usuarios, eq(usuarios.id, contasRecebimento.usuarioId))
    .where(eq(contasRecebimento.id, contaId))
    .limit(1);
  const nome = c?.nome ?? "organizador";
  // nunca cai na conta do Play: sem a do organizador, a cobranca online fica indisponivel
  if (!hubLigado() || !c?.publicKey || !c.token || !c.webhook) return { nome, conta: null };
  try {
    return {
      nome,
      conta: { publicKey: c.publicKey, token: abrir(c.token, contexto(c.usuarioId, "token")), webhookSecret: abrir(c.webhook, contexto(c.usuarioId, "webhook")) },
    };
  } catch (e) {
    console.error("Conta de recebimento não abre:", contaId, (e as Error).message);
    return { nome, conta: null };
  }
}
