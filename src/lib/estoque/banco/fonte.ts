// O que o leitor precisa do banco da loja. Só leitura: não há método de escrita de propósito.

export type LinhaBanco = Record<string, unknown>;

export interface FonteEstoque {
  /** Tabelas e views do usuário (sem as internas do Firebird). */
  tabelas(): Promise<string[]>;
  colunas(tabela: string): Promise<string[]>;
  contar(tabela: string): Promise<number>;
  /** Primeiras linhas. Use só na tabela de produtos (as outras podem ter dados de clientes). */
  amostra(tabela: string, linhas: number): Promise<LinhaBanco[]>;
  consultar(sql: string): Promise<LinhaBanco[]>;
  fechar(): Promise<void>;
}
