"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Flag, Plus } from "lucide-react";
import { Alert, Button, Card, EmptyState, PageHeader } from "@/components/admin/ui";
import { LigaForm, type OpcaoRanking } from "@/components/admin/ligas/liga-form";

type LigaResumo = {
  id: string;
  nome: string;
  descricao: string | null;
  logoUrl: string | null;
  ranking: string | null;
  temporadas: number;
  etapas: number;
};

export default function LigasPage() {
  const router = useRouter();
  const [ligas, setLigas] = useState<LigaResumo[] | null>(null);
  const [rankings, setRankings] = useState<OpcaoRanking[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);

  useEffect(() => {
    fetch("/api/v1/admin/ligas", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || "Não foi possível carregar as ligas");
        setLigas(data.ligas);
        setRankings(data.rankings);
      })
      .catch((e) => setErro(e.message));
  }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader
        eyebrow="Play na Quadra"
        title="Ligas"
        description="Circuitos com temporadas e etapas. Cada etapa reúne um torneio por categoria; os pontos vão para o ranking da liga."
        actions={
          !criando && (
            <Button variant="primary" icon={<Plus />} onClick={() => setCriando(true)}>
              Nova liga
            </Button>
          )
        }
      />

      {erro && <Alert>{erro}</Alert>}

      {criando && (
        <Card className="p-4 sm:p-5">
          <h2 className="mb-3 text-base font-extrabold text-ink">Nova liga</h2>
          <LigaForm
            rankings={rankings}
            textoBotao="Criar liga"
            onCancelar={() => setCriando(false)}
            onSalvar={async (dados) => {
              const res = await fetch("/api/v1/admin/ligas", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(dados),
              });
              const data = await res.json().catch(() => null);
              if (!res.ok) throw new Error(data?.error || "Não foi possível criar");
              router.push(`/admin/ligas/${data.id}`);
            }}
          />
        </Card>
      )}

      {ligas && ligas.length === 0 && !criando && (
        <EmptyState icon={<Flag />} title="Nenhuma liga ainda" description="Crie a liga, as temporadas e vincule os torneios das etapas." />
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ligas?.map((l) => (
          <Link key={l.id} href={`/admin/ligas/${l.id}`} className="block">
            <Card className="h-full overflow-hidden transition-shadow hover:shadow-md">
              {l.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={l.logoUrl} alt="" className="h-32 w-full bg-sand-2 object-contain" />
              ) : (
                <div className="flex h-32 items-center justify-center bg-sand-2 text-muted">
                  <Flag className="h-10 w-10" />
                </div>
              )}
              <div className="space-y-1.5 p-4">
                <h2 className="text-base font-extrabold text-ink">{l.nome}</h2>
                <p className="text-[13px] text-muted">{l.ranking ? `Ranking: ${l.ranking}` : "Sem ranking"}</p>
                <p className="text-[13px] font-semibold text-ink-2">
                  {l.temporadas} {l.temporadas === 1 ? "temporada" : "temporadas"} · {l.etapas} {l.etapas === 1 ? "etapa" : "etapas"}
                </p>
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
