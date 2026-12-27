import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

/** Credenciais de terceiros guardadas no banco: AES-256-GCM com chave propria (CREDENCIAIS_ENCRYPTION_KEY). */
const VERSAO = "v1";

function chave() {
  const s = (process.env.CREDENCIAIS_ENCRYPTION_KEY || "").trim();
  return s.length >= 32 ? createHash("sha256").update(s).digest() : null;
}

export const cofreConfigurado = () => chave() !== null;

/** contexto amarra o texto ao dono e ao campo: copiado para outra linha, nao abre. */
export function guardar(texto: string, contexto: string) {
  const k = chave();
  if (!k) throw new Error("CREDENCIAIS_ENCRYPTION_KEY não configurada");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv).setAAD(Buffer.from(contexto));
  const dados = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return [VERSAO, iv.toString("base64"), c.getAuthTag().toString("base64"), dados.toString("base64")].join(":");
}

export function abrir(guardado: string, contexto: string) {
  const k = chave();
  if (!k) throw new Error("CREDENCIAIS_ENCRYPTION_KEY não configurada");
  const [versao, iv, tag, dados] = guardado.split(":");
  if (versao !== VERSAO || !iv || !tag || !dados) throw new Error("Credencial guardada em formato desconhecido");
  const d = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64"), { authTagLength: 16 }).setAAD(Buffer.from(contexto));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(dados, "base64")), d.final()]).toString("utf8");
}
