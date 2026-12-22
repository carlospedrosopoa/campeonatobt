import { unstable_cache } from "next/cache";
import { getPlayAdminToken } from "@/services/playnaquadra-admin-token";
import { playListarPoints } from "@/services/playnaquadra-client";

export type ArenaPlay = { id: string; nome: string; logoUrl: string | null };

const listar = unstable_cache(
  async (): Promise<ArenaPlay[]> => {
    const token = await getPlayAdminToken();
    const { res, data } = await playListarPoints({ token, apenasAtivos: true });
    const points: any[] | null = Array.isArray(data) ? data : Array.isArray(data?.points) ? data.points : null;
    // lanca para a falha nao ficar guardada no cache
    if (!res.ok || !points) throw new Error(`resposta inesperada do Play na Quadra (${res.status})`);
    return points
      .filter((p) => p?.id && p?.nome)
      .map((p) => ({ id: String(p.id), nome: String(p.nome).trim(), logoUrl: p.logoUrl || null }));
  },
  ["arenas-play"],
  { revalidate: 60 }
);

/**
 * Cadastro atual das arenas no Play na Quadra (cache de 1 min). A tabela `arenas` guarda uma copia por torneio,
 * que fica com o logo quebrado quando ele e trocado la. Sem resposta em 5s, devolve vazio e vale a copia.
 */
export async function arenasDoPlay(): Promise<ArenaPlay[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      listar(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("tempo esgotado")), 5000);
      }),
    ]);
  } catch (e) {
    console.error("Arenas do Play na Quadra:", e instanceof Error ? e.message : e);
    return [];
  } finally {
    clearTimeout(timer);
  }
}
