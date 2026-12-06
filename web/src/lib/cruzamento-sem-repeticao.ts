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
