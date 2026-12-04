// Alterações da tela de produtos vão ao servidor uma de cada vez, na ordem em que foram feitas.
// Gerar o orçamento também espera a fila esvaziar: antes, um "+" ainda não salvo podia ficar fora
// do PDF (quantidade errada ou item "sumido").

export interface Fila {
  /** Coloca a ação na fila e devolve o resultado dela. */
  enfileirar<T>(acao: () => Promise<T>): Promise<T>;
  /** Resolve quando tudo o que está na fila (e o que entrar enquanto espera) terminou. */
  vazia(): Promise<void>;
  pendentes(): number;
}

export function criarFila(): Fila {
  let ultima: Promise<unknown> = Promise.resolve();
  let n = 0;
  return {
    enfileirar<T>(acao: () => Promise<T>): Promise<T> {
      n++;
      const execucao = ultima.then(acao).finally(() => {
        n--;
      });
      ultima = execucao.catch(() => undefined);
      return execucao;
    },
    async vazia() {
      let vista: Promise<unknown>;
      do {
        vista = ultima;
        await vista;
      } while (vista !== ultima);
    },
    pendentes: () => n,
  };
}
