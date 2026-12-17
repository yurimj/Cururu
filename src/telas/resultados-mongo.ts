import type { ValorJson } from "../api";
import { t } from "../idioma";
import { apresentarDocumento } from "./documentos-mongo";

export function textoDosDocumentos(documentos: ValorJson[]): string {
  return JSON.stringify(documentos, null, 2);
}

/** A união dos campos mantém documentos com estruturas diferentes na mesma tabela. */
export function tabelaDosDocumentos(documentos: ValorJson[]): { texto: string; html: string } {
  const registros = documentos.map(documento => documento && typeof documento === "object" && !Array.isArray(documento)
    ? documento : { [t("valor")]: documento });
  const campos = [...new Set(registros.flatMap(documento => Object.keys(documento)))];
  const celula = (valor: ValorJson | undefined): string => {
    if (valor === undefined) return "";
    if (typeof valor === "string") return valor;
    if (valor && typeof valor === "object" && !Array.isArray(valor)) {
      const chaves = Object.keys(valor);
      if (chaves.length === 1 && ["$oid", "$numberInt", "$numberLong", "$numberDouble", "$numberDecimal"].includes(chaves[0])
        && typeof valor[chaves[0]] === "string") return valor[chaves[0]] as string;
      if (chaves.length === 1 && chaves[0] === "$date") {
        const data = valor.$date;
        if (typeof data === "string") return data;
        if (data && typeof data === "object" && !Array.isArray(data) && typeof data.$numberLong === "string") {
          const instante = new Date(Number(data.$numberLong));
          if (Number.isFinite(instante.getTime())) return instante.toISOString();
        }
      }
    }
    return JSON.stringify(valor);
  };
  const linhas = [campos, ...registros.map(documento => campos.map(campo =>
    celula(Object.hasOwn(documento, campo) ? documento[campo] : undefined)))];
  const tabular = (valor: string) => /[\t\r\n"]/.test(valor) ? `"${valor.replaceAll('"', '""')}"` : valor;
  const escapar = (valor: string) => valor.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  return {
    texto: linhas.map(linha => linha.map(tabular).join("\t")).join("\r\n"),
    // Células de texto preservam zeros, inteiros grandes e conteúdo que começa com '=' no Excel.
    html: `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"></head><body><table>${linhas.map(linha =>
      `<tr>${linha.map(valor => `<td x:str style='mso-number-format:"\\@";white-space:pre-wrap'>${escapar(valor)}</td>`).join("")}</tr>`).join("")}</table></body></html>`,
  };
}

export class ResultadosMongo {
  readonly elemento = document.createElement("div");
  private documentos: ValorJson[] = [];
  private readonly modo = document.createElement("select");
  private readonly copiarTexto = document.createElement("button");
  private readonly copiarTabela = document.createElement("button");
  private readonly conteudo = document.createElement("div");
  private readonly aviso = document.createElement("div");

  constructor() {
    this.elemento.className = "mongo-resultados";
    const barra = document.createElement("div");
    barra.className = "mongo-resultados__barra";
    const rotulo = document.createElement("label");
    rotulo.append(t("mongo exibir documentos"), this.modo);
    this.modo.append(new Option(t("mongo modo documentos"), "documentos"), new Option(t("mongo modo texto"), "texto"));
    this.modo.addEventListener("change", () => this.desenhar());
    this.copiarTexto.textContent = t("mongo copiar texto");
    this.copiarTabela.textContent = t("mongo copiar tabela");
    this.copiarTexto.addEventListener("click", () => void this.copiar(false));
    this.copiarTabela.addEventListener("click", () => void this.copiar(true));
    barra.append(rotulo, this.copiarTexto, this.copiarTabela);
    this.aviso.setAttribute("role", "status");
    this.aviso.className = "mongo-resultados__aviso";
    this.conteudo.className = "painel-mongo__resultados";
    this.elemento.append(barra, this.aviso, this.conteudo);
    this.receber([]);
  }

  receber(documentos: ValorJson[]): void {
    this.documentos = documentos;
    this.aviso.textContent = "";
    this.copiarTexto.disabled = this.copiarTabela.disabled = !documentos.length;
    this.desenhar();
  }

  private desenhar(): void {
    this.conteudo.replaceChildren();
    if (!this.documentos.length) return;
    if (this.modo.value === "texto") {
      const texto = document.createElement("pre");
      texto.className = "mongo-resultados__texto";
      texto.tabIndex = 0;
      texto.setAttribute("aria-label", t("mongo documentos texto"));
      texto.textContent = textoDosDocumentos(this.documentos);
      this.conteudo.append(texto);
    } else this.conteudo.append(...this.documentos.map(apresentarDocumento));
  }

  private async copiar(comoTabela: boolean): Promise<void> {
    try {
      if (comoTabela) {
        const tabela = tabelaDosDocumentos(this.documentos);
        if (typeof ClipboardItem !== "undefined" && typeof navigator.clipboard.write === "function") {
          try {
            await navigator.clipboard.write([new ClipboardItem({
              "text/html": new Blob([tabela.html], { type: "text/html" }),
              "text/plain": new Blob([tabela.texto], { type: "text/plain" }),
            })]);
          } catch { await navigator.clipboard.writeText(tabela.texto); }
        } else await navigator.clipboard.writeText(tabela.texto);
      } else await navigator.clipboard.writeText(textoDosDocumentos(this.documentos));
      this.aviso.textContent = t("mongo documentos copiados");
    } catch {
      this.aviso.textContent = t("mongo falha copiar documentos");
    }
  }
}
