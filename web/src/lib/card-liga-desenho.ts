// Fundo e divulgacao das etapas da Liga: topo claro (cor de papel do logo) e corpo azul, com a marca da Liga e da
// arena sede. Sem depender do navegador, como match-card-desenho.ts.
import { CARD_H, CARD_W, LARANJA_LIGA, caminhoArredondado, textoCabendo, type FontesCard, type ImagemCard } from "@/lib/match-card-desenho";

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
  /** AAAA-MM-DD */
  data: string;
  site: string;
};

export type DadosDivulgacao = {
  categorias: { nome: string; dataHorario: string | null }[];
  valor: number | null;
  /** ex.: d.detalheValor */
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
  ctx.fillText(textoCabendo(ctx, d.arena, (px) => `700 ${px}px ${fontes.titulo}`, 58, 34, 560), X, 1800);
  ctx.font = `800 28px ${fontes.texto}`;
  ctx.fillStyle = "rgba(18,43,64,0.7)";
  ctx.fillText(d.site, X, 1852);
  ctx.textAlign = "right";
  ctx.fillStyle = AZUL;
  ctx.font = `700 58px ${fontes.titulo}`;
  ctx.fillText(d.data.split("-").reverse().join("/"), CARD_W - X, 1800);
}

export function desenharDivulgacaoEtapa(ctx: CanvasRenderingContext2D, fundo: DadosFundoLiga, d: DadosDivulgacao, fontes: FontesCard) {
  desenharFundoLiga(ctx, fundo, fontes);
  const [ano, mes, dia] = fundo.data.split("-").map(Number);
  const dt = new Date(Date.UTC(ano, mes - 1, dia));
  const semana = dt.toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" }).toUpperCase();
  const mesNome = dt.toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" }).toUpperCase();

  // data: numero grande com mes e dia da semana ao lado
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 330px ${fontes.titulo}`;
  const num = String(dia).padStart(2, "0");
  ctx.fillText(num, X - 8, 806);
  const lx = X + ctx.measureText(num).width + 34;
  ctx.fillText(textoCabendo(ctx, mesNome, (px) => `700 ${px}px ${fontes.titulo}`, 128, 64, CARD_W - X - lx), lx, 764);
  ctx.fillStyle = LARANJA_LIGA;
  ctx.fillText(textoCabendo(ctx, semana, (px) => `700 ${px}px ${fontes.titulo}`, 66, 40, CARD_W - X - lx), lx, 864);

  let y = 990;
  const alt = 104;
  for (const c of d.categorias.slice(0, 4)) {
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.fillRect(X, y, W, 3);
    const hora = c.dataHorario
      ? new Date(c.dataHorario).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).replace(":", "h")
      : "";
    ctx.fillStyle = LARANJA_LIGA;
    ctx.font = `700 66px ${fontes.titulo}`;
    ctx.fillText(hora, X, y + alt / 2 + 4);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(textoCabendo(ctx, c.nome, (px) => `700 ${px}px ${fontes.titulo}`, 66, 36, W - 230), X + 230, y + alt / 2 + 4);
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
    ctx.fillText("por atleta, em cada modalidade", tx, y + 34);
    if (d.vagas) ctx.fillText(`até ${d.vagas} duplas`, tx, y + 82);
  }
  y += 156;
  ctx.fillStyle = LARANJA_LIGA;
  ctx.fillText(textoCabendo(ctx, `Inscreva-se: ${d.linkInscricao}`, (px) => `700 ${px}px ${fontes.titulo}`, 58, 34, W), X, y + 20);
}
