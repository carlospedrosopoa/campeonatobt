import { createHmac, timingSafeEqual } from "crypto";

/**
 * Link de pagamento da inscricao, sem login: a organizacao envia e quem abre paga.
 * O codigo leva o torneio e o atleta, assinados com o segredo do servidor; nao precisa de banco.
 */
function assinatura(dados: Buffer) {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error("JWT_SECRET não configurado");
  return createHmac("sha256", s).update("pagar-inscricao:").update(dados).digest().subarray(0, 16);
}

const emBytes = (uuid: string) => Buffer.from(uuid.replaceAll("-", ""), "hex");
const emUuid = (b: Buffer) => b.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");

export function caminhoPagamento(torneioId: string, usuarioId: string) {
  const dados = Buffer.concat([emBytes(torneioId), emBytes(usuarioId)]);
  return `/pagar/${Buffer.concat([dados, assinatura(dados)]).toString("base64url")}`;
}

export function lerCodigoPagamento(codigo: string) {
  if (!/^[A-Za-z0-9_-]{64}$/.test(codigo)) return null;
  const b = Buffer.from(codigo, "base64url");
  const dados = b.subarray(0, 32);
  if (!timingSafeEqual(b.subarray(32), assinatura(dados))) return null;
  return { torneioId: emUuid(dados.subarray(0, 16)), usuarioId: emUuid(dados.subarray(16)) };
}
