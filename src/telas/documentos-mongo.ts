import type { ValorJson } from "../api";
import { t } from "../idioma";

const TIPOS_BSON: Record<string, string> = {
  $oid: "ObjectId", $date: "Date", $numberInt: "Int32", $numberLong: "Int64",
  $numberDouble: "Double", $numberDecimal: "Decimal128", $binary: "Binary",
  $regularExpression: "RegExp", $timestamp: "Timestamp", $minKey: "MinKey",
  $maxKey: "MaxKey", $symbol: "Symbol", $undefined: "Undefined", $dbPointer: "DBPointer",
};

function escalar(valor: ValorJson): { texto: string; tipo: string; classe: string } | null {
  if (valor === null) return { texto: "null", tipo: "Null", classe: "nulo" };
  if (typeof valor === "string") return { texto: JSON.stringify(valor), tipo: "String", classe: "texto" };
  if (typeof valor === "number") return { texto: String(valor), tipo: "Number", classe: "numero" };
  if (typeof valor === "boolean") return { texto: String(valor), tipo: "Boolean", classe: "booleano" };
  const chaves = Object.keys(valor);
  if (!Array.isArray(valor) && chaves.length === 1 && TIPOS_BSON[chaves[0]]) {
    const chave = chaves[0];
    const dado = valor[chave];
    if (chave === "$date" && dado && typeof dado === "object" && !Array.isArray(dado)
      && typeof dado.$numberLong === "string") {
      const milissegundos = Number(dado.$numberLong);
      const data = new Date(milissegundos);
      if (Number.isSafeInteger(milissegundos) && Number.isFinite(data.getTime())) {
        return { texto: data.toISOString(), tipo: "Date", classe: "bson" };
      }
    }
    // Inteiros grandes continuam como texto para preservar sua precisão.
    return { texto: typeof dado === "string" ? dado : JSON.stringify(dado),
      tipo: TIPOS_BSON[chave], classe: chave.startsWith("$number") ? "numero" : "bson" };
  }
  return null;
}

function rotulo(texto: string, classe: string): HTMLSpanElement {
  const elemento = document.createElement("span");
  elemento.className = classe;
  elemento.textContent = texto;
  return elemento;
}

function campo(nome: string, valor: ValorJson): HTMLElement {
  const simples = escalar(valor);
  const chave = rotulo(nome, "mongo-documento__chave");
  if (simples) {
    const linha = document.createElement("div");
    linha.className = "mongo-documento__linha";
    const dado = document.createElement("code");
    dado.className = "mongo-documento__valor mongo-documento__valor--" + simples.classe;
    dado.textContent = simples.texto;
    dado.title = JSON.stringify(valor);
    linha.append(chave, dado, rotulo(simples.tipo, "mongo-documento__tipo"));
    return linha;
  }
  const detalhes = document.createElement("details");
  detalhes.className = "mongo-documento__ramo";
  const resumo = document.createElement("summary");
  resumo.append(chave, rotulo(t(Array.isArray(valor) ? "mongo itens documento" : "mongo campos documento", {
    quantidade: Object.keys(valor!).length,
  }), "mongo-documento__contagem"), rotulo(Array.isArray(valor) ? "Array" : "Object", "mongo-documento__tipo"));
  detalhes.append(resumo);
  detalhes.addEventListener("toggle", () => {
    if (!detalhes.open || detalhes.childElementCount > 1) return;
    const filhos = document.createElement("div");
    filhos.className = "mongo-documento__filhos";
    for (const [nome, dado] of Object.entries(valor!)) filhos.append(campo(nome, dado));
    detalhes.append(filhos);
  });
  return detalhes;
}

export function apresentarDocumento(documento: ValorJson, indice: number): HTMLElement {
  const cartao = document.createElement("details");
  cartao.className = "mongo-documento";
  const cabecalho = document.createElement("summary");
  cabecalho.className = "mongo-documento__cabecalho";
  cabecalho.append(rotulo(t("documento mongodb n", { n: indice + 1 }), "mongo-documento__titulo"));
  if (documento && typeof documento === "object" && !Array.isArray(documento) && "_id" in documento) {
    const identificador = escalar(documento._id);
    if (identificador) cabecalho.append(rotulo(identificador.texto, "mongo-documento__identificador"));
  }
  cartao.append(cabecalho);
  cartao.addEventListener("toggle", () => {
    if (!cartao.open || cartao.childElementCount > 1) return;
    const corpo = document.createElement("div");
    corpo.className = "mongo-documento__corpo";
    if (documento && typeof documento === "object" && !escalar(documento)) {
      for (const [nome, dado] of Object.entries(documento)) corpo.append(campo(nome, dado));
    } else corpo.append(campo(t("valor"), documento));
    cartao.append(corpo);
  });
  cartao.open = indice === 0;
  return cartao;
}
