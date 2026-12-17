import "./painel-mongo.css";

import { autocompletion, startCompletion, type CompletionContext } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { javascriptLanguage } from "@codemirror/lang-javascript";
import { HighlightStyle, LanguageSupport, syntaxHighlighting, syntaxTree } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { EditorView, keymap } from "@codemirror/view";
import * as api from "../api";
import { t } from "../idioma";
import type { ContextoDeConexao } from "./arvore-objetos";
import { prepararOrdenacaoMongo } from "../filtro-mongo";
import { FiltroVisual } from "./filtro-visual-mongo";
import { ResultadosMongo } from "./resultados-mongo";
import { FiltrosSalvosMongo } from "./filtros-salvos-mongo";

const FILTRO_INICIAL = "{}";
const DESTAQUE_FILTRO = HighlightStyle.define([
  { tag: [tags.propertyName, tags.definition(tags.propertyName)], color: "var(--mongo-campo)" },
  { tag: [tags.variableName, tags.typeName, tags.function(tags.variableName)], color: "var(--mongo-construtor)" },
  { tag: [tags.string, tags.regexp], color: "var(--mongo-texto)" },
  { tag: tags.number, color: "var(--mongo-numero)" },
  { tag: [tags.keyword, tags.bool, tags.null, tags.atom], color: "var(--mongo-palavra)" },
  { tag: tags.comment, color: "var(--mongo-comentario)" },
]);

export class PainelMongo {
  readonly elemento = document.createElement("section");
  private readonly banco = document.createElement("select");
  private readonly colecao = document.createElement("select");
  private readonly limite = document.createElement("select");
  private readonly timeout = document.createElement("input");
  private readonly consultar = document.createElement("button");
  private readonly estado = document.createElement("div");
  private readonly resultados = new ResultadosMongo();
  private readonly editor: EditorView;
  private readonly visual: FiltroVisual;
  private readonly filtrosSalvos: FiltrosSalvosMongo;
  private alterandoPeloVisual = false;
  private visualInvalido = false;
  private ordemInvalida = false;
  private campos: string[] = [];
  private readonly ordenacao = document.createElement("textarea");
  private larguraOrdenacao = 0;
  private readonly observarOrdenacao = new ResizeObserver(entradas => {
    const largura = entradas[0]?.contentRect.width ?? 0;
    if (largura > 0 && largura !== this.larguraOrdenacao) {
      this.larguraOrdenacao = largura;
      this.ajustarAlturaOrdenacao();
    }
  });
  private readonly ordemVisual = document.createElement("div");
  private geracao = 0;
  private consultando = false;
  private encerrado = false;
  private readonly bancosCarregados: Promise<void>;
  private navegacaoFiltro = 0;

  constructor(private readonly contexto: ContextoDeConexao) {
    this.elemento.className = "painel-mongo";
    const barra = document.createElement("div");
    barra.className = "painel-mongo__barra";
    this.preencher(this.banco, [], t("escolher banco mongodb"));
    this.preencher(this.colecao, [], t("escolher colecao mongodb"));
    for (const limite of [25, 50, 100]) this.limite.add(new Option(String(limite), String(limite)));
    this.limite.value = "50";
    Object.assign(this.timeout, {
      type: "number", min: "0", max: "4294967295", step: "1", required: true, value: "12",
    });
    this.consultar.textContent = t("consultar mongodb");
    this.consultar.title = `${t("consultar mongodb")} (Ctrl+Enter)`;
    const modo = document.createElement("span");
    modo.textContent = t("somente leitura mongodb");
    modo.className = "painel-mongo__modo";
    barra.append(
      rotular(t("banco de dados"), this.banco),
      rotular(t("colecao mongodb"), this.colecao),
      rotular(t("limite mongodb"), this.limite),
      rotular(t("timeout mongodb"), this.timeout),
      this.consultar,
      modo,
    );

    const legenda = document.createElement("p");
    legenda.className = "painel-mongo__legenda";
    legenda.textContent = t("ajuda filtro mongodb");
    const montagem = document.createElement("div");
    montagem.className = "painel-mongo__editor";
    this.visual = new FiltroVisual(texto => {
      this.visualInvalido = texto === null;
      this.atualizarBotoes();
      if (texto === null) return;
      this.alterandoPeloVisual = true;
      this.editor.dispatch({ changes: { from: 0, to: this.editor.state.doc.length, insert: texto } });
      this.alterandoPeloVisual = false;
    });
    this.editor = new EditorView({
      parent: montagem,
      doc: FILTRO_INICIAL,
      selection: { anchor: 1 },
      extensions: [
        new LanguageSupport(javascriptLanguage.configure({ top: "SingleExpression" })),
        history(),
        EditorView.updateListener.of(atualizacao => {
          if (atualizacao.docChanged && !this.alterandoPeloVisual) {
            this.visual.receber(atualizacao.state.doc.toString());
          }
        }),
        syntaxHighlighting(DESTAQUE_FILTRO),
        EditorView.contentAttributes.of({ "aria-label": t("filtro mongodb") }),
        autocompletion({ override: [(contexto) => this.completar(contexto)] }),
        keymap.of([
          { key: "Ctrl-Enter", run: () => { void this.executar(); return true; } },
          ...defaultKeymap,
          ...historyKeymap,
        ]),
      ],
    });
    this.estado.className = "painel-mongo__estado";
    this.estado.setAttribute("role", "status");
    const abas = document.createElement("div");
    abas.className = "painel-mongo__abas";
    abas.setAttribute("role", "tablist");
    abas.setAttribute("aria-label", t("filtro mongodb"));
    const convencional = document.createElement("div");
    convencional.className = "painel-mongo__convencional";
    this.ordenacao.value = "{}";
    this.ordenacao.rows = 2;
    this.ordenacao.addEventListener("input", () => this.desenharOrdem());
    convencional.append(legenda, montagem, rotular(t("mongo ordenacao"), this.ordenacao));
    this.visual.elemento.append(this.ordemVisual);
    this.filtrosSalvos = new FiltrosSalvosMongo(
      () => this.visualInvalido || this.ordemInvalida ? null : {
        filtro: this.editor.state.doc.toString(), ordenacao: this.ordenacao.value,
      },
      salvo => {
        this.visualInvalido = false;
        this.editor.dispatch({ changes: { from: 0, to: this.editor.state.doc.length, insert: salvo.filtro } });
        this.visual.receber(salvo.filtro);
        this.ordenacao.value = salvo.ordenacao;
        this.desenharOrdem();
      },
      (texto, erro) => this.status(texto, erro),
      (banco, colecao) => this.selecionarDestinoDoFiltro(banco, colecao),
    );
    this.filtrosSalvos.contexto(this.contexto.perfil.id, "", "");
    this.desenharOrdem();
    const paineis = [this.visual.elemento, convencional];
    const botoes = ["mongo visual", "mongo convencional"].map(chave => {
      const botao = document.createElement("button");
      botao.textContent = t(chave as "mongo visual" | "mongo convencional");
      botao.setAttribute("role", "tab");
      abas.append(botao);
      return botao;
    });
    const selecionar = (indice: number) => {
      if (this.visualInvalido && indice === 1) return;
      paineis.forEach((painel, i) => { painel.hidden = i !== indice; });
      botoes.forEach((botao, i) => { botao.setAttribute("aria-selected", String(i === indice)); botao.tabIndex = i === indice ? 0 : -1; });
      if (indice === 1) { this.ajustarAlturaOrdenacao(); this.editor.requestMeasure(); this.editor.focus(); }
    };
    botoes.forEach((botao, i) => {
      const id = `mongo-filtro-${this.visual.identificador}-${i}`;
      botao.id = `${id}-aba`;
      botao.setAttribute("aria-controls", id);
      paineis[i].id = id;
      paineis[i].setAttribute("role", "tabpanel");
      paineis[i].setAttribute("aria-labelledby", botao.id);
      botao.addEventListener("click", () => selecionar(i));
      botao.addEventListener("keydown", evento => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(evento.key)) return;
        evento.preventDefault();
        const proximo = evento.key === "Home" ? 0 : evento.key === "End" ? 1 : 1 - i;
        selecionar(proximo); if (!this.visualInvalido) botoes[proximo].focus();
      });
    });
    selecionar(0);
    this.elemento.append(this.filtrosSalvos.elemento, barra, abas, this.visual.elemento, convencional, this.estado, this.resultados.elemento);
    this.observarOrdenacao.observe(this.ordenacao);
    this.visual.elemento.addEventListener("keydown", evento => {
      if (evento.isComposing || evento.key !== "Enter") return;
      const noValor = evento.target instanceof HTMLInputElement
        && evento.target.matches('.mongo-visual__valor input[type="text"]');
      if (evento.ctrlKey || noValor) { evento.preventDefault(); this.consultar.click(); }
    });

    this.banco.addEventListener("change", () => { this.navegacaoFiltro++; void this.carregarColecoes(); });
    this.colecao.addEventListener("change", () => { this.navegacaoFiltro++; this.selecionarColecao(); });
    this.consultar.addEventListener("click", () => void this.executar());
    this.atualizarBotoes();
    this.bancosCarregados = this.carregarBancos();
  }

  focar(): void {
    if (!this.banco.disabled && !this.banco.value) this.banco.focus();
    else if (!this.visual.elemento.hidden) this.visual.elemento.querySelector("button")?.focus();
    else this.editor.focus();
  }

  encerrar(): void {
    this.encerrado = true;
    this.observarOrdenacao.disconnect();
    this.editor.destroy();
  }

  private async carregarBancos(): Promise<void> {
    this.status(t("carregando"));
    try {
      const bancos = await api.listarBancosMongo(this.contexto.sessaoId);
      if (this.encerrado) return;
      this.preencher(this.banco, bancos, t("escolher banco mongodb"), this.contexto.banco);
      this.status(bancos.length ? "" : t("nenhum banco acessivel"));
      if (this.banco.value) await this.carregarColecoes(this.contexto.colecao, this.navegacaoFiltro === 0);
    } catch (erro) {
      this.status(api.mensagemDeErro(erro), true);
    }
  }

  private async selecionarDestinoDoFiltro(banco: string, colecao: string): Promise<boolean> {
    const navegacao = ++this.navegacaoFiltro;
    await this.bancosCarregados;
    if (this.encerrado || navegacao !== this.navegacaoFiltro) return false;
    if (!Array.from(this.banco.options).some(opcao => opcao.value === banco)) {
      this.status(t("mongo destino filtro indisponivel"), true);
      return false;
    }
    this.banco.value = banco;
    return this.carregarColecoes(colecao, false);
  }

  private async carregarColecoes(inicial?: string, executarInicial = true): Promise<boolean> {
    this.preencher(this.colecao, [], t("escolher colecao mongodb"));
    const geracao = this.selecionarColecao();
    const banco = this.banco.value;
    if (!banco) return false;
    this.status(t("carregando"));
    try {
      const colecoes = await api.listarColecoesMongo(this.contexto.sessaoId, banco);
      if (!this.vigente(geracao)) return false;
      this.preencher(this.colecao, colecoes, t("escolher colecao mongodb"), inicial);
      this.selecionarColecao();
      if (!colecoes.length) this.status(t("nenhuma colecao"));
      if (inicial && this.colecao.value !== inicial) {
        this.status(t("mongo destino filtro indisponivel"), true);
        return false;
      }
      if (inicial && executarInicial) await this.executar();
      return true;
    } catch (erro) {
      if (this.vigente(geracao)) this.status(api.mensagemDeErro(erro), true);
      return false;
    }
  }

  private selecionarColecao(): number {
    this.filtrosSalvos.contexto(this.contexto.perfil.id, this.banco.value, this.colecao.value);
    const geracao = ++this.geracao;
    this.campos = [];
    this.visual.sugerir([]);
    const bancoValores = this.banco.value;
    const colecaoValores = this.colecao.value;
    const cacheValores = new Map<string, string[]>();
    this.visual.sugerirValores(colecaoValores ? async (campo, texto) => {
      const chave = JSON.stringify([campo, texto]);
      const existente = cacheValores.get(chave);
      if (existente) return existente;
      const valores = await api.sugerirValoresMongo(this.contexto.sessaoId, bancoValores, colecaoValores, campo, texto);
      if (!this.vigente(geracao)) return [];
      if (cacheValores.size >= 100) cacheValores.delete(cacheValores.keys().next().value!);
      cacheValores.set(chave, valores);
      return valores;
    } : undefined);
    this.consultando = false;
    this.resultados.receber([]);
    this.status("");
    this.atualizarBotoes();
    if (this.colecao.value) {
      void api.camposMongo(this.contexto.sessaoId, this.banco.value, this.colecao.value)
        .then((campos) => {
          if (!this.vigente(geracao)) return;
          this.campos = campos.map(campo => campo.nome);
          this.visual.sugerir(campos);
          if (campos.length && this.editor.hasFocus && this.editor.state.doc.toString() !== FILTRO_INICIAL) {
            startCompletion(this.editor);
          }
        })
        .catch(() => {}); // A amostra pode falhar e a consulta filtrada ainda funcionar.
    }
    return geracao;
  }

  private async executar(): Promise<void> {
    if (!this.colecao.value || this.consultando || this.visualInvalido || this.ordemInvalida) return;
    if (!this.timeout.reportValidity()) return;
    const geracao = this.geracao;
    this.consultando = true;
    this.atualizarBotoes();
    this.resultados.receber([]);
    this.status(t("carregando"));
    try {
      const documentos = await api.consultarMongo(
        this.contexto.sessaoId, this.banco.value, this.colecao.value,
        this.editor.state.doc.toString(), Number(this.limite.value), this.ordenacao.value,
        this.timeout.valueAsNumber,
      );
      if (!this.vigente(geracao)) return;
      this.resultados.receber(documentos);
      this.status(documentos.length
        ? t("documentos mongodb", { quantidade: documentos.length })
        : t("nenhum documento mongodb"));
    } catch (erro) {
      if (this.vigente(geracao)) this.status(api.mensagemDeErro(erro), true);
    } finally {
      if (this.vigente(geracao)) {
        this.consultando = false;
        this.atualizarBotoes();
      }
    }
  }

  private completar(contexto: CompletionContext) {
    if (!this.campos.length) return null;
    const parcial = contexto.matchBefore(/"[^"\\\r\n,:{}\[\]]*$/);
    const inicio = parcial?.from ?? contexto.pos;
    const antes = contexto.state.sliceDoc(0, inicio).trimEnd();
    if ((!parcial && !contexto.explicit) || !/[{,]$/.test(antes)) return null;
    let no = syntaxTree(contexto.state).resolveInner(antes.length - 1, 1);
    while (no.parent && !["ObjectExpression", "ArrayExpression"].includes(no.name)) no = no.parent;
    if (no.name !== "ObjectExpression") return null;
    const depois = contexto.state.sliceDoc(contexto.pos);
    const fechamento = parcial ? /^[^"\\\r\n,:{}\[\]]*"/.exec(depois)?.[0] ?? "" : "";
    const temSeparador = /^\s*:/.test(depois.slice(fechamento.length));
    return {
      from: inicio,
      to: contexto.pos + fechamento.length,
      options: this.campos.map((campo) => ({
        label: JSON.stringify(campo),
        apply: JSON.stringify(campo) + (temSeparador ? "" : ": "),
        type: "property",
      })),
    };
  }

  private ajustarAlturaOrdenacao(): void {
    if (!this.ordenacao.getClientRects().length) return;
    this.ordenacao.style.height = "auto";
    const estilo = getComputedStyle(this.ordenacao);
    const bordas = parseFloat(estilo.borderTopWidth) + parseFloat(estilo.borderBottomWidth);
    this.ordenacao.style.height = `${this.ordenacao.scrollHeight + bordas}px`;
  }

  private desenharOrdem(): void {
    this.ajustarAlturaOrdenacao();
    this.ordemInvalida = false;
    this.atualizarBotoes();
    this.ordemVisual.replaceChildren();
    const titulo = document.createElement("p");
    titulo.textContent = t("mongo ordenacao");
    this.ordemVisual.append(titulo);
    let ordem: Record<string, number>;
    try { ordem = JSON.parse(prepararOrdenacaoMongo(this.ordenacao.value)); }
    catch {
      this.ordemInvalida = true;
      this.atualizarBotoes();
      const aviso = document.createElement("p");
      aviso.textContent = t("mongo ordenacao invalida");
      aviso.className = "mongo-visual__aviso--erro";
      this.ordemVisual.append(aviso);
      return;
    }
    const itens = Object.entries(ordem);
    const avisoOrdem = document.createElement("p");
    avisoOrdem.className = "mongo-visual__aviso--erro";
    this.ordemVisual.append(avisoOrdem);
    const publicar = () => {
      this.ordemInvalida = itens.some(([campo], i) => !campo.trim() || itens.findIndex(([outro]) => campo === outro) !== i);
      this.atualizarBotoes();
      avisoOrdem.textContent = this.ordemInvalida ? t("mongo ordem completar") : "";
      if (this.ordemInvalida) return;
      this.ordenacao.value = JSON.stringify(Object.fromEntries(itens), null, 2);
    };
    itens.forEach((item, indice) => {
      const linha = document.createElement("div");
      linha.className = "mongo-ordem__linha";
      const campo = this.visual.campo(item[0], valor => { item[0] = valor; publicar(); });
      const direcao = document.createElement("select");
      direcao.append(new Option(t("mongo crescente"), "1"), new Option(t("mongo decrescente"), "-1"));
      direcao.value = String(item[1]);
      direcao.addEventListener("change", () => { item[1] = Number(direcao.value); publicar(); });
      const remover = document.createElement("button");
      remover.textContent = "×";
      remover.setAttribute("aria-label", t("mongo remover"));
      remover.addEventListener("click", () => { itens.splice(indice, 1); publicar(); this.desenharOrdem(); });
      linha.append(rotular(t("mongo campo"), campo), rotular(t("mongo direcao"), direcao), remover);
      this.ordemVisual.append(linha);
    });
    const adicionar = document.createElement("button");
    adicionar.textContent = t("mongo adicionar ordem");
    adicionar.addEventListener("click", () => {
      const campo = [...this.campos, "_id"].find(campo => !(campo in ordem)) ?? "";
      if (!campo) return;
      itens.push([campo, 1]); publicar(); this.desenharOrdem();
    });
    this.ordemVisual.append(adicionar);
  }

  private vigente(geracao: number): boolean {
    return !this.encerrado && this.geracao === geracao;
  }

  private preencher(select: HTMLSelectElement, nomes: string[], dica: string, selecionado?: string): void {
    select.replaceChildren(new Option(dica, ""), ...nomes.map((nome) => new Option(nome, nome)));
    select.disabled = nomes.length === 0;
    if (selecionado && nomes.includes(selecionado)) select.value = selecionado;
  }

  private atualizarBotoes(): void {
    this.consultar.disabled = !this.colecao.value || this.consultando || this.visualInvalido || this.ordemInvalida;
  }

  private status(texto: string, erro = false): void {
    this.estado.textContent = texto;
    this.estado.classList.toggle("painel-mongo__estado--erro", erro);
  }
}

function rotular(texto: string, controle: HTMLElement): HTMLLabelElement {
  const rotulo = document.createElement("label");
  rotulo.append(texto, controle);
  return rotulo;
}
