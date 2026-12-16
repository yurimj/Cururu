import { parse, ParseMode } from "@mongodb-js/shell-bson-parser";
import { EJSON } from "bson";

/** Converte a notação do Compass em Extended JSON para o driver Rust. */
export function prepararFiltroMongo(texto: string): string {
  if (!texto.trim()) return "{}";
  // Mantém o caminho original do Extended JSON, sem arredondar inteiros de 64 bits.
  try {
    const valor = JSON.parse(texto);
    if (valor && typeof valor === "object" && !Array.isArray(valor)) return texto;
  } catch {
    // A notação do shell admite chaves sem aspas, construtores e regex.
  }
  const filtro = parse(texto, { mode: ParseMode.Loose });
  if (!filtro || Object.getPrototypeOf(filtro) !== Object.prototype) {
    throw new Error();
  }
  return EJSON.stringify(filtro, { relaxed: false });
}

/** A ordem das propriedades define a prioridade dos campos no sort. */
export function prepararOrdenacaoMongo(texto: string): string {
  const documento = JSON.parse(prepararFiltroMongo(texto));
  for (const [campo, valor] of Object.entries(documento)) {
    const direcao = typeof valor === "object" && valor !== null ? Number((valor as Record<string, unknown>).$numberInt) : valor;
    if (!campo.trim() || ![1, -1].includes(direcao as number)) throw new Error("Use 1 ou -1 na ordenação.");
    documento[campo] = Number(direcao);
  }
  return JSON.stringify(documento);
}
