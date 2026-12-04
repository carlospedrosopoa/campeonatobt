export type PlayLoginResponse = {
  token?: string;
  usuario?: any;
  user?: any;
  mensagem?: string;
  error?: string;
};

function getBaseUrl() {
  const raw = process.env.PLAYNAQUADRA_API_URL || "";
  return raw.endsWith("/") ? raw.slice(0, -1) : raw;
}

function getAtletaBaseUrl() {
  const raw = process.env.PLAYNAQUADRA_ATLETA_API_URL || "";
  const configured = raw.endsWith("/") ? raw.slice(0, -1) : raw;
  if (configured) return configured;
  const base = getBaseUrl();
  if (!base) return "";
  return base.replace(/:\/\/(www\.)?playnaquadra\.com\.br\/api/i, "://atleta.playnaquadra.com.br/api");
}

async function playFetchWithBase(base: string, path: string, init: RequestInit & { token?: string } = {}) {
  if (!base) throw new Error("PLAYNAQUADRA_API_URL não configurada");
  const url = `${base}${path.startsWith("/") ? path : `/${path}`}`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init.headers as any),
  };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  const { token: _token, ...rest } = init as any;
  return fetch(url, { ...rest, headers, cache: "no-store" });
}

function isAtletaAreaRequiredMessage(data: any) {
  const msg = String(data?.mensagem || data?.message || data?.error || "").toLowerCase();
  return msg.includes("atletas devem usar") || msg.includes("aplicativo do atleta");
}

async function playFetchSmartJson(path: string, init: RequestInit & { token?: string } = {}) {
  const base = getBaseUrl();
  const res1 = await playFetchWithBase(base, path, init);
  if (res1.status === 204) return { res: res1, data: null as any };
  const data1 = (await res1.json().catch(() => null)) as any;
  const shouldTryAtleta =
    (res1.status === 403 && isAtletaAreaRequiredMessage(data1)) ||
    (res1.status === 401 && isAtletaAreaRequiredMessage(data1)) ||
    (res1.status === 401 && (path.startsWith("/user/getUsuarioLogado") || path.startsWith("/atleta/me/atleta")));

  if (shouldTryAtleta) {
    const atletaBase = getAtletaBaseUrl();
    const res2 = await playFetchWithBase(atletaBase, path, init);
    if (res2.status === 204) return { res: res2, data: null as any };
    const data2 = (await res2.json().catch(() => null)) as any;
    return { res: res2, data: data2 };
  }
  return { res: res1, data: data1 };
}

export async function playLogin(email: string, password: string) {
  const { res, data } = await playFetchSmartJson("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
  return { res, data: (data as PlayLoginResponse | null) ?? null };
}

export async function playGetUsuarioLogado(token: string) {
  const { res, data } = await playFetchSmartJson("/user/getUsuarioLogado", { method: "GET", token });
  return { res, data };
}

export async function playGetAtletaMe(token: string) {
  const { res, data } = await playFetchSmartJson("/atleta/me/atleta", { method: "GET", token });
  return { res, data };
}

export async function playBuscarAtletas(params: { token: string; q: string; limite?: number }) {
  const query = new URLSearchParams();
  query.set("q", params.q);
  query.set("limite", String(params.limite ?? 20));
  const { res, data } = await playFetchSmartJson(`/user/atleta/buscar?${query.toString()}`, { method: "GET", token: params.token });
  return { res, data };
}

export async function playListarPoints(params: { token: string; apenasAtivos?: boolean }) {
  const query = new URLSearchParams();
  if (params.apenasAtivos) query.set("apenasAtivos", "true");
  const suffix = query.toString() ? `?${query.toString()}` : "";
  const base = getBaseUrl();
  const res = await playFetchWithBase(base, `/point${suffix}`, { method: "GET", token: params.token });
  const data = (await res.json().catch(() => null)) as any;
  return { res, data };
}

export async function playGetAtletaById(params: { token: string; atletaId: string }) {
  const { res, data } = await playFetchSmartJson(`/atleta/${encodeURIComponent(params.atletaId)}`, {
    method: "GET",
    token: params.token,
  });
  return { res, data };
}

export async function playAtualizarGeneroAtleta(params: {
  token: string;
  atletaId: string;
  genero: "MASCULINO" | "FEMININO";
}) {
  const atletaId = String(params.atletaId || "").trim();
  if (!atletaId) {
    throw new Error("ID do atleta no Play na Quadra é obrigatório para atualizar o gênero");
  }

  const sexo = params.genero === "MASCULINO" ? "M" : "F";
  const tentativas = [
    { method: "PATCH", body: { genero: params.genero } },
    { method: "PUT", body: { genero: params.genero } },
    { method: "PATCH", body: { sexo } },
    { method: "PUT", body: { sexo } },
  ] as const;

  let ultimo: { res: Response; data: any } | null = null;

  for (const tentativa of tentativas) {
    const { res, data } = await playFetchSmartJson(`/atleta/${encodeURIComponent(atletaId)}`, {
      method: tentativa.method,
      token: params.token,
      body: JSON.stringify(tentativa.body),
    });

    ultimo = { res, data };
    if (res.ok) return { res, data };
  }

  if (ultimo) return ultimo;

  throw new Error("Não foi possível atualizar o gênero do atleta no Play na Quadra");
}


/**
 * Dados de contato de um atleta do Play na Quadra, servidor com servidor (x-integration-token).
 * Usado no convite da Panelinha: o e-mail vem daqui, e não do app de quem convida.
 * Devolve null se a integração não estiver configurada ou o atleta não existir.
 */
export async function playIntegracaoBuscarAtleta(atletaId: string): Promise<{
  id: string;
  nome: string;
  email: string | null;
  telefone: string | null;
  fotoUrl: string | null;
} | null> {
  let base = (process.env.CARLAOBTONLINE_API_URL || process.env.NEXT_PUBLIC_CARLAOBTONLINE_API_URL || process.env.PLAYNAQUADRA_API_URL || "").trim();
  if (base.endsWith("/")) base = base.slice(0, -1);
  if (base.endsWith("/api")) base = base.slice(0, -4);
  const secret = (process.env.CAMPEONATOBT_INTEGRATION_TOKEN || process.env.INTEGRATION_CARLAOBTONLINE_TOKEN || "").trim();
  if (!base || !secret || !atletaId) return null;
  try {
    const res = await fetch(`${base}/api/integracao/campeonatobt/atleta/${encodeURIComponent(atletaId)}`, {
      method: "GET",
      headers: { "x-integration-token": secret },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as any;
    if (!data?.id) return null;
    return {
      id: String(data.id),
      nome: String(data.nome || ""),
      email: data.email ? String(data.email) : null,
      telefone: data.telefone ? String(data.telefone) : null,
      fotoUrl: data.fotoUrl ? String(data.fotoUrl) : null,
    };
  } catch {
    return null;
  }
}
