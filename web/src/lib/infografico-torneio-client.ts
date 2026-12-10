// Infografico do andamento de uma categoria (grupos -> classificacao geral -> mata-mata), layout fixo 1080x1920.
// A chave segue a mesma ordem de sementes do servidor (ordemSementesChave), entao a imagem bate com os jogos gerados.
import { ordemSementesChave } from "@/lib/cruzamento-sem-repeticao";

export type InfograficoParams = {
  torneioNome: string;
  categoriaNome: string;
  dataLabel?: string | null; // ex.: "12/12"
  feminino: boolean;
  participante: "dupla" | "atleta";
  totalParticipantes: number;
  tamanhosGrupos: number[];
  porGrupo: number;
  melhoresTerceiros: number;
  temMataMata: boolean;
  terceiroLugar: boolean;
  /** Super Campeonato: grupo unico em pontos corridos; passam os N melhores (porGrupo = N) */
  superCampeonato?: { formatoPontos: "2_SET_SUPER_TIE" | "1_SET" } | null;
  logoUrl?: string;
};

const W = 1080;
const H = 1920;
const C = {
  bg1: "#0d1b3e",
  bg2: "#070b18",
  laranja: "#ff7a1a",
  ouro: "#f5c542",
  prata: "#c9d3e0",
  bronze: "#e0a064",
  azul: "#8fb3e8",
  cinza: "#5b6782",
  texto: "#ffffff",
  sub: "#a9b4cc",
  caixa: "#15244a",
  borda: "#2a3d6e",
};
const F = "Segoe UI, Arial, Helvetica, sans-serif";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

type TextoOpts = { size?: number; w?: number; fill?: string; anchor?: "start" | "middle" | "end"; ls?: number };
function t(x: number, y: number, s: string, o: TextoOpts = {}) {
  return `<text x="${x}" y="${y}" font-family="${F}" font-size="${o.size ?? 28}" font-weight="${o.w ?? 600}" fill="${o.fill ?? C.texto}" text-anchor="${o.anchor ?? "start"}"${o.ls ? ` letter-spacing="${o.ls}"` : ""}>${esc(s)}</text>`;
}
function rect(x: number, y: number, w: number, h: number, o: { r?: number; fill?: string; stroke?: string; sw?: number; opacity?: number } = {}) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.r ?? 16}" fill="${o.fill ?? C.caixa}" stroke="${o.stroke ?? C.borda}" stroke-width="${o.sw ?? 2}"${o.opacity != null ? ` opacity="${o.opacity}"` : ""}/>`;
}
function linha(pts: [number, number][], cor = C.borda) {
  return `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${cor}" stroke-width="4" stroke-linejoin="round"/>`;
}
function secao(y: number, n: string, titulo: string) {
  return `<circle cx="70" cy="${y - 10}" r="26" fill="${C.laranja}"/>` + t(70, y, n, { size: 30, w: 800, anchor: "middle" }) + t(112, y, titulo, { size: 34, w: 800, ls: 1 });
}

const ord = (n: number) => `${n}º`;

function palavraOrdinal(n: number, fem: boolean, plural: boolean) {
  const base = ["primeir", "segund", "terceir", "quart", "quint", "sext"][n - 1] ?? `${n}ª`;
  if (n > 6) return `${n}${fem ? "ª" : "º"}${plural ? "s" : ""}`;
  return `${base}${fem ? "a" : "o"}${plural ? "s" : ""}`;
}

function corDaPosicao(pos: number) {
  return pos === 1 ? C.ouro : pos === 2 ? C.prata : pos === 3 ? C.bronze : C.azul;
}

function nomeRodada(vagas: number) {
  return vagas >= 16 ? "OITAVAS" : vagas === 8 ? "QUARTAS" : vagas === 4 ? "SEMI" : "FINAL";
}
function nomeRodadaExtenso(vagas: number) {
  return vagas >= 16 ? "oitavas" : vagas === 8 ? "quartas" : vagas === 4 ? "semifinais" : "final";
}

/** Quantidades de classificados que o mata-mata aceita (mesmas do servidor). */
export function infograficoSuportaClassificados(total: number) {
  return [2, 4, 6, 8, 10, 12, 16].includes(total);
}

export function montarSvgInfografico(p: InfograficoParams, logoDataUrl?: string | null) {
  const fem = p.feminino;
  const art = fem ? "as" : "os";
  const grupos = p.tamanhosGrupos.length;
  const T = p.temMataMata ? grupos * p.porGrupo + p.melhoresTerceiros : 0;
  const part = p.participante;

  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.bg1}"/><stop offset="1" stop-color="${C.bg2}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/>`;
  s += `<rect x="0" y="0" width="${W}" height="10" fill="${C.laranja}"/>`;

  // cabecalho
  const titulo = p.torneioNome.trim().toUpperCase();
  const tamTitulo = Math.max(34, Math.min(66, Math.floor(980 / (Math.max(titulo.length, 1) * 0.66))));
  s += t(W / 2, 105, titulo, { size: tamTitulo, w: 900, anchor: "middle", ls: 2 });
  // a data so entra no subtitulo se ja nao estiver no nome do torneio (ex.: "Resenha do Mário 12/12")
  const dataSub = p.dataLabel && !titulo.includes(p.dataLabel) ? p.dataLabel : null;
  const subtitulo = [dataSub, p.categoriaNome.toUpperCase()].filter(Boolean).join(" · ");
  s += t(W / 2, 158, subtitulo, { size: 38, w: 800, anchor: "middle", fill: C.laranja, ls: 3 });
  s += t(W / 2, 202, `Como funciona ${p.superCampeonato ? "o Super Campeonato" : "o torneio"} · ${p.totalParticipantes} ${part}s`, { size: 28, w: 500, anchor: "middle", fill: C.sub });

  let y = 275;
  const sc = p.superCampeonato ?? null;
  if (sc) {
    // 1. fase classificatoria do Super Campeonato: grupo unico, pontos por resultado
    s += secao(y, "1", "FASE CLASSIFICATÓRIA");
    const bx = 90;
    const bw2 = 900;
    const by = y + 30;
    const linhasPts =
      sc.formatoPontos === "1_SET"
        ? [["Vitória no set", "3 pts"], ["Vitória no tie-break", "2 pts"], ["Derrota no tie-break", "1 pt"], ["Derrota no set", "0"], ["Vitória por WO", "3 pts"]]
        : [["Vitória por 2 × 0", "3 pts"], ["Vitória por 2 × 1", "2 pts"], ["Derrota por 1 × 2", "1 pt"], ["Derrota por 0 × 2", "0"], ["Vitória por WO", "3 pts"]];
    const bh2 = 110 + linhasPts.length * 46;
    s += rect(bx, by, bw2, bh2);
    s += t(W / 2, by + 50, `GRUPO ÚNICO · ${p.totalParticipantes} ${part}s`, { size: 30, w: 800, anchor: "middle" });
    s += t(W / 2, by + 84, "Jogos em rodadas · pontos corridos", { size: 24, w: 500, anchor: "middle", fill: C.sub });
    linhasPts.forEach(([a, b], i) => {
      const yy = by + 110 + i * 46;
      s += `<rect x="${bx + 40}" y="${yy}" width="${bw2 - 80}" height="38" rx="19" fill="${C.bg2}" opacity="0.55"/>`;
      s += t(bx + 70, yy + 27, a, { size: 25, w: 600 });
      s += t(bx + bw2 - 70, yy + 27, b, { size: 26, w: 900, anchor: "end", fill: i < 3 || i === 4 ? C.ouro : C.sub });
    });
    y = by + bh2 + 50;
    s += t(W / 2, y, `Passam ${art} ${T} melhores da classificação para o mata-mata`, { size: 29, w: 700, anchor: "middle" });
  } else {
  // 1. grupos
  s += secao(y, "1", grupos > 1 ? "FASE DE GRUPOS" : "GRUPO ÚNICO");
  const cols = grupos <= 3 ? grupos : grupos === 4 ? 2 : grupos <= 6 ? 3 : 4;
  const gap = cols >= 4 ? 20 : 30;
  const bw = Math.min(cols <= 2 ? 360 : 300, Math.floor((1000 - (cols - 1) * gap) / cols));
  const maxTam = Math.max(...p.tamanhosGrupos, 1);
  const alturaLinha = maxTam > 5 ? 19 : 23;
  const bh = 52 + maxTam * alturaLinha + 8;
  const y0 = y + 30;
  const linhasGrupo = Math.ceil(grupos / cols);
  p.tamanhosGrupos.forEach((tam, i) => {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const naLinha = Math.min(cols, grupos - row * cols);
    const x0 = (W - (naLinha * bw + (naLinha - 1) * gap)) / 2 + col * (bw + gap);
    const yy = y0 + row * (bh + 22);
    s += rect(x0, yy, bw, bh);
    s += t(x0 + 20, yy + 38, grupos > 1 ? `GRUPO ${"ABCDEFGHIJKLMNOPQRSTUVWXYZ"[i] ?? i + 1}` : "GRUPO", { size: 26, w: 800 });
    for (let k = 0; k < tam; k++) {
      const pos = k + 1;
      const classifica = p.temMataMata ? pos <= p.porGrupo : pos <= 2;
      const podeTerceiro = p.temMataMata && p.melhoresTerceiros > 0 && pos === p.porGrupo + 1;
      const cor = classifica || podeTerceiro ? corDaPosicao(pos) : C.cinza;
      const op = classifica ? 1 : podeTerceiro ? 0.7 : 0.45;
      const yy2 = yy + 52 + k * alturaLinha;
      s += `<rect x="${x0 + 20}" y="${yy2}" width="${bw - 40}" height="${alturaLinha - 5}" rx="${(alturaLinha - 5) / 2}" fill="${cor}" opacity="${op}"/>`;
      s += t(x0 + 32, yy2 + alturaLinha - 8, ord(pos), { size: 15, w: 800, fill: C.bg2 });
    }
  });
  y = y0 + linhasGrupo * (bh + 22) + 18;
  const jogos = Array.from(new Set(p.tamanhosGrupos.map((n) => n - 1))).sort((a, b) => a - b);
  const jogosTxt = jogos.length === 1 ? `${jogos[0]} jogos por ${part}` : `${jogos.join(" ou ")} jogos por ${part}`;
  s += t(W / 2, y, `Todos contra todos no grupo · ${jogosTxt}`, { size: 27, w: 500, anchor: "middle", fill: C.sub });

  if (!p.temMataMata) {
    s += t(W / 2, y + 40, `Sem mata-mata: vale a classificação do grupo`, { size: 29, w: 700, anchor: "middle" });
    y += 130;
    s += secao(y, "2", "RESULTADO");
    s += rect(140, y + 40, 800, 120, { r: 18, fill: C.laranja, stroke: C.laranja });
    s += t(W / 2, y + 92, `1º lugar: ${fem ? "campeãs" : "campeões"}`, { size: 34, w: 900, anchor: "middle" });
    s += t(W / 2, y + 134, `2º lugar: vice · 3º lugar: terceiro`, { size: 26, w: 600, anchor: "middle" });
    s += t(W / 2, y + 220, "Desempate: vitórias, depois saldo de games", { size: 25, w: 500, anchor: "middle", fill: C.sub });
    return finalizar(s, [], logoDataUrl);
  }

  const passamTxt =
    p.porGrupo === 1
      ? `Passa a ${fem ? "primeira" : "primeiro"} de cada grupo`
      : `Passam ${art} ${p.porGrupo} ${palavraOrdinal(1, fem, true)} de cada grupo`;
  const extrasTxt = p.melhoresTerceiros > 0 ? ` + ${p.melhoresTerceiros} melhores ${palavraOrdinal(p.porGrupo + 1, fem, true)}` : "";
  s += t(W / 2, y + 40, `${passamTxt}${extrasTxt} → ${T} ${fem ? "classificadas" : "classificados"}`, {
    size: extrasTxt ? 25 : 29,
    w: 700,
    anchor: "middle",
  });
  }

  // estrutura da chave
  let tamanho = 1;
  while (tamanho < T) tamanho *= 2;
  const ordem = ordemSementesChave(tamanho);
  type Primeira = { x: number; y: number; jogo: boolean };
  const primeira: Primeira[] = [];
  for (let i = 0; i < ordem.length; i += 2) {
    const a = Math.min(ordem[i], ordem[i + 1]);
    const b = Math.max(ordem[i], ordem[i + 1]);
    primeira.push({ x: a, y: b, jogo: b <= T });
  }
  const temByes = primeira.some((m) => !m.jogo);
  const byes = primeira.filter((m) => !m.jogo).length;
  // re-seed por ranking depois da primeira rodada: 10 classificados e Super Campeonato com byes
  const reseed10 = T === 10 || Boolean(sc && temByes);
  const jogosPrimeira = primeira.filter((m) => m.jogo);
  // com re-seed e 2+ jogos, o vencedor nao vai para um lado fixo: vai para a vaga da sua colocacao
  const reseedSolto = reseed10 && jogosPrimeira.length >= 2;
  // estruturas em que o servidor cruza os grupos (1º de um x 2º de outro) em vez de usar a ordem geral
  let cruzamento: [string, string][] | null = null;
  if (p.melhoresTerceiros === 0) {
    if (grupos === 4 && p.porGrupo === 2) {
      cruzamento = [["1º A", "2º D"], ["1º B", "2º C"], ["1º C", "2º B"], ["1º D", "2º A"]];
    } else if (grupos === 2 && p.porGrupo === 2) {
      cruzamento = [["1º A", "2º B"], ["1º B", "2º A"]];
    } else if (grupos === 2 && p.porGrupo === 4) {
      cruzamento = [["1º A", "4º B"], ["2º A", "3º B"], ["1º B", "4º A"], ["2º B", "3º A"]];
    }
  }
  const comByes = temByes && !cruzamento;

  // 2. classificacao geral (ou classificados por grupo, quando a chave cruza os grupos)
  y += 100;
  s += secao(y, "2", cruzamento ? "CLASSIFICADOS" : "CLASSIFICAÇÃO GERAL");
  const cg = T > 12 ? 8 : 12;
  const cw = Math.min(70, Math.floor((1000 - (T - 1) * cg) / T));
  const x0c = (W - (T * cw + (T - 1) * cg)) / 2;
  const yc = y + 32;
  const posGrupoDaSemente = (i: number) => {
    const faixa = Math.floor(i / grupos) + 1;
    return faixa <= p.porGrupo ? faixa : p.porGrupo + 1;
  };
  for (let i = 0; i < T && cruzamento; i++) {
    const g = Math.floor(i / p.porGrupo);
    const pos = (i % p.porGrupo) + 1;
    const x = x0c + i * (cw + cg);
    s += `<rect x="${x}" y="${yc}" width="${cw}" height="70" rx="14" fill="${corDaPosicao(pos)}"/>`;
    s += t(x + cw / 2, yc + 30, ord(pos), { size: 20, w: 900, anchor: "middle", fill: C.bg2 });
    s += t(x + cw / 2, yc + 58, "ABCDEFGH"[g] ?? "", { size: 24, w: 900, anchor: "middle", fill: C.bg2 });
  }
  for (let i = 0; i < T && !cruzamento; i++) {
    const bye = temByes && i < byes;
    const x = x0c + i * (cw + cg);
    s += `<rect x="${x}" y="${yc}" width="${cw}" height="70" rx="14" fill="${corDaPosicao(posGrupoDaSemente(i))}"${bye ? ` stroke="${C.laranja}" stroke-width="5"` : ""}/>`;
    s += t(x + cw / 2, yc + 47, ord(i + 1), { size: cw < 60 ? 22 : 28, w: 900, anchor: "middle", fill: C.bg2 });
  }
  let yTxt = yc + 125;
  if (comByes) {
    s += `<rect x="${x0c}" y="${yc + 84}" width="${byes * (cw + cg) - cg}" height="8" rx="4" fill="${C.laranja}"/>`;
    s += t(x0c, yc + 125, `${byes} ${byes === 1 ? "melhor" : "melhores"}: direto para ${tamanho / 2 === 8 ? "as quartas" : tamanho / 2 === 4 ? "a semifinal" : "as oitavas"}`, {
      size: 24,
      w: 700,
      fill: C.laranja,
    });
    yTxt = yc + 172;
  } else {
    yTxt = yc + 125;
  }
  const faixas: string[] = [];
  for (let faixa = 1; faixa <= p.porGrupo; faixa++) {
    const ini = (faixa - 1) * grupos + 1;
    const fim = faixa * grupos;
    faixas.push(`${ini === fim ? ord(ini) : `${ord(ini)} ao ${ord(fim)}`}: ${palavraOrdinal(faixa, fem, true)}`);
  }
  if (p.melhoresTerceiros > 0) {
    const ini = p.porGrupo * grupos + 1;
    faixas.push(`${ini === T ? ord(ini) : `${ord(ini)} ao ${ord(T)}`}: melhores ${palavraOrdinal(p.porGrupo + 1, fem, true)}`);
  }
  if (cruzamento) {
    s += t(W / 2, yTxt, `Cruzamento entre grupos: o 1º de um grupo enfrenta o ${p.porGrupo === 4 ? "4º" : "2º"} de outro`, { size: 25, w: 600, anchor: "middle" });
    s += t(W / 2, yTxt + 36, "Ordem no grupo: vitórias, depois saldo de games", { size: 25, w: 500, anchor: "middle", fill: C.sub });
  } else if (grupos > 1) {
    const faixaTxt = faixas.join(" · ");
    s += t(W / 2, yTxt, faixaTxt, { size: faixaTxt.length > 60 ? 22 : 26, w: 600, anchor: "middle" });
    s += t(W / 2, yTxt + 36, "Ordem por vitórias, depois saldo de games", { size: 25, w: 500, anchor: "middle", fill: C.sub });
  } else {
    s += t(W / 2, yTxt, sc ? "Desempate: pontos, vitórias, sets pró, saldo de games" : "Ordem da classificação do grupo", { size: 26, w: 600, anchor: "middle" });
  }

  // 3. mata-mata
  y = yTxt + 100;
  s += secao(y, "3", "MATA-MATA");
  const yb = y + 40;
  const notas: string[] = [];

  // colunas: [alimentadoras (se byes)], folha, intermediarias..., final
  // folha = segunda rodada quando ha byes (combina pares da primeira rodada), senao a primeira rodada
  type Caixa = { linhas: [string, string]; feeders: (string | null)[]; cy: number };
  const folhaVagas = comByes ? tamanho / 2 : tamanho;
  const folha: Caixa[] = [];
  if (cruzamento) {
    for (const [a, b] of cruzamento) folha.push({ linhas: [a, b], feeders: [null, null], cy: 0 });
  } else if (comByes && reseedSolto) {
    const ordemFolha = ordemSementesChave(folhaVagas);
    const nv = jogosPrimeira.length;
    const rotVenc = (k: number) => {
      const r2 = nomeRodadaExtenso(tamanho);
      if (nv === 2) return k === 1 ? `Melhor venc. ${r2}` : `Pior venc. ${r2}`;
      return `${k}º melhor venc.`;
    };
    const rot = (pos: number) => (pos <= byes ? ord(pos) : rotVenc(pos - byes));
    for (let i = 0; i < ordemFolha.length; i += 2) {
      folha.push({ linhas: [rot(ordemFolha[i]), rot(ordemFolha[i + 1])], feeders: [null, null], cy: 0 });
    }
  } else if (comByes) {
    for (let i = 0; i < primeira.length; i += 2) {
      const lado = [primeira[i], primeira[i + 1]].map((m) => {
        if (!m.jogo) return { txt: ord(m.x), feeder: null as string | null };
        return { txt: reseed10 ? `Venc. ${nomeRodadaExtenso(tamanho)}` : `Venc. ${ord(m.x)}×${ord(m.y)}`, feeder: `${ord(m.x)} × ${ord(m.y)}` };
      });
      folha.push({ linhas: [lado[0].txt, lado[1].txt], feeders: [lado[0].feeder, lado[1].feeder], cy: 0 });
    }
  } else {
    for (const m of primeira) folha.push({ linhas: [ord(m.x), ord(m.y)], feeders: [null, null], cy: 0 });
  }
  const rodadasDepois: number[] = [];
  for (let v = folhaVagas / 2; v >= 2; v /= 2) rodadasDepois.push(v);
  const folhaEhFinal = folhaVagas === 2;
  const colunas: { nome: string; tipo: "feeder" | "folha" | "meio" | "final" }[] = [];
  if (comByes) colunas.push({ nome: nomeRodada(tamanho), tipo: "feeder" });
  if (!folhaEhFinal) colunas.push({ nome: nomeRodada(folhaVagas), tipo: "folha" });
  rodadasDepois.forEach((v) => colunas.push({ nome: nomeRodada(v), tipo: v === 2 ? "final" : "meio" }));
  if (folhaEhFinal) colunas.push({ nome: "FINAL", tipo: "final" });

  const nCol = colunas.length;
  const gapCol = 35;
  const colW = Math.floor((1000 - (nCol - 1) * gapCol) / nCol);
  const colX = colunas.map((_, i) => 40 + i * (colW + gapCol));
  colunas.forEach((c, i) => (s += t(colX[i] + colW / 2, yb + 10, c.nome, { size: 24, w: 800, anchor: "middle", fill: C.laranja, ls: 2 })));

  const yFimChave = H - 290;
  const areaTopo = yb + 30;
  const nFolha = folhaEhFinal ? 1 : folha.length;
  const slot = Math.min(150, Math.floor((yFimChave - areaTopo) / Math.max(nFolha, 1)));
  const qh = Math.min(106, slot - 22);
  const tamLinha = qh < 80 ? 20 : 27;
  const idxFolha = colunas.findIndex((c) => c.tipo === "folha");
  let yMaxChave = areaTopo;

  if (!folhaEhFinal) {
    const cx = colX[idxFolha];
    folha.forEach((cx2, i) => {
      const yy = areaTopo + i * slot;
      cx2.cy = yy + qh / 2;
      s += rect(cx, yy, colW, qh, { r: 14 });
      yMaxChave = Math.max(yMaxChave, yy + qh);
      if (qh < 80) {
        s += t(cx + colW / 2, yy + qh / 2 + 9, `${cx2.linhas[0]} × ${cx2.linhas[1]}`, { size: 26, w: 800, anchor: "middle", fill: C.ouro });
        return;
      }
      cx2.linhas.forEach((txt, k) => {
        const ehSemente = !/venc/i.test(txt);
        const ty = k === 0 ? yy + qh / 2 - (qh < 80 ? 10 : 16) : yy + qh - (qh < 80 ? 10 : 16);
        s += t(cx + 18, ty, txt, { size: txt.length > 13 ? Math.min(tamLinha, 22) : tamLinha, w: ehSemente ? 800 : 700, fill: ehSemente ? (cruzamento ? corDaPosicao(parseInt(txt, 10) || 1) : C.ouro) : C.sub });
      });
      s += `<line x1="${cx + 14}" y1="${yy + qh / 2}" x2="${cx + colW - 14}" y2="${yy + qh / 2}" stroke="${C.borda}" stroke-width="2"/>`;
      // jogos da rodada anterior que alimentam esta caixa
      cx2.feeders.forEach((f, k) => {
        if (!f) return;
        const dois = Boolean(cx2.feeders[0] && cx2.feeders[1]);
        const fh = dois ? Math.min(60, qh / 2 - 4) : Math.min(70, qh - 30);
        const fy = dois ? (k === 0 ? yy + qh / 4 - fh / 2 - 4 : yy + (qh * 3) / 4 - fh / 2 + 4) : yy + qh / 2 - fh / 2;
        s += rect(colX[0], fy, colW, fh, { r: 14, stroke: C.laranja });
        s += t(colX[0] + colW / 2, fy + fh / 2 + 10, f, { size: fh < 60 ? 24 : 30, w: 800, anchor: "middle" });
        const alvoY = k === 0 ? yy + qh / 4 : yy + (qh * 3) / 4;
        s += linha([[colX[0] + colW, fy + fh / 2], [cx, alvoY]], C.laranja);
      });
    });
    if (comByes && reseedSolto) {
      // jogos da primeira rodada empilhados, sem ligacao fixa com a vaga seguinte
      const fh = 70;
      const gap = 24;
      const alt = jogosPrimeira.length * fh + (jogosPrimeira.length - 1) * gap;
      const meio = (folha[0].cy + folha[folha.length - 1].cy) / 2;
      let fy = meio - alt / 2;
      jogosPrimeira.forEach((m) => {
        s += rect(colX[0], fy, colW, fh, { r: 14, stroke: C.laranja });
        s += t(colX[0] + colW / 2, fy + fh / 2 + 10, `${ord(m.x)} × ${ord(m.y)}`, { size: 30, w: 800, anchor: "middle" });
        fy += fh + gap;
      });
      s += t(colX[0] + colW / 2, fy + 14, "vencedores reclassificados", { size: 19, w: 600, anchor: "middle", fill: C.sub });
    }
  }

  // rodadas seguintes: cada caixa no meio das duas que a alimentam
  let anteriores = folhaEhFinal ? [] : folha.map((c) => c.cy);
  let semis: number[] = !folhaEhFinal && colunas[idxFolha]?.nome === "SEMI" ? [...anteriores] : [];
  colunas.forEach((c, i) => {
    if (c.tipo !== "meio") return;
    const atuais: number[] = [];
    const xa = colX[i - 1] + colW;
    const xb = colX[i];
    const m = (xa + xb) / 2;
    const hBox = c.nome === "SEMI" ? 90 : Math.min(90, slot * 2 - 30);
    for (let k = 0; k < anteriores.length; k += 2) {
      const cy = (anteriores[k] + anteriores[k + 1]) / 2;
      atuais.push(cy);
      s += rect(xb, cy - hBox / 2, colW, hBox, { r: 14 });
      const rot = c.nome === "SEMI" ? `SEMI ${k / 2 + 1}` : `${c.nome === "QUARTAS" ? "QUARTAS" : c.nome} ${k / 2 + 1}`;
      s += t(xb + colW / 2, cy - (hBox < 70 ? 0 : 7), rot, { size: hBox < 70 ? 20 : 24, w: 800, anchor: "middle" });
      if (hBox >= 70) {
        const sub = c.nome === "SEMI" && tamanho >= 8 && !cruzamento ? `lado ${fem ? "da" : "do"} ${ord(k / 2 + 1)}` : "vencedores";
        s += t(xb + colW / 2, cy + 25, sub, { size: 20, w: 500, anchor: "middle", fill: C.sub });
      }
      s += linha([[xa, anteriores[k]], [m, anteriores[k]], [m, anteriores[k + 1]], [xa, anteriores[k + 1]]]);
      s += linha([[m, cy], [xb, cy]]);
    }
    if (c.nome === "SEMI") semis = atuais;
    anteriores = atuais;
  });

  // final
  const iFinal = colunas.findIndex((c) => c.tipo === "final");
  const xf = colX[iFinal];
  let fyCentro: number;
  if (folhaEhFinal) {
    fyCentro = areaTopo + 80;
  } else {
    fyCentro = (anteriores[0] + anteriores[1]) / 2;
    const xa = colX[iFinal - 1] + colW;
    const m = (xa + xf) / 2;
    s += linha([[xa, anteriores[0]], [m, anteriores[0]], [m, anteriores[1]], [xa, anteriores[1]]]);
    s += linha([[m, fyCentro], [xf, fyCentro]]);
  }
  s += rect(xf, fyCentro - 55, colW, 110, { r: 16, fill: C.laranja, stroke: C.laranja });
  s += t(xf + colW / 2, fyCentro - 5, "FINAL", { size: 34, w: 900, anchor: "middle" });
  s += t(xf + colW / 2, fyCentro + 33, folhaEhFinal ? "1º × 2º" : fem ? "Campeã e vice" : "Campeão e vice", { size: 22, w: 600, anchor: "middle" });
  if (p.terceiroLugar && semis.length === 2) {
    s += rect(xf, fyCentro + 95, colW, 90, { r: 14, stroke: C.prata });
    s += t(xf + colW / 2, fyCentro + 133, "3º LUGAR", { size: 24, w: 800, anchor: "middle", fill: C.prata });
    s += t(xf + colW / 2, fyCentro + 165, `${fem ? "perdedoras" : "perdedores"} da semi`, { size: 19, w: 500, anchor: "middle", fill: C.sub });
    yMaxChave = Math.max(yMaxChave, fyCentro + 185);
  }
  yMaxChave = Math.max(yMaxChave, fyCentro + 55);

  if (cruzamento) {
    if (p.porGrupo === 2) notas.push(`${part === "dupla" ? "Duplas" : "Atletas"} do mesmo grupo só se reencontram na final`);
  } else if (reseedSolto) {
    notas.push(`${fem ? "As vencedoras" : "Os vencedores"} das ${nomeRodadaExtenso(tamanho)} voltam à ordem da classificação geral`);
    if (jogosPrimeira.length === 2) notas.push(`O 1º pega ${fem ? "a de pior colocação" : "o de pior colocação"}; o 2º, ${fem ? "a outra" : "o outro"}`);
  } else if (T >= 4) {
    notas.push("1º e 2º só podem se cruzar na final");
  }
  if (grupos > 1 && !cruzamento) notas.push("Confrontos do grupo não se repetem, sempre que possível");
  return finalizar(s, notas, logoDataUrl, yMaxChave + 80);
}

function finalizar(s: string, notas: string[], logoDataUrl?: string | null, yNotas?: number) {
  const yr = Math.min(H - 170 - Math.max(notas.length - 1, 0) * 36, yNotas ?? H - 200);
  notas.forEach((nota, i) => (s += t(W / 2, yr + i * 36, nota, { size: 25, w: 600, anchor: "middle", fill: i === 0 ? C.texto : C.sub })));
  if (logoDataUrl) {
    s += rect((W - 230) / 2, H - 142, 230, 124, { r: 18, fill: "#f4f1ea", stroke: "#f4f1ea" });
    s += `<image x="${(W - 210) / 2}" y="${H - 136}" width="210" height="118" href="${logoDataUrl}" xlink:href="${logoDataUrl}"/>`;
  } else {
    s += t(W / 2, H - 50, "Play na Quadra", { size: 30, w: 800, anchor: "middle", fill: C.laranja, ls: 2 });
  }
  return s.replace("<svg ", '<svg xmlns:xlink="http://www.w3.org/1999/xlink" ') + "</svg>";
}

async function urlParaDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(typeof r.result === "string" ? r.result : null);
      r.onerror = () => resolve(null);
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function slugArquivo(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Gera o PNG 1080x1920 e baixa no navegador. */
export async function gerarInfograficoTorneio(p: InfograficoParams) {
  const logo = await urlParaDataUrl(p.logoUrl ?? "/playnaquadra-logo-horizontal.png");
  const svg = montarSvgInfografico(p, logo);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Não foi possível desenhar o infográfico"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Não foi possível inicializar o canvas");
    ctx.drawImage(img, 0, 0, W, H);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png", 1));
    if (!blob) throw new Error("Não foi possível gerar a imagem");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `infografico-${slugArquivo(p.torneioNome)}-${slugArquivo(p.categoriaNome)}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } finally {
    URL.revokeObjectURL(url);
  }
}
