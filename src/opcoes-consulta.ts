/** Tamanho inicial dos blocos de consultas e da aba Dados. */
export const LINHAS_POR_VEZ_PADRAO = 50;

export const LINHAS_POR_VEZ_MINIMO = 1;


export interface OpcoesDeConsulta {
  /** Quantidade de linhas trazidas em cada bloco. */
  linhasPorVez: number;
  carregarTudo: boolean;
}

const CHAVE_ARMAZENAMENTO = "cururu.consulta.v1";

/** O número, quando é um inteiro dentro dos limites; `null` quando não é. */
export function linhasPorVezValido(valor: unknown): number | null {
  if (typeof valor !== "number" || !Number.isSafeInteger(valor)) return null;
  return valor >= LINHAS_POR_VEZ_MINIMO ? valor : null;
}

function normalizar(valor: unknown): OpcoesDeConsulta {
  const recebido = valor && typeof valor === "object" ? (valor as Record<string, unknown>) : {};
  return {
    carregarTudo: recebido.carregarTudo === true,
    linhasPorVez: linhasPorVezValido(recebido.linhasPorVez) ?? LINHAS_POR_VEZ_PADRAO,
  };
}

function carregar(): OpcoesDeConsulta {
  try {
    const salvo = localStorage.getItem(CHAVE_ARMAZENAMENTO);
    return normalizar(salvo ? JSON.parse(salvo) : null);
  } catch {
    return normalizar(null);
  }
}

let atuais = carregar();

export function opcoesDeConsulta(): OpcoesDeConsulta {
  return { ...atuais };
}

export function definirOpcoesDeConsulta(novas: OpcoesDeConsulta): void {
  const normalizadas = normalizar(novas);
  if (normalizadas.linhasPorVez === atuais.linhasPorVez && normalizadas.carregarTudo === atuais.carregarTudo) return;
  atuais = normalizadas;
  localStorage.setItem(CHAVE_ARMAZENAMENTO, JSON.stringify(atuais));
}
