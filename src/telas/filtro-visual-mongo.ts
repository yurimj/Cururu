import { t, type Chave } from "../idioma";
import { escreverFiltroVisual, lerFiltroVisual, OPERADORES_MONGO, type CondicaoMongo, type FiltroVisualMongo, type TipoValor } from "../filtro-visual-mongo";

let sequencia = 0;
const TIPOS: [TipoValor, Chave][] = [
  ["texto", "mongo tipo texto"], ["numero", "mongo tipo numero"], ["data", "data"],
  ["booleano", "mongo tipo booleano"], ["nulo", "mongo tipo nulo"], ["objectid", "mongo tipo objectid"],
  ["lista", "mongo tipo lista"], ["expressao", "mongo tipo expressao"],
];

export class FiltroVisual {
  readonly elemento = document.createElement("div");
  private filtro: FiltroVisualMongo = { juncao: "$and", condicoes: [] };
  private readonly campos = document.createElement("datalist");
  private readonly aviso = document.createElement("p");
  private readonly linhas = document.createElement("div");
  private readonly controles = document.createElement("div");
  private readonly juncao = document.createElement("select");

  constructor(private readonly aoAlterar: (texto: string | null) => void) {
    this.elemento.className = "mongo-visual";
    this.campos.id = `mongo-campos-${++sequencia}`;
    this.aviso.className = "mongo-visual__aviso";
    this.aviso.setAttribute("role", "status");
    this.juncao.append(new Option(t("mongo todas"), "$and"), new Option(t("mongo qualquer"), "$or"));
    this.juncao.setAttribute("aria-label", t("mongo combinar"));
    this.juncao.addEventListener("change", () => { this.filtro.juncao = this.juncao.value as "$and" | "$or"; this.publicar(); });
    const adicionar = document.createElement("button");
    adicionar.textContent = t("mongo adicionar");
    adicionar.addEventListener("click", () => {
      this.filtro.condicoes.push({ campo: "", operador: "$eq", tipo: "texto", valor: "" });
      this.desenhar();
      this.publicar();
      this.linhas.lastElementChild?.querySelector("input")?.focus();
    });
    this.controles.className = "mongo-visual__acoes";
    this.controles.append(this.juncao, adicionar);
    this.elemento.append(this.controles, this.aviso, this.linhas, this.campos);
    this.receber("{}");
  }

  sugerir(campos: string[]): void { this.campos.replaceChildren(...campos.map(campo => new Option(campo, campo))); }

  receber(texto: string): void {
    try {
      this.filtro = lerFiltroVisual(texto);
      this.controles.hidden = false;
      this.juncao.value = this.filtro.juncao;
      this.desenhar();
    } catch {
      this.controles.hidden = true;
      this.linhas.replaceChildren();
      this.aviso.textContent = t("mongo corrigir convencional");
      this.aviso.classList.add("mongo-visual__aviso--erro");
    }
  }

  private publicar(): void {
    try {
      const texto = escreverFiltroVisual(this.filtro);
      this.aviso.classList.remove("mongo-visual__aviso--erro");
      this.aviso.textContent = this.filtro.condicoes.length ? "" : t("mongo sem condicoes");
      this.aoAlterar(texto);
    } catch {
      this.aviso.textContent = t("mongo completar condicao");
      this.aviso.classList.add("mongo-visual__aviso--erro");
      this.aoAlterar(null);
    }
  }

  private desenhar(): void {
    this.aviso.classList.remove("mongo-visual__aviso--erro");
    this.aviso.textContent = this.filtro.condicoes.length ? "" : t("mongo sem condicoes");
    this.linhas.replaceChildren(...this.filtro.condicoes.map(condicao => this.linha(condicao)));
  }

  private linha(condicao: CondicaoMongo): HTMLElement {
    const linha = document.createElement("div");
    linha.className = "mongo-visual__linha";
    const rotular = (chave: Chave, controle: HTMLElement) => {
      const rotulo = document.createElement("label");
      rotulo.append(t(chave), controle);
      return rotulo;
    };
    if (condicao.expressao !== undefined) {
      const expressao = document.createElement("textarea");
      expressao.value = condicao.expressao;
      expressao.rows = 3;
      expressao.addEventListener("input", () => { condicao.expressao = expressao.value; this.publicar(); });
      const rotulo = rotular("mongo expressao preservada", expressao);
      rotulo.className = "mongo-visual__expressao";
      linha.append(rotulo);
    } else {
      const campo = document.createElement("input");
      campo.value = condicao.campo;
      campo.setAttribute("list", this.campos.id);
      campo.addEventListener("input", () => { condicao.campo = campo.value; this.publicar(); });
      const operador = document.createElement("select");
      for (const op of OPERADORES_MONGO) operador.add(new Option(t(`mongo op ${op}` as Chave), op));
      operador.value = condicao.operador;
      const tipo = document.createElement("select");
      for (const [valor, chave] of TIPOS) tipo.add(new Option(t(chave), valor));
      tipo.value = condicao.tipo;
      const valor = document.createElement("textarea");
      valor.setAttribute("aria-label", t("valor"));
      const conjuntoValor = document.createElement("span");
      conjuntoValor.className = "mongo-visual__valor";
      const calendario = document.createElement("input");
      calendario.type = "date";
      calendario.className = "mongo-visual__calendario";
      calendario.tabIndex = -1;
      calendario.setAttribute("aria-label", t("mongo calendario"));
      const abrirCalendario = document.createElement("button");
      abrirCalendario.type = "button";
      abrirCalendario.className = "mongo-visual__abrir-calendario";
      abrirCalendario.title = t("mongo calendario");
      abrirCalendario.setAttribute("aria-label", t("mongo calendario"));
      const icone = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      icone.setAttribute("viewBox", "0 0 24 24");
      icone.setAttribute("aria-hidden", "true");
      const desenho = document.createElementNS("http://www.w3.org/2000/svg", "path");
      desenho.setAttribute("d", "M7 2v4M17 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2Z");
      icone.append(desenho);
      abrirCalendario.append(icone);
      conjuntoValor.append(valor, calendario, abrirCalendario);
      const atualizarCalendario = () => {
        const data = new Date(condicao.valor);
        calendario.value = Number.isFinite(data.getTime()) ? data.toISOString().slice(0, 10) : "";
      };
      abrirCalendario.addEventListener("click", () => {
        atualizarCalendario();
        calendario.showPicker();
      });
      calendario.addEventListener("change", () => {
        if (!calendario.value) return;
        // Trocar só o dia preserva o horário UTC da condição existente.
        const anterior = new Date(condicao.valor);
        const horario = Number.isFinite(anterior.getTime()) ? anterior.toISOString().slice(10) : "T00:00:00.000Z";
        condicao.valor = `${calendario.value}${horario}`;
        valor.value = condicao.valor;
        this.publicar();
        valor.focus();
      });
      const ajustarValor = () => {
        valor.value = condicao.valor;
        valor.disabled = condicao.tipo === "nulo";
        valor.rows = condicao.tipo === "lista" ? 3 : 1;
        abrirCalendario.hidden = calendario.hidden = condicao.tipo !== "data";
        valor.placeholder = condicao.tipo === "data" ? "2026-06-30T00:00:00.000Z" : condicao.tipo === "expressao" ? '["A", "B"]' : condicao.tipo === "booleano" ? "true / false" : "";
      };
      ajustarValor();
      tipo.addEventListener("change", () => {
        condicao.tipo = tipo.value as TipoValor;
        if (condicao.tipo === "booleano") condicao.valor = "true";
        ajustarValor(); this.publicar();
      });
      operador.addEventListener("change", () => {
        condicao.operador = operador.value;
        if (["$in", "$nin", "$all"].includes(operador.value) && !["lista", "expressao"].includes(condicao.tipo)) { condicao.tipo = "lista"; }
        if (operador.value === "$exists") { condicao.tipo = "booleano"; condicao.valor = "true"; }
        if (operador.value === "$size") { condicao.tipo = "numero"; condicao.valor = "0"; }
        tipo.value = condicao.tipo; ajustarValor(); this.publicar();
      });
      valor.addEventListener("input", () => { condicao.valor = valor.value; this.publicar(); });
      linha.append(rotular("mongo campo", campo), rotular("operador", operador), rotular("tipo", tipo), rotular("valor", conjuntoValor));
    }
    const remover = document.createElement("button");
    remover.textContent = "×";
    remover.title = t("mongo remover");
    remover.setAttribute("aria-label", t("mongo remover"));
    remover.addEventListener("click", () => {
      this.filtro.condicoes.splice(this.filtro.condicoes.indexOf(condicao), 1);
      this.desenhar(); this.publicar();
    });
    linha.append(remover);
    return linha;
  }
}
