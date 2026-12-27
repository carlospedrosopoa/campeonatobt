// Fundo e divulgacao das etapas da Liga: topo claro (cor de papel do logo) e corpo azul, com a marca da Liga e da
// arena sede. Sem depender do navegador, como match-card-desenho.ts.
import { CARD_H, CARD_W, FAIXA_ARENAS, LARANJA_LIGA, caminhoArredondado, textoCabendo, type FontesCard, type ImagemCard } from "@/lib/match-card-desenho";
import { diaDoHorario, mesAno, partesDosDias, textoDias } from "@/lib/etapas-liga";

const PAPEL = "#f5f2ea";
const AZUL = "#122b40";
const X = 90;
const W = CARD_W - X * 2;

export type DadosFundoLiga = {
  /** escudo da liga (fundo claro) */
  logoLiga: ImagemCard | null;
  logoArena: ImagemCard | null;
  arena: string;
  etapa: number;
  nivel: string | null;
  /** AAAA-MM-DD, em ordem; uma arena com poucas quadras divide as categorias em mais de um dia */
  dias: string[];
  /** a arena ainda nao definiu o dia: so o mes de `dias` vale */
  semData: boolean;
  site: string;
};

export type DadosDivulgacao = {
  categorias: { nome: string; dataHorario: string | null }[];
  valor: number | null;
  /** ex.: "por atleta, em cada modalidade" */
  detalheValor: string;
  vagas: number | null;
  linkInscricao: string;
};

/** Fundo 1080x1920; os outros cards escrevem entre MARGEM_TOPO e MARGEM_BASE. */
export function desenharFundoLiga(ctx: CanvasRenderingContext2D, d: DadosFundoLiga, fontes: FontesCard) {
  ctx.fillStyle = PAPEL;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // corpo azul com corte inclinado e faixa laranja na borda
  const corpo = (dy: number, cor: string) => {
    ctx.beginPath();
    ctx.moveTo(0, 588 + dy);
    ctx.lineTo(CARD_W, 500 + dy);
    ctx.lineTo(CARD_W, 1640 - dy);
    ctx.lineTo(0, 1728 - dy);
    ctx.closePath();
    ctx.fillStyle = cor;
    ctx.fill();
  };
  corpo(-22, LARANJA_LIGA);
  corpo(0, AZUL);
  // tela do logo so no canto direito do corpo, sumindo para a esquerda
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 588);
  ctx.lineTo(CARD_W, 500);
  ctx.lineTo(CARD_W, 1640);
  ctx.lineTo(0, 1728);
  ctx.closePath();
  ctx.clip();
  const g = ctx.createLinearGradient(380, 0, CARD_W, 0);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(1, "rgba(255,255,255,0.13)");
  ctx.strokeStyle = g;
  ctx.lineWidth = 8;
  for (let x = -1800; x < CARD_W + 1800; x += 104) {
    ctx.beginPath();
    ctx.moveTo(x, 480);
    ctx.lineTo(x + 1100, 480 + 1265);
    ctx.moveTo(x, 480);
    ctx.lineTo(x - 1100, 480 + 1265);
    ctx.stroke();
  }
  ctx.restore();

  // escudo a esquerda, etapa no meio, arena a direita
  if (d.logoLiga) ctx.drawImage(d.logoLiga, X - 42, 84, 350, 350);
  const lado = 270;
  const ax = CARD_W - X - lado;
  ctx.save();
  caminhoArredondado(ctx, ax, 118, lado, lado, 40);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.clip();
  if (d.logoArena) {
    const e = Math.max(lado / d.logoArena.width, lado / d.logoArena.height);
    const w = d.logoArena.width * e;
    const h = d.logoArena.height * e;
    ctx.drawImage(d.logoArena, ax + (lado - w) / 2, 118 + (lado - h) / 2, w, h);
  } else {
    ctx.fillStyle = AZUL;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(textoCabendo(ctx, d.arena, (px) => `700 ${px}px ${fontes.titulo}`, 44, 24, lado - 30), ax + lado / 2, 118 + lado / 2);
  }
  ctx.restore();
  caminhoArredondado(ctx, ax, 118, lado, lado, 40);
  ctx.lineWidth = 10;
  ctx.strokeStyle = AZUL;
  ctx.stroke();

  const meio = (X + 266 + ax) / 2;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = LARANJA_LIGA;
  ctx.font = `700 150px ${fontes.titulo}`;
  ctx.fillText(`${d.etapa}ª`, meio, 176);
  ctx.fillStyle = AZUL;
  ctx.font = `700 72px ${fontes.titulo}`;
  ctx.fillText("ETAPA", meio, 278);
  if (d.nivel) {
    caminhoArredondado(ctx, meio - 122, 336, 244, 66, 14);
    ctx.fillStyle = AZUL;
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(textoCabendo(ctx, `CATEGORIA ${d.nivel}`, (px) => `700 ${px}px ${fontes.titulo}`, 44, 26, 220), meio, 371);
  }

  // rodape claro
  ctx.textAlign = "left";
  ctx.fillStyle = AZUL;
  ctx.font = `700 58px ${fontes.titulo}`;
  const quando = d.semData ? mesAno(d.dias[0]) : textoDias(d.dias);
  const larguraArena = Math.min(560, W - ctx.measureText(quando).width - 40);
  ctx.fillText(textoCabendo(ctx, d.arena, (px) => `700 ${px}px ${fontes.titulo}`, 58, 34, larguraArena), X, 1800);
  ctx.font = `800 28px ${fontes.texto}`;
  ctx.fillStyle = "rgba(18,43,64,0.7)";
  ctx.fillText(d.site, X, 1852);
  ctx.textAlign = "right";
  ctx.fillStyle = AZUL;
  ctx.font = `700 58px ${fontes.titulo}`;
  ctx.fillText(quando, CARD_W - X, 1800);
}

const dataUtc = (dia: string) => new Date(`${dia}T00:00:00Z`);
const nomeNaData = (dia: string, o: Intl.DateTimeFormatOptions) => dataUtc(dia).toLocaleDateString("pt-BR", { ...o, timeZone: "UTC" }).toUpperCase();

/** Data: numero grande com mes e dia da semana ao lado; com mais de um dia, "30 e 31" (ou "31/01 e 01/02"). */
function desenharData(ctx: CanvasRenderingContext2D, todos: string[], fontes: FontesCard) {
  const { dias, conectivos } = partesDosDias(todos);
  const mesmoMes = dias.every((d) => d.slice(0, 7) === dias[0].slice(0, 7));
  const numeros = dias.map((d) => (mesmoMes ? d.slice(8) : `${d.slice(8)}/${d.slice(5, 7)}`));
  const semanas = dias.map((d) => nomeNaData(d, { weekday: "long" }));
  const semana =
    semanas.length === 1
      ? semanas[0]
      : semanas.map((s, i) => (i ? (conectivos[i - 1] === "," ? ", " : ` ${conectivos[i - 1].toUpperCase()} `) : "") + s.replace("-FEIRA", "")).join("");

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const fonteDia = (px: number) => `700 ${px}px ${fontes.titulo}`;
  const desenharNumeros = (px: number, y: number, pintar: boolean) => {
    let x = X - 8;
    numeros.forEach((n, i) => {
      if (i) {
        ctx.font = fonteDia(px * 0.4);
        ctx.fillStyle = LARANJA_LIGA;
        x += px * 0.08;
        if (pintar) ctx.fillText(conectivos[i - 1], x, y + px * 0.12);
        x += ctx.measureText(conectivos[i - 1]).width + px * 0.08;
      }
      ctx.font = fonteDia(px);
      ctx.fillStyle = "#ffffff";
      if (pintar) ctx.fillText(n, x, y);
      x += ctx.measureText(n).width;
    });
    return x;
  };
  let px = numeros.length === 1 ? 330 : 260;
  while (px > 90 && desenharNumeros(px, 0, false) > (mesmoMes ? 580 : CARD_W - X)) px -= 10;
  const fim = desenharNumeros(px, mesmoMes ? 806 : 770, true);

  const lx = mesmoMes ? fim + 34 : X;
  ctx.fillStyle = "#ffffff";
  if (mesmoMes) ctx.fillText(textoCabendo(ctx, nomeNaData(dias[0], { month: "long" }), fonteDia, 128, 64, CARD_W - X - lx), lx, 764);
  ctx.fillStyle = LARANJA_LIGA;
  ctx.fillText(textoCabendo(ctx, semana, fonteDia, 66, 40, CARD_W - X - lx), lx, mesmoMes ? 864 : 910);
}

export function desenharDivulgacaoEtapa(ctx: CanvasRenderingContext2D, fundo: DadosFundoLiga, d: DadosDivulgacao, fontes: FontesCard) {
  desenharFundoLiga(ctx, fundo, fontes);
  if (fundo.semData) {
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(textoCabendo(ctx, nomeNaData(fundo.dias[0], { month: "long" }), (px) => `700 ${px}px ${fontes.titulo}`, 210, 120, W), X - 6, 754);
    ctx.fillStyle = LARANJA_LIGA;
    ctx.font = `700 58px ${fontes.titulo}`;
    ctx.fillText("DATA A DEFINIR PELA ARENA", X, 918);
  } else desenharData(ctx, fundo.dias, fontes);

  let y = 990;
  const alt = d.categorias.length > 3 ? 90 : 104;
  // com mais de um dia, cada categoria diz o seu
  const recuo = fundo.dias.length > 1 ? 230 : 0;
  for (const c of d.categorias.slice(0, 4)) {
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.fillRect(X, y, W, 3);
    const hora = c.dataHorario
      ? new Date(c.dataHorario).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).replace(":", "h")
      : "";
    ctx.font = `700 66px ${fontes.titulo}`;
    if (recuo && c.dataHorario) {
      const dia = diaDoHorario(c.dataHorario);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(`${nomeNaData(dia, { weekday: "short" }).replace(".", "")} ${dia.slice(8)}`, X, y + alt / 2 + 4);
    }
    ctx.fillStyle = LARANJA_LIGA;
    ctx.fillText(hora, X + recuo, y + alt / 2 + 4);
    ctx.fillStyle = "#ffffff";
    const cx = fundo.semData ? X : X + recuo + (recuo ? 200 : 230);
    ctx.fillText(textoCabendo(ctx, c.nome, (px) => `700 ${px}px ${fontes.titulo}`, 66, 36, CARD_W - X - cx), cx, y + alt / 2 + 4);
    y += alt;
  }
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fillRect(X, y, W, 3);

  // valor e inscricao lado a lado
  y += 44;
  if (d.valor) {
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 120px ${fontes.titulo}`;
    const v = d.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: d.valor % 1 ? 2 : 0 });
    ctx.fillText(v, X, y + 58);
    const tx = X + ctx.measureText(v).width + 34;
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.font = `800 34px ${fontes.texto}`;
    ctx.fillText(d.detalheValor, tx, y + 34);
    if (d.vagas) ctx.fillText(`até ${d.vagas} duplas`, tx, y + 82);
  }
  y += 156;
  ctx.fillStyle = LARANJA_LIGA;
  ctx.fillText(textoCabendo(ctx, `Inscreva-se: ${d.linkInscricao}`, (px) => `700 ${px}px ${fontes.titulo}`, 58, 34, W), X, y + 20);
}

/** "capa" (16:9) para as listas do site; "faixa" (baixa e larga) para o app, que corta as bordas. */
export const TAMANHO_CAPA = { capa: { w: 1600, h: 900 }, faixa: { w: 1800, h: 540 } } as const;
export type TipoCapa = keyof typeof TAMANHO_CAPA;

/** Papel a esquerda e azul com a rede a direita, separados pela faixa laranja inclinada em `divisa`. */
function desenharFundoCapa(ctx: CanvasRenderingContext2D, w: number, h: number, divisa: number) {
  const corte = h * 0.13;
  const azul = (dx: number) => {
    ctx.beginPath();
    ctx.moveTo(divisa + corte / 2 + dx, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, h);
    ctx.lineTo(divisa - corte / 2 + dx, h);
    ctx.closePath();
  };
  ctx.fillStyle = PAPEL;
  ctx.fillRect(0, 0, w, h);
  azul(-22);
  ctx.fillStyle = LARANJA_LIGA;
  ctx.fill();
  azul(0);
  ctx.fillStyle = AZUL;
  ctx.fill();
  ctx.save();
  ctx.clip();
  const g = ctx.createLinearGradient(divisa + 200, 0, w, 0);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(1, "rgba(255,255,255,0.12)");
  ctx.strokeStyle = g;
  ctx.lineWidth = 7;
  for (let x = -h; x < w + h; x += 92) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + h * 0.87, h);
    ctx.moveTo(x, 0);
    ctx.lineTo(x - h * 0.87, h);
    ctx.stroke();
  }
  ctx.restore();
}

/** Logo cortado no quadrado de cantos redondos, sobre branco. */
function desenharLogoArena(ctx: CanvasRenderingContext2D, logo: ImagemCard, x: number, y: number, lado: number) {
  const e = Math.max(lado / logo.width, lado / logo.height);
  const lw = logo.width * e;
  const lh = logo.height * e;
  ctx.save();
  caminhoArredondado(ctx, x, y, lado, lado, lado * 0.15);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.clip();
  ctx.drawImage(logo, x + (lado - lw) / 2, y + (lado - lh) / 2, lw, lh);
  ctx.restore();
}

/** Logos das arenas da temporada lado a lado, sem fundo: o card de dupla cola por cima do seu. */
export function desenharFaixaArenas(ctx: CanvasRenderingContext2D, logos: ImagemCard[], fontes: FontesCard) {
  if (!logos.length) return;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.font = `700 30px ${fontes.titulo}`;
  ctx.fillText("ARENAS DA LIGA", CARD_W / 2, 17);
  const n = logos.length;
  const vao = n > 5 ? 20 : 44;
  const lado = Math.min(118, (W - vao * (n - 1)) / n);
  const x = (CARD_W - n * lado - (n - 1) * vao) / 2;
  logos.forEach((l, i) => desenharLogoArena(ctx, l, x + i * (lado + vao), FAIXA_ARENAS.h - 126, lado));
}

export const TAMANHO_DIVULGACAO = { w: 1200, h: 630 } as const;
export type DadosCapaDivulgacao = { logoLiga: ImagemCard | null; logosArenas: ImagemCard[]; periodo: string; detalhes: string };

/** Imagem do link da pagina da liga: escudo, periodo da temporada, categorias e as arenas. */
export function desenharCapaDivulgacao(ctx: CanvasRenderingContext2D, d: DadosCapaDivulgacao, fontes: FontesCard) {
  const { w, h } = TAMANHO_DIVULGACAO;
  desenharFundoCapa(ctx, w, h, 480);
  if (d.logoLiga) ctx.drawImage(d.logoLiga, 22, 105, 420, 420);
  const x = 556;
  const largura = w - 56 - x;
  const titulo = (px: number) => `700 ${px}px ${fontes.titulo}`;
  const temArenas = d.logosArenas.length > 0;
  const y = temArenas ? 120 : 220;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(textoCabendo(ctx, "CIRCUITO DE BEACH TENNIS", titulo, 64, 36, largura), x, y);
  ctx.fillStyle = LARANJA_LIGA;
  ctx.fillText(textoCabendo(ctx, d.periodo, titulo, 60, 32, largura), x, y + 82);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(textoCabendo(ctx, d.detalhes, titulo, 42, 26, largura), x, y + 154);
  const logos = d.logosArenas.slice(0, 6);
  const vao = 20;
  const lado = Math.min(140, (largura - vao * (logos.length - 1)) / logos.length);
  logos.forEach((l, i) => desenharLogoArena(ctx, l, x + i * (lado + vao), 400, lado));
}

/** Capa do torneio: escudo da Liga no papel, a esquerda; arena, etapa e data no azul, a direita. */
export function desenharCapaLiga(ctx: CanvasRenderingContext2D, tipo: TipoCapa, d: DadosFundoLiga, fontes: FontesCard) {
  const { w, h } = TAMANHO_CAPA[tipo];
  const alta = tipo === "capa";
  // medidas: escudo, divisa, coluna de texto e logo da arena
  const m = alta
    ? { escudo: 560, ex: 34, divisa: 650, x: 740, fim: w - 70, logo: 260, topo: 190, linha1: 610, linha2: 712 }
    : { escudo: 380, ex: 180, divisa: 630, x: 700, fim: w - 190, logo: 200, topo: 88, linha1: 354, linha2: 426 };
  desenharFundoCapa(ctx, w, h, m.divisa);

  if (d.logoLiga) ctx.drawImage(d.logoLiga, m.ex, (h - m.escudo) / 2, m.escudo, m.escudo);

  const titulo = (px: number) => `700 ${px}px ${fontes.titulo}`;
  ctx.textBaseline = "middle";
  let tx = m.x;
  if (d.logoArena) {
    desenharLogoArena(ctx, d.logoArena, m.x, m.topo, m.logo);
    tx += m.logo + m.logo * 0.18;
  }
  ctx.textAlign = "left";
  ctx.fillStyle = LARANJA_LIGA;
  ctx.fillText(textoCabendo(ctx, `${d.etapa}ª ETAPA`, titulo, m.logo * 0.6, 40, m.fim - tx), tx, m.topo + m.logo * (d.nivel ? 0.3 : 0.5));
  if (d.nivel) {
    ctx.fillStyle = "#ffffff";
    ctx.fillText(textoCabendo(ctx, `CATEGORIA ${d.nivel}`, titulo, m.logo * 0.37, 30, m.fim - tx), tx, m.topo + m.logo * 0.8);
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillText(textoCabendo(ctx, d.arena, titulo, alta ? 96 : 70, 40, m.fim - m.x), m.x, m.linha1);
  ctx.fillStyle = LARANJA_LIGA;
  ctx.fillText(textoCabendo(ctx, d.semData ? mesAno(d.dias[0]) : textoDias(d.dias), titulo, alta ? 84 : 64, 36, m.fim - m.x), m.x, m.linha2);
}
