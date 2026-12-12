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
