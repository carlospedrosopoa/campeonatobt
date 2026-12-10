// Monta cruzamentos do mata-mata evitando, quando possivel, repetir jogos da fase de grupos.

export type Confronto<T> = { a: T; b: T };

/** Primeira opcao (em ordem de preferencia) sem confronto repetido; sem saida, mantem a primeira. */
export function escolherSemRepeticao<T>(opcoes: Confronto<T>[][], jaSeEnfrentaram: (a: T, b: T) => boolean): Confronto<T>[] {
  return opcoes.find((opcao) => opcao.every((c) => !jaSeEnfrentaram(c.a, c.b))) ?? opcoes[0];
}

/**
 * 3 grupos x 2 classificados: 3o melhor 1o x pior 2o e melhor 2o x 2o melhor 2o.
 * Se o 3o melhor 1o cairia contra o 2o do proprio grupo, troca com outro 2o.
 */
export function quartasGrupos6Bye<T>(terceiroPrimeiro: T, segundos: [T, T, T], jaSeEnfrentaram: (a: T, b: T) => boolean) {
  const [s1, s2, s3] = segundos;
  return escolherSemRepeticao(
    [
      [{ a: terceiroPrimeiro, b: s3 }, { a: s1, b: s2 }],
      [{ a: terceiroPrimeiro, b: s2 }, { a: s1, b: s3 }],
      [{ a: terceiroPrimeiro, b: s1 }, { a: s2, b: s3 }],
    ],
    jaSeEnfrentaram,
  );
}

/** Quartas de 6 classificados por ordem geral (3o x 6o e 4o x 5o), com as mesmas trocas. */
export function quartasSeis<T>(s3: T, s4: T, s5: T, s6: T, jaSeEnfrentaram: (a: T, b: T) => boolean) {
  return escolherSemRepeticao(
    [
      [{ a: s3, b: s6 }, { a: s4, b: s5 }],
      [{ a: s3, b: s5 }, { a: s4, b: s6 }],
      [{ a: s3, b: s4 }, { a: s5, b: s6 }],
    ],
    jaSeEnfrentaram,
  );
}

/** Ordem das sementes numa chave de tamanho potencia de 2 (8 -> 1,8,4,5,2,7,3,6): 1 e 2 so se cruzam na final. */
export function ordemSementesChave(tamanho: number): number[] {
  let ordem = [1];
  while (ordem.length < tamanho) {
    const n = ordem.length * 2;
    ordem = ordem.flatMap((s) => [s, n + 1 - s]);
  }
  return ordem;
}

/**
 * Primeira rodada do mata-mata por semente (seeds[0] = melhor), com byes para as melhores quando
 * a quantidade nao e potencia de 2. Os jogos saem na ordem da chave: jogos vizinhos formam o
 * proximo confronto. Se um jogo repete confronto do grupo, troca o adversario (a semente mais fraca)
 * com o de outro jogo, preferindo sementes proximas.
 */
export function primeiraRodadaChave<T>(seeds: T[], jaSeEnfrentaram: (a: T, b: T) => boolean): { jogos: Confronto<T>[]; byes: T[] } {
  let tamanho = 1;
  while (tamanho < seeds.length) tamanho *= 2;
  const ordem = ordemSementesChave(tamanho);
  const jogos: { a: number; b: number }[] = [];
  const byes: T[] = [];
  for (let i = 0; i < ordem.length; i += 2) {
    const [x, y] = [ordem[i], ordem[i + 1]];
    if (x <= seeds.length && y <= seeds.length) jogos.push({ a: Math.min(x, y), b: Math.max(x, y) });
    else byes.push(seeds[Math.min(x, y) - 1]);
  }
  const repete = (j: { a: number; b: number }) => jaSeEnfrentaram(seeds[j.a - 1], seeds[j.b - 1]);
  for (const jogo of jogos) {
    if (!repete(jogo)) continue;
    const candidatos = jogos
      .filter((o) => o !== jogo)
      .sort((p, q) => Math.abs(p.b - jogo.b) - Math.abs(q.b - jogo.b));
    for (const outro of candidatos) {
      const trocaJogo = { a: jogo.a, b: outro.b };
      const trocaOutro = { a: outro.a, b: jogo.b };
      if (!repete(trocaJogo) && !repete(trocaOutro)) {
        [jogo.b, outro.b] = [outro.b, jogo.b];
        break;
      }
    }
  }
  return { jogos: jogos.map((j) => ({ a: seeds[j.a - 1], b: seeds[j.b - 1] })), byes };
}
