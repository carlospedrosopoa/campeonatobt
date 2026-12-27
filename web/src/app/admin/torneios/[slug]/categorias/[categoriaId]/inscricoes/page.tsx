"use client";

import { SituacaoVaga, ordenarPorVaga } from "@/components/admin/inscricoes-vaga";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft, Banknote, Gamepad2, ImageIcon, Network, Pencil, Plus, RefreshCw, Save, Settings, Trash2, Users, X } from "lucide-react";
import { CategoriaHeader } from "@/components/admin/categoria-header";
import { DuplasSorteadasPainel } from "@/components/admin/duplas-sorteadas";
import { gerarCardDuplasInscritasAdmin, gerarCardInscricaoAdmin } from "@/lib/match-card-client";
import { NomeAtletaSobrenome, NomeEquipeComSobrenome, separarPrimeiroUltimoNome } from "@/lib/nome-atleta";
import { ehEmailAvulso } from "@/lib/atleta-avulso";
import { gerarInfograficoTorneio, infograficoSuportaClassificados } from "@/lib/infografico-torneio-client";

type Categoria = {
  id: string;
  torneioId: string;
  nome: string;
  genero: "MASCULINO" | "FEMININO" | "MISTO" | "LIVRE";
  valorInscricao: string | null;
  vagasMaximas: number | null;
  dataHorario?: string | null;
  tipoCardInscricao?: "TIPO_1" | "TIPO_2" | null;
};

type CategoriaConfig = {
  tipoParticipacao?: "DUPLAS" | "DUPLAS_SORTEADAS" | "SIMPLES";
};

function categoriaEhIndividual(tipoParticipacao: CategoriaConfig["tipoParticipacao"] | undefined | null): boolean {
  return tipoParticipacao === "SIMPLES" || tipoParticipacao === "DUPLAS_SORTEADAS";
}

function categoriaEhDuplasSorteadas(tipoParticipacao: CategoriaConfig["tipoParticipacao"] | undefined | null): boolean {
  return tipoParticipacao === "DUPLAS_SORTEADAS";
}

type Inscricao = {
  id: string;
  status: string;
  dataInscricao: string;
  vagaPrazo?: string | null;
  vagaPerdidaEm?: string | null;
  filaEm?: string | null;
  equipe: {
    id: string;
    nome: string | null;
    capitaoUsuarioId?: string | null;
    atletas: {
      id: string;
      nome: string;
      email: string;
      telefone: string | null;
      playnaquadraAtletaId?: string | null;
      fotoUrl?: string | null;
      camisetaOpcao?: string | null;
      pago: boolean;
      pagamentoStatus?: string | null;
      valorDevido?: string | null;
    }[];
  };
};

type Atleta = {
  id: string;
  nome: string;
  email: string;
  telefone: string | null;
  fotoUrl?: string | null;
};

type GeneroAtletaForm = "" | "MASCULINO" | "FEMININO";

function normalizarGeneroAtleta(value: unknown): GeneroAtletaForm {
  const normalized = String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

  if (["m", "masculino", "male", "homem"].includes(normalized)) return "MASCULINO";
  if (["f", "feminino", "female", "mulher"].includes(normalized)) return "FEMININO";
  return "";
}

// mesmo padrao do servidor: primeiros nomes em ordem alfabetica, separados por "/"
function nomeEquipeAutomatico(...nomes: string[]) {
  return nomes
    .map((n) => (n || "").trim().split(/\s+/)[0])
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b))
    .join("/");
}

export default function AdminCategoriaInscricoesPage() {
  const params = useParams<{ slug: string; categoriaId: string }>();
  const searchParams = useSearchParams();
  const slug = params.slug;
  const categoriaId = params.categoriaId;
  const deepLinkEditHandledRef = useRef(false);

  const [categoria, setCategoria] = useState<Categoria | null>(null);
  const [categoriasTorneio, setCategoriasTorneio] = useState<Categoria[]>([]);
  const [torneioNome, setTorneioNome] = useState("Torneio");
  const [torneioTemplateInscricaoUrl, setTorneioTemplateInscricaoUrl] = useState<string | null>(null);
  const [torneioLayoutCards, setTorneioLayoutCards] = useState<string | null>(null);
  const [torneioSuperCampeonato, setTorneioSuperCampeonato] = useState(false);
  const [torneioSuperFormato, setTorneioSuperFormato] = useState<"2_SET_SUPER_TIE" | "1_SET">("2_SET_SUPER_TIE");
  const [torneioCamisetaOpcoes, setTorneioCamisetaOpcoes] = useState<string[]>([]);
  const [tipoParticipacao, setTipoParticipacao] = useState<"DUPLAS" | "DUPLAS_SORTEADAS" | "SIMPLES">("DUPLAS");
  const [inscricoes, setInscricoes] = useState<Inscricao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);
  const sucessoTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const [mostraForm, setMostraForm] = useState(false);
  const [editandoInscricao, setEditandoInscricao] = useState<Inscricao | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [sincronizandoFotos, setSincronizandoFotos] = useState(false);
  const [gerandoCardDivulgacao, setGerandoCardDivulgacao] = useState(false);
  const [gerandoInfografico, setGerandoInfografico] = useState(false);
  const [excluindoId, setExcluindoId] = useState<string | null>(null);
  // horas para pagar e garantir a vaga; nulo = torneio sem prazo
  const [vagaPrazoHoras, setVagaPrazoHoras] = useState<number | null>(null);
  const [mudandoVaga, setMudandoVaga] = useState<string | null>(null);
  const [pagando, setPagando] = useState<Record<string, boolean>>({});

  const [buscaAtletaA, setBuscaAtletaA] = useState("");
  const [resultadosAtletaA, setResultadosAtletaA] = useState<Atleta[]>([]);
  const [buscandoAtletaA, setBuscandoAtletaA] = useState(false);
  const [buscaAtletaB, setBuscaAtletaB] = useState("");
  const [resultadosAtletaB, setResultadosAtletaB] = useState<Atleta[]>([]);
  const [buscandoAtletaB, setBuscandoAtletaB] = useState(false);
  const [carregandoCamisetaAtleta, setCarregandoCamisetaAtleta] = useState<"" | "A" | "B">("");
  const [atletaAGeneroPreenchido, setAtletaAGeneroPreenchido] = useState(false);
  const [atletaBGeneroPreenchido, setAtletaBGeneroPreenchido] = useState(false);

  const [form, setForm] = useState({
    equipeNome: "",
    capitaoPosicao: "A" as "A" | "B",
    atletaANome: "",
    atletaAEmail: "",
    atletaATelefone: "",
    atletaAPlayId: "",
    atletaAFotoUrl: "",
    atletaAGenero: "" as GeneroAtletaForm,
    atletaACamiseta: "",
    atletaAValorDevido: "",
    atletaAAvulso: false,
    atletaBNome: "",
    atletaBEmail: "",
    atletaBTelefone: "",
    atletaBPlayId: "",
    atletaBFotoUrl: "",
    atletaBGenero: "" as GeneroAtletaForm,
    atletaBCamiseta: "",
    atletaBValorDevido: "",
    atletaBAvulso: false,
    status: "APROVADA" as "PENDENTE" | "APROVADA" | "RECUSADA" | "FILA_ESPERA",
  });

  const categoriaEhSimples = categoriaEhIndividual(tipoParticipacao);
  // duplas sorteadas ja formadas no sorteio sao editadas como dupla
  const formIndividual = categoriaEhSimples && !((editandoInscricao?.equipe.atletas.length ?? 0) > 1);

  // ao trocar um atleta, o nome da equipe acompanha (a menos que tenha sido personalizado)
  const nomesAtletasAnterioresRef = useRef<{ a: string; b: string } | null>(null);
  useEffect(() => {
    const anteriores = nomesAtletasAnterioresRef.current;
    nomesAtletasAnterioresRef.current = { a: form.atletaANome, b: form.atletaBNome };
    if (!anteriores || (anteriores.a === form.atletaANome && anteriores.b === form.atletaBNome)) return;
    setForm((p) => {
      const atual = p.equipeNome.trim();
      if (atual && atual.toLowerCase() !== nomeEquipeAutomatico(anteriores.a, anteriores.b).toLowerCase()) return p;
      const novo = nomeEquipeAutomatico(p.atletaANome, p.atletaBNome);
      return novo === p.equipeNome ? p : { ...p, equipeNome: novo };
    });
  }, [form.atletaANome, form.atletaBNome]);
  const labelCapitaoAtletaA = form.atletaANome.trim() || "Atleta 1";
  const labelCapitaoAtletaB = form.atletaBNome.trim() || "Atleta 2";
  // atleta vinculado ao Play: nome e email sao do cadastro dele (para outro atleta, "Trocar atleta")
  const vinculadoA = Boolean(form.atletaAPlayId) && !form.atletaAAvulso;
  const vinculadoB = Boolean(form.atletaBPlayId) && !form.atletaBAvulso;
  const podeSalvar = useMemo(() => {
    // avulso: so o nome (o email interno e gerado no servidor)
    const okA = Boolean(form.atletaANome.trim() && (form.atletaAAvulso || form.atletaAEmail.trim()));
    const okB = Boolean(form.atletaBNome.trim() && (form.atletaBAvulso || form.atletaBEmail.trim()));
    return formIndividual ? okA : okA && okB;
  }, [formIndividual, form]);

  function atletaEhCapitao(inscricao: Inscricao, atletaId: string, indice: number) {
    if (inscricao.equipe.capitaoUsuarioId) {
      return inscricao.equipe.capitaoUsuarioId === atletaId;
    }
    return indice === 0;
  }

  // com prazo de pagamento, so entra no card dos inscritos quem ja tem a vaga garantida
  const podeDivulgar = (inscricao: Inscricao) => !vagaPrazoHoras || inscricao.status === "APROVADA";
  // o card da dupla sai tambem com a vaga so reservada; fila de espera e vaga perdida ficam sem
  const podeGerarCard = (inscricao: Inscricao) => podeDivulgar(inscricao) || inscricao.status === "PENDENTE";
  const inscricoesParaDivulgacao = useMemo(() => {
    return inscricoes.filter(
      (inscricao) =>
        podeDivulgar(inscricao) &&
        inscricao.status !== "RECUSADA" &&
        inscricao.status !== "FILA_ESPERA" &&
        inscricao.status !== "CANCELADA"
    );
  }, [inscricoes, vagaPrazoHoras]);

  async function carregar() {
    try {
      setCarregando(true);
      setErro(null);

      const [resTorneio, resCat, resIns, resConfig] = await Promise.all([
        fetch(`/api/v1/torneios/${slug}`, { cache: "no-store" }),
        fetch(`/api/v1/torneios/${slug}/categorias`, { cache: "no-store" }),
        fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/inscricoes`, { cache: "no-store" }),
        fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/config`, { cache: "no-store" }),
      ]);

      let usaPrazo = false;
      if (resTorneio.ok) {
        const t = (await resTorneio.json().catch(() => null)) as any;
        if (t?.nome) setTorneioNome(String(t.nome));
        setTorneioSuperCampeonato(Boolean(t?.superCampeonato));
        usaPrazo = t?.cobrancaPor === "PLAY" && Boolean(t?.vagaPrazoHoras);
        setVagaPrazoHoras(usaPrazo ? Number(t.vagaPrazoHoras) : null);
        setTorneioSuperFormato(t?.superCampeonatoFormato === "1_SET" ? "1_SET" : "2_SET_SUPER_TIE");
        setTorneioCamisetaOpcoes(Array.isArray(t?.camisetaOpcoes) ? t.camisetaOpcoes.map((item: unknown) => String(item)) : []);
        setTorneioLayoutCards((t?.layoutCards as string | null | undefined) ?? null);
        setTorneioTemplateInscricaoUrl(
          (t?.templateInscricaoUrl as string | null | undefined) ??
            (t?.templateUrl as string | null | undefined) ?? (t?.fundoLigaUrl as string | null | undefined) ??
            null
        );
      }

      if (!resCat.ok) {
        const msg = await resCat.json().catch(() => null);
        throw new Error(msg?.error || "Falha ao carregar categoria");
      }
      if (!resIns.ok) {
        const msg = await resIns.json().catch(() => null);
        throw new Error(msg?.error || "Falha ao carregar inscrições");
      }

      const cats = (await resCat.json()) as Categoria[];
      setCategoriasTorneio(cats);
      const cat = cats.find((c) => c.id === categoriaId) ?? null;
      setCategoria(cat);

      if (resConfig.ok) {
        const config = (await resConfig.json().catch(() => null)) as CategoriaConfig | null;
        setTipoParticipacao(
          config?.tipoParticipacao === "SIMPLES"
            ? "SIMPLES"
            : config?.tipoParticipacao === "DUPLAS_SORTEADAS"
              ? "DUPLAS_SORTEADAS"
              : "DUPLAS"
        );
      } else {
        setTipoParticipacao("DUPLAS");
      }

      const lista = (await resIns.json()) as Inscricao[];
      setInscricoes(usaPrazo ? ordenarPorVaga(lista) : lista);
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setCarregando(false);
    }
  }

  async function gerarCardInscricao(i: Inscricao) {
    if (!podeGerarCard(i)) return;
    try {
      setErro(null);
      const result = await gerarCardInscricaoAdmin({
        torneioNome,
        categoriaNome: categoria?.nome || "Categoria",
        templateUrl: torneioTemplateInscricaoUrl,
        layout: torneioLayoutCards,
        salvarNoGcs: true,
        uploadFolder: `campeonatos/cards/inscricoes/${slug}`,
        ocultarProgramacao: torneioSuperCampeonato,
        tipoCardInscricao: categoria?.tipoCardInscricao ?? "TIPO_1",
        vagaSoReservada: !podeDivulgar(i),
        inscricao: {
          id: i.id,
          status: i.status,
          dataInscricao: i.dataInscricao,
          equipeNome: i.equipe.nome ?? "Equipe",
          categoriaId,
          categoriaDataHorario: categoria?.dataHorario ?? null,
          atletas: (i.equipe.atletas ?? []).map((a) => ({ id: a.id, nome: a.nome, fotoUrl: a.fotoUrl ?? null })),
        },
        categoriasProgramacao: (
          categoriasTorneio.map((c) => ({
            id: c.id,
            nome: c.nome,
            genero: c.genero,
            dataHorario: c.dataHorario ?? null,
          }))
        ),
      });
      const url = (result?.url || "").trim();
      if (url) {
        const separator = url.includes("?") ? "&" : "?";
        window.open(`${url}${separator}v=${Date.now()}`, "_blank");
      }
    } catch (e: any) {
      setErro(e?.message || "Não foi possível gerar o card da inscrição");
    }
  }

  // infografico do andamento: grupos -> classificacao geral -> mata-mata, a partir da configuracao da categoria
  async function gerarInfografico() {
    try {
      setErro(null);
      setGerandoInfografico(true);
      const [resConfig, resClass] = await Promise.all([
        fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/config`, { cache: "no-store" }),
        fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" }),
      ]);
      const config = (await resConfig.json().catch(() => null)) as any;
      if (!resConfig.ok || !config) throw new Error("Não foi possível carregar a configuração da categoria");
      const formato = config.formato ?? "GRUPOS";
      if (formato !== "GRUPOS" && formato !== "LIGA") throw new Error("O infográfico está disponível para categorias com grupos ou liga.");

      // grupos ja sorteados valem; senao, a divisao esperada pela configuracao
      const classificacao = resClass.ok ? ((await resClass.json().catch(() => null)) as any[] | null) : null;
      const aprovadas = inscricoes.filter((i) => i.status === "APROVADA").length;
      let tamanhos: number[] = Array.isArray(classificacao)
        ? classificacao.map((g) => (Array.isArray(g?.equipes) ? g.equipes.length : 0)).filter((n) => n > 0)
        : [];
      if (tamanhos.length === 0) {
        if (aprovadas < 2) throw new Error("São necessárias ao menos 2 inscrições aprovadas para montar o infográfico.");
        const qtdManual = config.grupos?.modo === "MANUAL" ? Number(config.grupos?.quantidade) || 0 : 0;
        const qtd = formato === "LIGA" ? 1 : qtdManual > 0 ? qtdManual : Math.max(1, Math.ceil(aprovadas / (config.grupos?.tamanhoAlvo ?? 4)));
        const base = Math.floor(aprovadas / qtd);
        const extras = aprovadas % qtd;
        tamanhos = Array.from({ length: qtd }, (_, i) => base + (i < extras ? 1 : 0));
      }
      // Super Campeonato: grupo unico e passam os N melhores (6 por padrao)
      const superCamp = torneioSuperCampeonato;
      if (superCamp) tamanhos = [tamanhos.reduce((a, b) => a + b, 0)];
      const porGrupo = superCamp
        ? Math.min(Number(config.mataMata?.quantidadeClassificados ?? 6), tamanhos[0])
        : Number(config.classificacao?.porGrupo ?? 2);
      const melhoresTerceiros = superCamp ? 0 : Number(config.classificacao?.melhoresTerceiros ?? 0);
      const temMataMata = superCamp
        ? config.fase2?.habilitada !== false
        : formato === "GRUPOS" && config.fase2?.habilitada !== false && !(tamanhos.length === 1 && config.fase2?.temFinal === false);
      const totalClassificados = tamanhos.length * porGrupo + melhoresTerceiros;
      if (superCamp && temMataMata && (totalClassificados < 4 || totalClassificados > 16)) {
        throw new Error(`O infográfico do Super Campeonato cobre de 4 a 16 classificados (hoje: ${totalClassificados}).`);
      }
      if (!superCamp && temMataMata && !infograficoSuportaClassificados(totalClassificados)) {
        throw new Error(`${totalClassificados} classificados não fecham uma chave (2, 4, 6, 8, 10, 12 ou 16). Ajuste a configuração da categoria.`);
      }
      const dataLabel = categoria?.dataHorario
        ? new Date(categoria.dataHorario).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" })
        : null;
      await gerarInfograficoTorneio({
        torneioNome: torneioNome || "Torneio",
        categoriaNome: categoria?.nome || "Categoria",
        dataLabel,
        feminino: categoria?.genero === "FEMININO",
        participante: config.tipoParticipacao === "SIMPLES" ? "atleta" : "dupla",
        totalParticipantes: tamanhos.reduce((a, b) => a + b, 0),
        tamanhosGrupos: tamanhos,
        porGrupo,
        melhoresTerceiros,
        temMataMata,
        terceiroLugar: config.fase2?.disputaTerceiroLugar !== false,
        superCampeonato: superCamp ? { formatoPontos: torneioSuperFormato } : null,
      });
    } catch (e: any) {
      setErro(e?.message || "Não foi possível gerar o infográfico");
    } finally {
      setGerandoInfografico(false);
    }
  }

  async function gerarCardDivulgacaoInscritos() {
    try {
      const duplas = inscricoesParaDivulgacao
        .map((inscricao) => ({
          id: inscricao.equipe.id || inscricao.id,
          nome: (inscricao.equipe.nome || "").trim() || inscricao.equipe.atletas.map((atleta) => atleta.nome).join(" / "),
        }))
        .filter((dupla) => dupla.nome);

      if (duplas.length === 0) {
        throw new Error(vagaPrazoHoras ? "Ainda não há dupla com vaga garantida. O card mostra só quem já garantiu a vaga." : "Nenhuma dupla disponível para gerar o card de divulgação");
      }

      setErro(null);
      setGerandoCardDivulgacao(true);
      await gerarCardDuplasInscritasAdmin({
        torneioNome,
        categoriaNome: categoria?.nome || "Categoria",
        templateUrl: torneioTemplateInscricaoUrl,
        salvarNoGcs: false,
        download: true,
        uploadFolder: `campeonatos/cards/inscritos/${slug}`,
        duplas,
      });
    } catch (e: any) {
      setErro(e?.message || "Não foi possível gerar o card de divulgação dos inscritos");
    } finally {
      setGerandoCardDivulgacao(false);
    }
  }

  useEffect(() => {
    void carregar();
  }, [slug, categoriaId]);

  useEffect(() => {
    if (deepLinkEditHandledRef.current) return;
    if (carregando) return;
    const editarId = (searchParams.get("editar") || "").trim();
    if (!editarId) return;
    const alvo = inscricoes.find((i) => i.id === editarId) ?? null;
    if (!alvo) return;
    deepLinkEditHandledRef.current = true;
    abrirEditar(alvo);
  }, [carregando, inscricoes, searchParams]);

  useEffect(() => {
    if (!mostraForm) return;
    const q = buscaAtletaA.trim();
    if (q.length < 2) {
      setResultadosAtletaA([]);
      return;
    }

    const timeout = setTimeout(async () => {
      try {
        setBuscandoAtletaA(true);
        const res = await fetch(`/api/v1/admin/playnaquadra/atletas?q=${encodeURIComponent(q)}&limit=8`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        setResultadosAtletaA(data.atletas || []);
      } finally {
        setBuscandoAtletaA(false);
      }
    }, 250);

    return () => clearTimeout(timeout);
  }, [buscaAtletaA, mostraForm]);

  useEffect(() => {
    if (!mostraForm) return;
    const q = buscaAtletaB.trim();
    if (q.length < 2) {
      setResultadosAtletaB([]);
      return;
    }

    const timeout = setTimeout(async () => {
      try {
        setBuscandoAtletaB(true);
        const res = await fetch(`/api/v1/admin/playnaquadra/atletas?q=${encodeURIComponent(q)}&limit=8`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        setResultadosAtletaB(data.atletas || []);
      } finally {
        setBuscandoAtletaB(false);
      }
    }, 250);

    return () => clearTimeout(timeout);
  }, [buscaAtletaB, mostraForm]);

  function abrirNova() {
    setMostraForm(true);
    setEditandoInscricao(null);
    setBuscaAtletaA("");
    setResultadosAtletaA([]);
    setBuscaAtletaB("");
    setResultadosAtletaB([]);
    setAtletaAGeneroPreenchido(false);
    setAtletaBGeneroPreenchido(false);
      setForm({
      equipeNome: "",
        capitaoPosicao: "A",
      atletaANome: "",
      atletaAEmail: "",
      atletaATelefone: "",
      atletaAPlayId: "",
      atletaAFotoUrl: "",
      atletaAGenero: "",
      atletaACamiseta: "",
      atletaAValorDevido: "",
      atletaAAvulso: false,
      atletaBNome: "",
      atletaBEmail: "",
      atletaBTelefone: "",
      atletaBPlayId: "",
      atletaBFotoUrl: "",
      atletaBGenero: "",
      atletaBCamiseta: "",
      atletaBValorDevido: "",
      atletaBAvulso: false,
      status: "APROVADA",
    });
  }

  function fecharForm() {
    setMostraForm(false);
    setEditandoInscricao(null);
    setBuscaAtletaA("");
    setResultadosAtletaA([]);
    setBuscaAtletaB("");
    setResultadosAtletaB([]);
    setAtletaAGeneroPreenchido(false);
    setAtletaBGeneroPreenchido(false);
  }

  async function preencherDadosDoPerfil(posicao: "A" | "B", atleta: { id: string; email?: string | null }) {
    if (!slug) return;

    try {
      setCarregandoCamisetaAtleta(posicao);
      const email = String(atleta.email || "").trim();
      const qs = new URLSearchParams();
      if (email) qs.set("email", email);
      const atletaId = String(atleta.id || "").trim();
      if (!atletaId) return;

      const res = await fetch(`/api/v1/torneios/${slug}/atletas-inscritos/${encodeURIComponent(atletaId)}/camiseta?${qs.toString()}`, {
        cache: "no-store",
      });
      const payload = (await res.json().catch(() => null)) as any;
      if (!res.ok) return;

      const camiseta =
        String(payload?.selecionada || "").trim() ||
        String(payload?.playDefault || "").trim() ||
        "";
      const genero = normalizarGeneroAtleta(payload?.genero);
      const generoPreenchido = Boolean(payload?.generoPreenchido) || Boolean(genero);

      setForm((prev) => ({
        ...prev,
        ...(posicao === "A"
          ? {
              atletaACamiseta: camiseta || prev.atletaACamiseta,
              atletaAGenero: genero || prev.atletaAGenero,
            }
          : {
              atletaBCamiseta: camiseta || prev.atletaBCamiseta,
              atletaBGenero: genero || prev.atletaBGenero,
            }),
      }));
      if (posicao === "A") setAtletaAGeneroPreenchido(generoPreenchido);
      if (posicao === "B") setAtletaBGeneroPreenchido(generoPreenchido);
    } finally {
      setCarregandoCamisetaAtleta((atual) => (atual === posicao ? "" : atual));
    }
  }

  function abrirEditar(inscricao: Inscricao) {
    const atletas = inscricao.equipe.atletas.slice(0, 2);
    const a1 = atletas[0];
    const a2 = atletas[1];
    const capitaoPosicao = inscricao.equipe.capitaoUsuarioId && inscricao.equipe.capitaoUsuarioId === a2?.id ? "B" : "A";
    setMostraForm(true);
    setEditandoInscricao(inscricao);
    setBuscaAtletaA("");
    setResultadosAtletaA([]);
    setBuscaAtletaB("");
    setResultadosAtletaB([]);
    setAtletaAGeneroPreenchido(false);
    setAtletaBGeneroPreenchido(false);
    setForm({
      equipeNome: inscricao.equipe.nome || "",
      capitaoPosicao: categoriaEhSimples && !a2 ? "A" : capitaoPosicao,
      atletaANome: a1?.nome || "",
      atletaAEmail: a1?.email || "",
      atletaATelefone: a1?.telefone || "",
      atletaAPlayId: a1?.playnaquadraAtletaId || "",
      atletaAFotoUrl: a1?.fotoUrl || "",
      atletaAGenero: "",
      atletaACamiseta: a1?.camisetaOpcao || "",
      atletaAValorDevido: a1?.valorDevido || "",
      atletaAAvulso: ehEmailAvulso(a1?.email),
      atletaBNome: a2?.nome || "",
      atletaBEmail: a2?.email || "",
      atletaBTelefone: a2?.telefone || "",
      atletaBPlayId: a2?.playnaquadraAtletaId || "",
      atletaBFotoUrl: a2?.fotoUrl || "",
      atletaBGenero: "",
      atletaBCamiseta: a2?.camisetaOpcao || "",
      atletaBValorDevido: a2?.valorDevido || "",
      atletaBAvulso: ehEmailAvulso(a2?.email),
      status: (inscricao.status as any) || "APROVADA",
    });
    // avulso nao tem perfil no Play para buscar camiseta e genero
    if ((a1?.playnaquadraAtletaId || a1?.id) && !ehEmailAvulso(a1?.email)) {
      void preencherDadosDoPerfil("A", { id: a1?.playnaquadraAtletaId || a1.id, email: a1?.email || "" });
    }
    if ((a2?.playnaquadraAtletaId || a2?.id) && !ehEmailAvulso(a2?.email)) {
      void preencherDadosDoPerfil("B", { id: a2?.playnaquadraAtletaId || a2.id, email: a2?.email || "" });
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!podeSalvar) {
      setErro(formIndividual ? "Preencha os dados do atleta (nome e email, ou marque avulso)." : "Preencha os dados dos dois atletas (nome e email, ou marque avulso).");
      return;
    }

    try {
      setSalvando(true);
      const valorAtletaAOriginal = String(editandoInscricao?.equipe.atletas[0]?.valorDevido || "").trim();
      const valorAtletaBOriginal = String(editandoInscricao?.equipe.atletas[1]?.valorDevido || "").trim();
      const payload = {
        equipeNome: form.equipeNome.trim() || undefined,
        capitaoPosicao: formIndividual ? "A" : form.capitaoPosicao,
        status: form.status,
        atletaA: {
          nome: form.atletaANome.trim(),
          email: form.atletaAAvulso && !ehEmailAvulso(form.atletaAEmail) ? "" : form.atletaAEmail.trim(),
          telefone: form.atletaATelefone.trim() || undefined,
          playnaquadraAtletaId: form.atletaAAvulso ? undefined : form.atletaAPlayId || undefined,
          avulso: form.atletaAAvulso,
          fotoUrl: form.atletaAFotoUrl || undefined,
          genero: form.atletaAGenero || null,
          camisetaOpcao: form.atletaACamiseta.trim() || null,
        },
        atletaB: formIndividual
          ? null
          : {
              nome: form.atletaBNome.trim(),
              email: form.atletaBAvulso && !ehEmailAvulso(form.atletaBEmail) ? "" : form.atletaBEmail.trim(),
              telefone: form.atletaBTelefone.trim() || undefined,
              playnaquadraAtletaId: form.atletaBAvulso ? undefined : form.atletaBPlayId || undefined,
              avulso: form.atletaBAvulso,
              fotoUrl: form.atletaBFotoUrl || undefined,
              genero: form.atletaBGenero || null,
              camisetaOpcao: form.atletaBCamiseta.trim() || null,
            },
      };

      const url = editandoInscricao
        ? `/api/v1/torneios/${slug}/categorias/${categoriaId}/inscricoes/${editandoInscricao.id}`
        : `/api/v1/torneios/${slug}/categorias/${categoriaId}/inscricoes`;
      const method = editandoInscricao ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const payloadResposta = (await res.json().catch(() => null)) as any;
      if (!res.ok) {
        throw new Error(payloadResposta?.error || (editandoInscricao ? "Falha ao atualizar inscrição" : "Falha ao criar inscrição"));
      }

      const inscricaoSalvaId =
        editandoInscricao?.id ||
        (typeof payloadResposta?.id === "string" ? payloadResposta.id.trim() : "") ||
        (typeof payloadResposta?.inscricaoId === "string" ? payloadResposta.inscricaoId.trim() : "");

      if (inscricaoSalvaId) {
        const resInscricoes = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/inscricoes`, { cache: "no-store" });
        const listaAtualizada = (await resInscricoes.json().catch(() => null)) as Inscricao[] | { error?: string } | null;
        if (!resInscricoes.ok || !Array.isArray(listaAtualizada)) {
          throw new Error(
            (listaAtualizada as { error?: string } | null)?.error || "Inscrição salva, mas não foi possível atualizar os valores da cobrança"
          );
        }

        const inscricaoAtualizada = listaAtualizada.find((item) => item.id === inscricaoSalvaId) ?? null;
        if (!inscricaoAtualizada) {
          throw new Error("Inscrição salva, mas não foi possível localizar os atletas para ajustar a cobrança");
        }

        const atualizacoesValor = [
          {
            atletaId: inscricaoAtualizada.equipe.atletas[0]?.id || "",
            valorDevido: form.atletaAValorDevido.trim(),
            valorOriginal: valorAtletaAOriginal,
          },
          ...(formIndividual
            ? []
            : [
                {
                  atletaId: inscricaoAtualizada.equipe.atletas[1]?.id || "",
                  valorDevido: form.atletaBValorDevido.trim(),
                  valorOriginal: valorAtletaBOriginal,
                },
              ]),
        ].filter((item) => item.atletaId && (item.valorDevido || item.valorOriginal));

        for (const item of atualizacoesValor) {
          if (item.valorDevido === item.valorOriginal) continue;

          const resPagamento = await fetch(`/api/v1/torneios/${slug}/inscricoes/${inscricaoSalvaId}/pagamentos`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              atletaId: item.atletaId,
              valorDevido: item.valorDevido,
            }),
          });
          const payloadPagamento = (await resPagamento.json().catch(() => null)) as any;
          if (!resPagamento.ok) {
            throw new Error(payloadPagamento?.error || "Falha ao atualizar valor da cobrança");
          }
        }
      }

      await carregar();
      const eraEdicao = Boolean(editandoInscricao);
      setMostraForm(false);
      setEditandoInscricao(null);
      if (sucessoTimeoutRef.current) clearTimeout(sucessoTimeoutRef.current);
      setSucesso(
        eraEdicao
          ? "Inscrição atualizada com sucesso! Atletas alterados, capitão, status e valores atualizados."
          : "Inscrição criada com sucesso!"
      );
      sucessoTimeoutRef.current = setTimeout(() => setSucesso(null), 5500);
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setSalvando(false);
    }
  }

  async function onExcluir(inscricaoId: string) {
    setErro(null);
    const ok = window.confirm("Deseja excluir esta inscrição?");
    if (!ok) return;

    try {
      setExcluindoId(inscricaoId);
      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/inscricoes/${inscricaoId}`, { method: "DELETE" });
      if (!res.ok) {
        const msg = await res.json().catch(() => null);
        throw new Error(msg?.error || "Falha ao excluir inscrição");
      }
      await carregar();
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setExcluindoId(null);
    }
  }

  async function onSincronizarFotos() {
    try {
      setErro(null);
      setSincronizandoFotos(true);
      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/inscricoes/sincronizar-fotos`, {
        method: "POST",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Falha ao sincronizar fotos");
      }
      await carregar();
      alert(
        `Sincronização concluída.\nInscritos: ${data?.totalInscritos ?? 0}\nCom Play ID: ${data?.totalComPlayId ?? 0}\nConsultados no Play: ${data?.consultados ?? 0}\nAtualizados: ${data?.atualizados ?? 0}\nJá estavam atualizados: ${data?.jaAtualizados ?? 0}\nSem foto no Play: ${data?.semFotoNoPlay ?? 0}\nFalhas de consulta: ${data?.falhasConsulta ?? 0}`
      );
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setSincronizandoFotos(false);
    }
  }

  const fila = inscricoes.filter((i) => i.status === "FILA_ESPERA");
  const ocupadas = inscricoes.filter((i) => i.status === "APROVADA" || i.status === "PENDENTE").length;

  async function mudarVaga(i: Inscricao, acao: string) {
    try {
      setErro(null);
      setMudandoVaga(i.id);
      const res = await fetch(`/api/v1/torneios/${slug}/inscricoes/${i.id}/vaga`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error || "Não foi possível mudar a vaga");
      await carregar();
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setMudandoVaga(null);
    }
  }

  const situacaoVaga = (i: Inscricao) => (
    <SituacaoVaga inscricao={i} posicao={fila.indexOf(i) + 1} ocupado={mudandoVaga !== null} onAcao={(acao) => void mudarVaga(i, acao)} />
  );

  async function setAtletaPago(params: { inscricaoId: string; atletaId: string; pago: boolean }) {
    const key = `${params.inscricaoId}:${params.atletaId}`;
    try {
      setErro(null);
      setPagando((p) => ({ ...p, [key]: true }));

      const res = await fetch(`/api/v1/torneios/${slug}/inscricoes/${params.inscricaoId}/pagamentos`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ atletaId: params.atletaId, pago: params.pago }),
      });
      const payload = (await res.json().catch(() => null)) as any;
      if (!res.ok) throw new Error(payload?.error || "Falha ao atualizar pagamento");

      setInscricoes((prev) =>
        prev.map((i) => {
          if (i.id !== params.inscricaoId) return i;
          return {
            ...i,
            equipe: {
              ...i.equipe,
              atletas: i.equipe.atletas.map((a) =>
                a.id === params.atletaId ? { ...a, pago: params.pago, pagamentoStatus: params.pago ? "PAGO" : "PENDENTE" } : a
              ),
            },
          };
        })
      );
      // marcar como pago garante a vaga
      if (vagaPrazoHoras) await carregar();
    } catch (e: any) {
      setErro(e?.message || "Erro ao atualizar pagamento");
    } finally {
      setPagando((p) => ({ ...p, [key]: false }));
    }
  }

  const total = inscricoes.length;

  return (
    <div className="space-y-6">
      <CategoriaHeader
        slug={slug}
        categoriaId={categoriaId}
        categoria={categoria}
        ativa="inscricoes"
        porInscricao={categoriaEhSimples}
        acoes={
          <>
              <button
                type="button"
                onClick={() => void gerarCardDivulgacaoInscritos()}
                disabled={gerandoCardDivulgacao}
                title={vagaPrazoHoras ? "Mostra só as duplas com vaga garantida" : undefined}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium ${
                  gerandoCardDivulgacao ? "bg-slate-300 text-slate-600 cursor-not-allowed" : "bg-orange-500 text-white hover:bg-orange-600"
                }`}
              >
                <ImageIcon className="h-4 w-4" />
                {gerandoCardDivulgacao ? "Gerando card..." : "Card dos inscritos"}
              </button>
              <button
                type="button"
                onClick={() => void gerarInfografico()}
                disabled={gerandoInfografico}
                title="Imagem com o andamento do torneio: grupos, classificação e mata-mata"
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium ${
                  gerandoInfografico ? "bg-slate-300 text-slate-600 cursor-not-allowed" : "bg-[#0d1b3e] text-white hover:bg-[#15244a]"
                }`}
              >
                <Network className="h-4 w-4" />
                {gerandoInfografico ? "Gerando..." : "Infográfico"}
              </button>
              <button
                type="button"
                onClick={onSincronizarFotos}
                disabled={sincronizandoFotos}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium ${
                  sincronizandoFotos ? "bg-slate-300 text-slate-600 cursor-not-allowed" : "bg-emerald-600 text-white hover:bg-emerald-500"
                }`}
              >
                <RefreshCw className={`h-4 w-4 ${sincronizandoFotos ? "animate-spin" : ""}`} />
                {sincronizandoFotos ? "Sincronizando..." : "Atualizar fotos dos inscritos"}
              </button>
              <button
                type="button"
                onClick={abrirNova}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                Nova inscrição
              </button>
          </>
        }
      />

      {erro && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</div>}
      {sucesso && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 flex items-start gap-2">
          <svg className="h-5 w-5 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          <span className="whitespace-normal">{sucesso}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500 uppercase tracking-wider">{vagaPrazoHoras ? "Vagas ocupadas" : "Inscrições"}</div>
              <div className="text-2xl font-bold text-slate-900">
                {vagaPrazoHoras ? `${ocupadas}${categoria?.vagasMaximas ? ` de ${categoria.vagasMaximas}` : ""}` : total}
              </div>
            </div>
            <div className="h-10 w-10 rounded-lg bg-orange-50 flex items-center justify-center">
              <Users className="h-5 w-5 text-orange-600" />
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-5">
          <div className="text-xs text-slate-500 uppercase tracking-wider">{vagaPrazoHoras ? "Esperando pagamento" : "Pendentes"}</div>
          <div className="text-2xl font-bold text-slate-900">{inscricoes.filter((i) => i.status === "PENDENTE").length}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-5">
          <div className="text-xs text-slate-500 uppercase tracking-wider">{vagaPrazoHoras ? "Lista de espera" : "Aprovadas"}</div>
          <div className="text-2xl font-bold text-slate-900">{vagaPrazoHoras ? fila.length : inscricoes.filter((i) => i.status === "APROVADA").length}</div>
        </div>
      </div>

      {categoriaEhDuplasSorteadas(tipoParticipacao) && (
        <DuplasSorteadasPainel slug={slug} categoriaId={categoriaId} onAlterou={() => void carregar()} />
      )}

      {mostraForm && (
        <form onSubmit={onSubmit} className="bg-white rounded-xl border border-slate-100 shadow-sm p-4 sm:p-6 space-y-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="font-semibold text-slate-900">{editandoInscricao ? "Editar inscrição" : "Nova inscrição"}</div>
              {categoriaEhDuplasSorteadas(tipoParticipacao) && (
                <div className="mt-1 inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
                  <Users className="h-3.5 w-3.5" />
                  Duplas sorteadas: inscrição individual com 1 atleta apenas. A formação das duplas será feita posteriormente no sorteio.
                </div>
              )}
            </div>
            <button type="button" onClick={fecharForm} className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900">
              <X className="h-4 w-4" />
              Fechar
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Nome da equipe (opcional)</label>
              <input
                value={form.equipeNome}
                onChange={(e) => setForm((p) => ({ ...p, equipeNome: e.target.value }))}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
              />
              <div className="text-xs text-slate-500">
                {categoriaEhDuplasSorteadas(tipoParticipacao)
                  ? "Ignorado por enquanto — nome da equipe será definido após a formação da dupla no sorteio."
                  : categoriaEhSimples
                    ? "Se vazio, será usado o nome do atleta."
                    : "Se vazio, será gerado automaticamente como Nome1/Nome2."}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as any }))}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white"
              >
                <option value="APROVADA">{vagaPrazoHoras ? "Vaga garantida, mesmo sem pagar" : "APROVADA"}</option>
                <option value="PENDENTE">{vagaPrazoHoras ? `Vaga reservada (${vagaPrazoHoras} h para pagar)` : "PENDENTE"}</option>
                <option value="RECUSADA">{vagaPrazoHoras ? "Recusada" : "RECUSADA"}</option>
                <option value="FILA_ESPERA">{vagaPrazoHoras ? "Lista de espera" : "FILA_ESPERA"}</option>
              </select>
            </div>

            {!formIndividual ? (
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Capitão da dupla</label>
              <select
                value={form.capitaoPosicao}
                onChange={(e) => setForm((p) => ({ ...p, capitaoPosicao: e.target.value === "B" ? "B" : "A" }))}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white"
              >
                <option value="A">{labelCapitaoAtletaA}</option>
                <option value="B">{labelCapitaoAtletaB}</option>
              </select>
              <div className="text-xs text-slate-500">Selecione qual atleta da dupla será o capitão desta inscrição.</div>
            </div>
            ) : null}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-3">
              <div className="font-semibold text-slate-900">Atleta 1</div>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.atletaAAvulso}
                  onChange={(e) => {
                    const avulso = e.target.checked;
                    setAtletaAGeneroPreenchido(false);
                    setForm((p) => ({
                      ...p,
                      atletaAAvulso: avulso,
                      atletaAPlayId: "",
                      atletaAFotoUrl: "",
                      atletaAEmail: avulso || !ehEmailAvulso(p.atletaAEmail) ? p.atletaAEmail : "",
                    }));
                  }}
                  className="h-4 w-4"
                />
                Atleta avulso (sem cadastro no Play na Quadra)
              </label>
              {!form.atletaAAvulso && (
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Buscar atleta</label>
                <input
                  value={buscaAtletaA}
                  onChange={(e) => setBuscaAtletaA(e.target.value)}
                  placeholder="Digite nome ou email…"
                  className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                />
                {buscandoAtletaA && <div className="text-xs text-slate-500">Buscando…</div>}
                {resultadosAtletaA.length > 0 && (
                  <div className="rounded-md border border-slate-200 bg-white overflow-hidden">
                    {resultadosAtletaA.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => {
                          setAtletaAGeneroPreenchido(false);
                          setForm((p) => ({
                            ...p,
                            atletaANome: a.nome,
                            atletaAEmail: a.email,
                            atletaATelefone: a.telefone ?? "",
                            atletaAPlayId: a.id,
                            atletaAFotoUrl: a.fotoUrl ?? "",
                            atletaAGenero: "",
                          }));
                          setBuscaAtletaA("");
                          setResultadosAtletaA([]);
                          void preencherDadosDoPerfil("A", a);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-slate-50"
                      >
                        <div className="text-sm font-medium text-slate-900">{a.nome}</div>
                        <div className="text-xs text-slate-600">
                          {a.email}
                          {a.telefone ? ` • ${a.telefone}` : ""}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              )}
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Nome *</label>
                <input
                  value={form.atletaANome}
                  onChange={(e) => setForm((p) => ({ ...p, atletaANome: e.target.value }))}
                  readOnly={vinculadoA}
                  className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 read-only:bg-slate-50 read-only:text-slate-600"
                />
                {vinculadoA && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    Cadastro do Play na Quadra: nome e email não mudam por aqui.
                    <button
                      type="button"
                      onClick={() => {
                        setAtletaAGeneroPreenchido(false);
                        setForm((p) => ({ ...p, atletaAPlayId: "", atletaANome: "", atletaAEmail: "", atletaATelefone: "", atletaAFotoUrl: "", atletaAGenero: "" }));
                      }}
                      className="font-semibold text-slate-700 underline"
                    >
                      Trocar atleta
                    </button>
                  </div>
                )}
              </div>
              {form.atletaAAvulso ? (
                <div className="text-xs text-slate-500">Avulso entra só com o nome: não acessa o app e só recebe WhatsApp se tiver telefone.</div>
              ) : (
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Email *</label>
                <input
                  value={form.atletaAEmail}
                  readOnly={vinculadoA}
                  onChange={(e) => {
                    setAtletaAGeneroPreenchido(false);
                    setForm((p) => ({ ...p, atletaAEmail: e.target.value }));
                  }}
                  type="email"
                  className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 read-only:bg-slate-50 read-only:text-slate-600"
                />
              </div>
              )}
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Telefone</label>
                <input
                  value={form.atletaATelefone}
                  onChange={(e) => setForm((p) => ({ ...p, atletaATelefone: e.target.value }))}
                  className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                />
              </div>
              {(form.atletaAAvulso || form.atletaAEmail.trim()) && !atletaAGeneroPreenchido && (
                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700">Gênero</label>
                  <select
                    value={form.atletaAGenero}
                    onChange={(e) => setForm((p) => ({ ...p, atletaAGenero: e.target.value as GeneroAtletaForm }))}
                    className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white"
                  >
                    <option value="">Selecione se precisar informar</option>
                    <option value="MASCULINO">Masculino</option>
                    <option value="FEMININO">Feminino</option>
                  </select>
                  <div className="text-xs text-slate-500">Se o perfil no Play não tiver gênero preenchido, informe aqui para salvar junto com a inscrição.</div>
                </div>
              )}
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Camiseta</label>
                {carregandoCamisetaAtleta === "A" ? <div className="text-xs text-slate-500">Buscando camiseta do perfil...</div> : null}
                {torneioCamisetaOpcoes.length > 0 ? (
                  <select
                    value={form.atletaACamiseta}
                    onChange={(e) => setForm((p) => ({ ...p, atletaACamiseta: e.target.value }))}
                    className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white"
                  >
                    <option value="">Selecione</option>
                    {torneioCamisetaOpcoes.map((opcao) => (
                      <option key={opcao} value={opcao}>
                        {opcao}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={form.atletaACamiseta}
                    onChange={(e) => setForm((p) => ({ ...p, atletaACamiseta: e.target.value }))}
                    placeholder="Ex: M, G, Baby Look M"
                    className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                  />
                )}
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Valor da inscrição</label>
                <input
                  value={form.atletaAValorDevido}
                  onChange={(e) => setForm((p) => ({ ...p, atletaAValorDevido: e.target.value }))}
                  placeholder={categoria?.valorInscricao ? `Padrão: ${Number(categoria.valorInscricao).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` : "Ex: 75,00"}
                  className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                />
                <div className="text-xs text-slate-500">Deixe vazio para usar o valor padrão da categoria.</div>
              </div>
            </div>

            {!formIndividual ? (
            <div className="space-y-3">
              <div className="font-semibold text-slate-900">Atleta 2</div>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.atletaBAvulso}
                  onChange={(e) => {
                    const avulso = e.target.checked;
                    setAtletaBGeneroPreenchido(false);
                    setForm((p) => ({
                      ...p,
                      atletaBAvulso: avulso,
                      atletaBPlayId: "",
                      atletaBFotoUrl: "",
                      atletaBEmail: avulso || !ehEmailAvulso(p.atletaBEmail) ? p.atletaBEmail : "",
                    }));
                  }}
                  className="h-4 w-4"
                />
                Atleta avulso (sem cadastro no Play na Quadra)
              </label>
              {!form.atletaBAvulso && (
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Buscar atleta</label>
                <input
                  value={buscaAtletaB}
                  onChange={(e) => setBuscaAtletaB(e.target.value)}
                  placeholder="Digite nome ou email…"
                  className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                />
                {buscandoAtletaB && <div className="text-xs text-slate-500">Buscando…</div>}
                {resultadosAtletaB.length > 0 && (
                  <div className="rounded-md border border-slate-200 bg-white overflow-hidden">
                    {resultadosAtletaB.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => {
                          setAtletaBGeneroPreenchido(false);
                          setForm((p) => ({
                            ...p,
                            atletaBNome: a.nome,
                            atletaBEmail: a.email,
                            atletaBTelefone: a.telefone ?? "",
                            atletaBPlayId: a.id,
                            atletaBFotoUrl: a.fotoUrl ?? "",
                            atletaBGenero: "",
                          }));
                          setBuscaAtletaB("");
                          setResultadosAtletaB([]);
                          void preencherDadosDoPerfil("B", a);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-slate-50"
                      >
                        <div className="text-sm font-medium text-slate-900">{a.nome}</div>
                        <div className="text-xs text-slate-600">
                          {a.email}
                          {a.telefone ? ` • ${a.telefone}` : ""}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              )}
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Nome *</label>
                <input
                  value={form.atletaBNome}
                  onChange={(e) => setForm((p) => ({ ...p, atletaBNome: e.target.value }))}
                  readOnly={vinculadoB}
                  className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 read-only:bg-slate-50 read-only:text-slate-600"
                />
                {vinculadoB && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    Cadastro do Play na Quadra: nome e email não mudam por aqui.
                    <button
                      type="button"
                      onClick={() => {
                        setAtletaBGeneroPreenchido(false);
                        setForm((p) => ({ ...p, atletaBPlayId: "", atletaBNome: "", atletaBEmail: "", atletaBTelefone: "", atletaBFotoUrl: "", atletaBGenero: "" }));
                      }}
                      className="font-semibold text-slate-700 underline"
                    >
                      Trocar atleta
                    </button>
                  </div>
                )}
              </div>
              {form.atletaBAvulso ? (
                <div className="text-xs text-slate-500">Avulso entra só com o nome: não acessa o app e só recebe WhatsApp se tiver telefone.</div>
              ) : (
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Email *</label>
                <input
                  value={form.atletaBEmail}
                  readOnly={vinculadoB}
                  onChange={(e) => {
                    setAtletaBGeneroPreenchido(false);
                    setForm((p) => ({ ...p, atletaBEmail: e.target.value }));
                  }}
                  type="email"
                  className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 read-only:bg-slate-50 read-only:text-slate-600"
                />
              </div>
              )}
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Telefone</label>
                <input
                  value={form.atletaBTelefone}
                  onChange={(e) => setForm((p) => ({ ...p, atletaBTelefone: e.target.value }))}
                  className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                />
              </div>
              {(form.atletaBAvulso || form.atletaBEmail.trim()) && !atletaBGeneroPreenchido && (
                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700">Gênero</label>
                  <select
                    value={form.atletaBGenero}
                    onChange={(e) => setForm((p) => ({ ...p, atletaBGenero: e.target.value as GeneroAtletaForm }))}
                    className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white"
                  >
                    <option value="">Selecione se precisar informar</option>
                    <option value="MASCULINO">Masculino</option>
                    <option value="FEMININO">Feminino</option>
                  </select>
                  <div className="text-xs text-slate-500">Se o perfil no Play não tiver gênero preenchido, informe aqui para salvar junto com a inscrição.</div>
                </div>
              )}
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Camiseta</label>
                {carregandoCamisetaAtleta === "B" ? <div className="text-xs text-slate-500">Buscando camiseta do perfil...</div> : null}
                {torneioCamisetaOpcoes.length > 0 ? (
                  <select
                    value={form.atletaBCamiseta}
                    onChange={(e) => setForm((p) => ({ ...p, atletaBCamiseta: e.target.value }))}
                    className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white"
                  >
                    <option value="">Selecione</option>
                    {torneioCamisetaOpcoes.map((opcao) => (
                      <option key={opcao} value={opcao}>
                        {opcao}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={form.atletaBCamiseta}
                    onChange={(e) => setForm((p) => ({ ...p, atletaBCamiseta: e.target.value }))}
                    placeholder="Ex: M, G, Baby Look M"
                    className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                  />
                )}
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Valor da inscrição</label>
                <input
                  value={form.atletaBValorDevido}
                  onChange={(e) => setForm((p) => ({ ...p, atletaBValorDevido: e.target.value }))}
                  placeholder={categoria?.valorInscricao ? `Padrão: ${Number(categoria.valorInscricao).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` : "Ex: 75,00"}
                  className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                />
                <div className="text-xs text-slate-500">Deixe vazio para usar o valor padrão da categoria.</div>
              </div>
            </div>
            ) : null}
          </div>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
            <button
              type="button"
              onClick={fecharForm}
              className="inline-flex w-full items-center justify-center rounded-md border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 sm:w-auto"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!podeSalvar || salvando}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-orange-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-orange-600 disabled:opacity-50 sm:w-auto"
            >
              <Save className="h-4 w-4" />
              {salvando ? "Salvando…" : editandoInscricao ? "Salvar alterações" : "Salvar inscrição"}
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3 md:hidden">
        {carregando && (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">
            Carregando…
          </div>
        )}

        {!carregando && inscricoes.length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">
            Nenhuma inscrição encontrada.
          </div>
        )}

        {!carregando &&
          inscricoes.map((i) => (
            <div key={i.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start gap-3">
                <div className="flex -space-x-2">
                  {i.equipe.atletas.map((a) => (
                    <img
                      key={a.id}
                      className="inline-block h-10 w-10 rounded-full bg-slate-100 object-cover ring-2 ring-white"
                      src={a.fotoUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(a.nome)}&background=random&color=fff`}
                      alt={a.nome}
                      title={a.nome}
                    />
                  ))}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-900">{i.equipe.nome || "Equipe"}</div>
                  <div className="text-xs text-slate-500"><NomeEquipeComSobrenome atletas={i.equipe.atletas} nomeEquipeFallback={i.equipe.nome} tamanho="sm" separador=" &amp; " /></div>
                  {!categoriaEhSimples || i.equipe.atletas.length > 1 ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {i.equipe.atletas.map((a, indice) => {
                        const ehCapitao = atletaEhCapitao(i, a.id, indice);
                        return (
                          <span
                            key={`${i.id}:${a.id}:capitao-mobile`}
                            className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${ehCapitao ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}
                          >
                            <NomeAtletaSobrenome nome={a.nome} tamanho="sm" />
                            {ehCapitao ? " • Capitão" : ""}
                          </span>
                        );
                      })}
                    </div>
                  ) : null}
                  {vagaPrazoHoras ? (
                    <div className="mt-2">{situacaoVaga(i)}</div>
                  ) : (
                  <div className="mt-2 inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold uppercase text-slate-700">
                    {i.status}
                  </div>
                  )}
                </div>
              </div>

              <div className="mt-4 rounded-xl bg-slate-50 p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Pagamento</div>
                <div className="mt-2 flex flex-col gap-2">
                  {i.equipe.atletas.map((a) => {
                    const key = `${i.id}:${a.id}`;
                    const { primeiroNome, ultimoNome } = separarPrimeiroUltimoNome(a.nome);
                    const firstName = primeiroNome + (ultimoNome ? ` ${ultimoNome}` : "") || "Atleta";
                    const valor = (a.valorDevido ?? categoria?.valorInscricao ?? null) as string | null;
                    const valorLabel = valor
                      ? ` (${Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})`
                      : "";
                    const statusPg = String(a.pagamentoStatus || (a.pago ? "PAGO" : "PENDENTE"));
                    const pago = statusPg === "PAGO";
                    const processando = statusPg === "PROCESSANDO";
                    const statusLabel = pago ? "Pago" : processando ? "Processando" : "Pendente";
                    const statusClass = pago ? "text-emerald-700" : processando ? "text-blue-700" : "text-amber-800";
                    return (
                      <div key={a.id} className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={pago}
                          disabled={Boolean(pagando[key])}
                          onChange={(e) => void setAtletaPago({ inscricaoId: i.id, atletaId: a.id, pago: e.target.checked })}
                          className="h-4 w-4 accent-emerald-600"
                        />
                        <span className={statusClass}>
                          {firstName}: {statusLabel}
                          {valorLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-slate-50 px-3 py-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Inscrição</div>
                  <div className="mt-1 text-slate-800">{new Date(i.dataInscricao).toLocaleString("pt-BR")}</div>
                </div>
                <div className="rounded-xl bg-slate-50 px-3 py-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Atletas</div>
                  <div className="mt-1 text-slate-800">{i.equipe.atletas.length}</div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => void gerarCardInscricao(i)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
                  disabled={!podeGerarCard(i)}
                  title={podeGerarCard(i) ? "Gerar card da inscrição" : "Sem vaga reservada, não há card"}
                >
                  <ImageIcon className="h-4 w-4" />
                  Card
                </button>
                <button
                  type="button"
                  onClick={() => abrirEditar(i)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700"
                >
                  <Pencil className="h-4 w-4" />
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => onExcluir(i.id)}
                  disabled={excluindoId === i.id}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-3 py-2.5 text-xs font-semibold text-red-700 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  {excluindoId === i.id ? "Excluindo…" : "Excluir"}
                </button>
              </div>
            </div>
          ))}
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-slate-100 bg-white p-4 shadow-sm md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-slate-500 border-b border-slate-100">
              <th className="py-3 pr-4 font-medium">Equipe</th>
              <th className="py-3 pr-4 font-medium">Status</th>
              <th className="py-3 pr-4 font-medium">Pagamento</th>
              <th className="py-3 pr-4 font-medium">Inscrição</th>
              <th className="py-3 text-right font-medium">Ações</th>
            </tr>
          </thead>
          <tbody>
            {carregando && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-slate-500">
                  Carregando…
                </td>
              </tr>
            )}

            {!carregando && inscricoes.length === 0 && (
              <tr>
                <td colSpan={5} className="py-10 text-center text-slate-500">
                  Nenhuma inscrição encontrada.
                </td>
              </tr>
            )}

            {!carregando &&
              inscricoes.map((i) => (
                <tr key={i.id} className="border-b border-slate-50 hover:bg-slate-50/70">
                  <td className="py-4 pr-4">
                    <div className="flex items-center gap-3">
                      <div className="flex -space-x-2">
                        {i.equipe.atletas.map((a) => (
                          <img
                            key={a.id}
                            className="inline-block h-10 w-10 rounded-full ring-2 ring-white object-cover bg-slate-100"
                            src={a.fotoUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(a.nome)}&background=random&color=fff`}
                            alt={a.nome}
                            title={a.nome}
                          />
                        ))}
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900">{i.equipe.nome || "Equipe"}</div>
                        <div className="text-xs text-slate-500">
                          <NomeEquipeComSobrenome atletas={i.equipe.atletas} nomeEquipeFallback={i.equipe.nome} tamanho="sm" separador=" &amp; " />
                        </div>
                        {!categoriaEhSimples || i.equipe.atletas.length > 1 ? (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {i.equipe.atletas.map((a, indice) => {
                              const ehCapitao = atletaEhCapitao(i, a.id, indice);
                              return (
                                <span
                                  key={`${i.id}:${a.id}:capitao-desktop`}
                                  className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${ehCapitao ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}
                                >
                                  <NomeAtletaSobrenome nome={a.nome} tamanho="sm" />
                                  {ehCapitao ? " • Capitão" : ""}
                                </span>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td className="py-4 pr-4">
                    {vagaPrazoHoras ? (
                      situacaoVaga(i)
                    ) : (
                      <span className="inline-flex items-center rounded-full px-3 py-1 text-xs font-bold uppercase bg-slate-100 text-slate-700">{i.status}</span>
                    )}
                  </td>
                  <td className="py-4 pr-4">
                    <div className="flex flex-col gap-1.5">
                      {i.equipe.atletas.map((a) => {
                        const key = `${i.id}:${a.id}`;
                        const { primeiroNome, ultimoNome } = separarPrimeiroUltimoNome(a.nome);
                        const firstName = primeiroNome + (ultimoNome ? ` ${ultimoNome}` : "") || "Atleta";
                        const valor = (a.valorDevido ?? categoria?.valorInscricao ?? null) as string | null;
                        const valorLabel = valor
                          ? ` (${Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})`
                          : "";
                        const statusPg = String(a.pagamentoStatus || (a.pago ? "PAGO" : "PENDENTE"));
                        const pago = statusPg === "PAGO";
                        const processando = statusPg === "PROCESSANDO";
                        const statusLabel = pago ? "Pago" : processando ? "Processando" : "Pendente";
                        const statusClass = pago ? "text-emerald-700" : processando ? "text-blue-700" : "text-amber-800";
                        return (
                          <div key={a.id} className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700">
                            <input
                              type="checkbox"
                              checked={pago}
                              disabled={Boolean(pagando[key])}
                              onChange={(e) => void setAtletaPago({ inscricaoId: i.id, atletaId: a.id, pago: e.target.checked })}
                              className="h-4 w-4 accent-emerald-600"
                            />
                            <span className={statusClass}>
                              {firstName}: {statusLabel}
                              {valorLabel}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </td>
                  <td className="py-4 pr-4 text-slate-700">{new Date(i.dataInscricao).toLocaleString("pt-BR")}</td>
                  <td className="py-4 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void gerarCardInscricao(i)}
                        className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={!podeGerarCard(i)}
                        title={podeGerarCard(i) ? "Gerar card da inscrição" : "Sem vaga reservada, não há card"}
                      >
                        <ImageIcon className="h-4 w-4" />
                        Card
                      </button>
                      <button
                        type="button"
                        onClick={() => abrirEditar(i)}
                        className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Pencil className="h-4 w-4" />
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => onExcluir(i.id)}
                        disabled={excluindoId === i.id}
                        className="inline-flex items-center gap-2 rounded-md border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" />
                        {excluindoId === i.id ? "Excluindo…" : "Excluir"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
