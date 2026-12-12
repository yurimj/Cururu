import { prepararFiltroMongo } from "./filtro-mongo";

export type TipoValor = "texto" | "numero" | "data" | "booleano" | "nulo" | "objectid" | "lista" | "expressao";
export interface CondicaoMongo { campo: string; operador: string; tipo: TipoValor; valor: string; expressao?: string }
export interface FiltroVisualMongo { juncao: "$and" | "$or"; condicoes: CondicaoMongo[] }
export const OPERADORES_MONGO = ["$eq", "$ne", "$gt", "$gte", "$lt", "$lte", "$in", "$nin", "$exists", "$regex", "$all", "$size"];

function objeto(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === "object" && !Array.isArray(valor);
}

function valorVisual(valor: unknown): Pick<CondicaoMongo, "tipo" | "valor"> {
  if (typeof valor === "string") return { tipo: "texto", valor };
  if (typeof valor === "number") return { tipo: "numero", valor: String(valor) };
  if (typeof valor === "boolean") return { tipo: "booleano", valor: String(valor) };
  if (valor === null) return { tipo: "nulo", valor: "" };
  if (Array.isArray(valor) && valor.every(item => typeof item === "string" && item.length > 0 && !item.includes("\n"))) {
    return { tipo: "lista", valor: valor.join("\n") };
  }
  if (objeto(valor) && Object.keys(valor).length === 1) {
    if (typeof valor.$numberInt === "string") return { tipo: "numero", valor: valor.$numberInt };
    if (typeof valor.$oid === "string") return { tipo: "objectid", valor: valor.$oid };
    if (typeof valor.$date === "string") return { tipo: "data", valor: valor.$date };
    if (objeto(valor.$date) && typeof valor.$date.$numberLong === "string") {
      const data = new Date(Number(valor.$date.$numberLong));
      if (Number.isFinite(data.getTime())) return { tipo: "data", valor: data.toISOString() };
    }
  }
  return { tipo: "expressao", valor: JSON.stringify(valor) };
}

/** Subexpressões complexas permanecem inteiras, sem simplificar a semântica. */
export function lerFiltroVisual(texto: string): FiltroVisualMongo {
  const documento = JSON.parse(prepararFiltroMongo(texto)) as Record<string, unknown>;
  const chaves = Object.keys(documento);
  const juncao = chaves.length === 1 && chaves[0] === "$or" ? "$or" : "$and";
  const partes = chaves.length === 1 && ["$and", "$or"].includes(chaves[0]) && Array.isArray(documento[chaves[0]])
    ? documento[chaves[0]] as unknown[] : chaves.map(campo => ({ [campo]: documento[campo] }));
  const condicoes: CondicaoMongo[] = [];
  for (const parte of partes) {
    if (objeto(parte) && Object.keys(parte).length === 1) {
      const [campo, valor] = Object.entries(parte)[0];
      if (!campo.startsWith("$")) {
        if (objeto(valor) && Object.keys(valor).length && Object.keys(valor).every(op => OPERADORES_MONGO.includes(op))) {
          // Separar operadores dentro de um $or mudaria a condição composta.
          if (juncao === "$and" || Object.keys(valor).length === 1) {
            for (const [operador, item] of Object.entries(valor)) condicoes.push({ campo, operador, ...valorVisual(item) });
            continue;
          }
        } else if (!objeto(valor) || !Object.keys(valor).some(chave => chave.startsWith("$"))) {
          condicoes.push({ campo, operador: "$eq", ...valorVisual(valor) });
          continue;
        } else if (Object.keys(valor).length === 1 && ["$date", "$oid", "$numberLong", "$numberDecimal", "$numberInt", "$numberDouble"].includes(Object.keys(valor)[0])) {
          condicoes.push({ campo, operador: "$eq", ...valorVisual(valor) });
          continue;
        }
      }
    }
    condicoes.push({ campo: "", operador: "$eq", tipo: "expressao", valor: "", expressao: JSON.stringify(parte, null, 2) });
  }
  return { juncao, condicoes };
}

export function escreverFiltroVisual(filtro: FiltroVisualMongo): string {
  const partes = filtro.condicoes.map(condicao => {
    if (condicao.expressao !== undefined) {
      if (!condicao.expressao.trim()) throw new Error();
      return JSON.parse(prepararFiltroMongo(condicao.expressao));
    }
    if (!condicao.campo.trim() || !OPERADORES_MONGO.includes(condicao.operador)) throw new Error();
    let valor: unknown;
    switch (condicao.tipo) {
      case "texto": valor = condicao.valor; break;
      case "numero":
        if (!condicao.valor.trim() || !Number.isFinite(Number(condicao.valor))) throw new Error();
        if (Number.isInteger(Number(condicao.valor)) && !Number.isSafeInteger(Number(condicao.valor))) throw new Error();
        valor = Number(condicao.valor); break;
      case "data":
        if (!/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(condicao.valor) || !Number.isFinite(Date.parse(condicao.valor))) throw new Error();
        valor = { $date: new Date(condicao.valor).toISOString() }; break;
      case "booleano":
        if (!["true", "false"].includes(condicao.valor)) throw new Error();
        valor = condicao.valor === "true"; break;
      case "nulo": valor = null; break;
      case "lista": valor = condicao.valor ? condicao.valor.split("\n") : []; break;
      case "objectid":
        if (!/^[a-f\d]{24}$/i.test(condicao.valor)) throw new Error();
        valor = { $oid: condicao.valor }; break;
      case "expressao": valor = JSON.parse(prepararFiltroMongo(`{ "valor": ${condicao.valor} }`)).valor; break;
    }
    if (["$in", "$nin", "$all"].includes(condicao.operador) && !Array.isArray(valor)) throw new Error();
    if (condicao.operador === "$exists" && typeof valor !== "boolean") throw new Error();
    if (condicao.operador === "$size" && (typeof valor !== "number" || !Number.isInteger(valor) || valor < 0)) throw new Error();
    return { [condicao.campo]: { [condicao.operador]: valor } };
  });
  if (!partes.length) return "{}";
  return JSON.stringify(partes.length === 1 ? partes[0] : { [filtro.juncao]: partes }, null, 2);
}
