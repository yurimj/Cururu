import { t, type Chave } from "../idioma";
import type { CampoMongo } from "../api";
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
  private campos: string[] = [];
  private tipos = new Map<string, TipoValor>();
  private readonly ajustesAutomaticos = new Map<CondicaoMongo, () => void>();
  private readonly tiposManuais = new WeakMap<CondicaoMongo, boolean>();
  readonly identificador = `mongo-campos-${++sequencia}`;
  private readonly aviso = document.createElement("p");
  private readonly linhas = document.createElement("div");
  private readonly controles = document.createElement("div");
  private readonly juncao = document.createElement("select");

  constructor(private readonly aoAlterar: (texto: string | null) => void) {
    this.elemento.className = "mongo-visual";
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
    this.elemento.append(this.controles, this.aviso, this.linhas);
    this.receber("{}");
  }

  sugerir(campos: CampoMongo[]): void {
    this.campos = campos.map(campo => campo.nome);
    this.tipos.clear();
    for (const campo of campos) {
      const tipos = campo.tipos.filter(tipo => tipo !== "nulo");
      // Tipos conflitantes não permitem uma sugestão segura.
      if (tipos.length === 1) this.tipos.set(campo.nome, tipos[0]);
      else if (campo.tipos.length === 1) this.tipos.set(campo.nome, campo.tipos[0]);
    }
    for (const ajustar of this.ajustesAutomaticos.values()) ajustar();
  }

  private buscarValores?: (campo: string, texto: string) => Promise<string[]>;
  private geracaoValores = 0;
  private invalidarValores = new Set<() => void>();
  private fecharSugestoes = new WeakMap<HTMLInputElement, () => void>();

  sugerirValores(buscar?: (campo: string, texto: string) => Promise<string[]>): void {
    this.buscarValores = buscar;
    this.geracaoValores++;
    for (const invalidar of this.invalidarValores) invalidar();
  }

  campo(valor: string, aoAlterar: (valor: string) => void, buscar?: (texto: string) => Promise<string[]>, habilitado = () => true): HTMLElement {
    const conjunto = document.createElement("span");
    conjunto.className = "mongo-campo";
    const entrada = document.createElement("input");
    entrada.value = valor;
    entrada.autocomplete = "off";
    entrada.setAttribute("role", "combobox");
    entrada.setAttribute("aria-autocomplete", "list");
    const lista = document.createElement("div");
    lista.id = `${this.identificador}-${++sequencia}`;
    lista.className = "mongo-campo__lista";
    lista.setAttribute("role", "listbox");
    lista.setAttribute("popover", "manual");
    entrada.setAttribute("aria-controls", lista.id);
    let ativo = -1;
    let opcoes: string[] = [];
    // O popover fica na camada superior, fora do recorte dos painéis com overflow.
    const posicionar = () => {
      const campo = entrada.getBoundingClientRect();
      const margem = 8;
      const abaixo = Math.max(0, window.innerHeight - campo.bottom - margem);
      const acima = Math.max(0, campo.top - margem);
      const abrirAbaixo = abaixo >= Math.min(560, acima);
      const altura = Math.min(560, abrirAbaixo ? abaixo : acima);
      const largura = Math.min(Math.max(campo.width, 360), window.innerWidth - margem * 2);
      lista.style.width = `${largura}px`;
      lista.style.height = `${altura}px`;
      lista.style.left = `${Math.max(margem, Math.min(campo.left, window.innerWidth - largura - margem))}px`;
      lista.style.top = `${abrirAbaixo ? campo.bottom : campo.top - altura}px`;
    };
    const aoRolar = (evento: Event) => {
      if (evento.target instanceof Node && lista.contains(evento.target)) return;
      posicionar();
    };
    const limparEventos = () => {
      window.removeEventListener("resize", posicionar);
      document.removeEventListener("scroll", aoRolar, true);
    };
    lista.addEventListener("toggle", () => { if (!lista.matches(":popover-open")) limparEventos(); });
    let pedido = 0;
    let espera: ReturnType<typeof setTimeout> | undefined;
    const fechar = () => {
      pedido++;
      clearTimeout(espera);
      if (lista.matches(":popover-open")) lista.hidePopover();
      limparEventos();
      lista.hidden = true;
      entrada.setAttribute("aria-expanded", "false");
      entrada.removeAttribute("aria-activedescendant");
    };
    const escolher = (campo: string) => { entrada.value = campo; aoAlterar(campo); fechar(); };
    const mostrar = (sugestoes: string[]) => {
      ativo = -1;
      entrada.removeAttribute("aria-activedescendant");
      opcoes = sugestoes;
      lista.replaceChildren(...opcoes.map((campo, i) => {
        const item = document.createElement("div");
        item.id = `${lista.id}-${i}`;
        item.setAttribute("role", "option");
        item.textContent = campo;
        item.addEventListener("mousedown", evento => { evento.preventDefault(); escolher(campo); });
        return item;
      }));
      if (!opcoes.length) { fechar(); return; }
      lista.hidden = false;
      if (!lista.matches(":popover-open")) lista.showPopover();
      posicionar();
      window.addEventListener("resize", posicionar);
      document.addEventListener("scroll", aoRolar, true);
      entrada.setAttribute("aria-expanded", "true");
    };
    const abrir = () => {
      if (!buscar) { mostrar(this.campos.filter(campo => campo.toLowerCase().includes(entrada.value.toLowerCase()))); return; }
      fechar();
      const atual = pedido;
      const geracao = this.geracaoValores;
      const texto = entrada.value;
      if (!habilitado() || Array.from(texto).length < 2 || texto.length > 256) return;
      espera = setTimeout(() => {
        void buscar(texto).then(sugestoes => {
          if (atual !== pedido || geracao !== this.geracaoValores || !entrada.isConnected || document.activeElement !== entrada) return;
          mostrar(sugestoes);
        }).catch(() => { if (atual === pedido) fechar(); });
      }, 300);
    };
    if (buscar) this.invalidarValores.add(fechar);
    this.fecharSugestoes.set(entrada, fechar);
    entrada.addEventListener("focus", abrir);
    entrada.addEventListener("click", abrir);
    entrada.addEventListener("input", () => { aoAlterar(entrada.value); abrir(); });
    entrada.addEventListener("blur", fechar);
    entrada.addEventListener("keydown", evento => {
      if (evento.key === "Escape") { evento.preventDefault(); fechar(); return; }
      if (evento.key === "Enter" && !lista.hidden && ativo >= 0) { evento.preventDefault(); escolher(opcoes[ativo]); return; }
      if (!["ArrowDown", "ArrowUp"].includes(evento.key)) return;
      evento.preventDefault();
      if (lista.hidden) abrir();
      if (!opcoes.length) return;
      ativo = (ativo + (evento.key === "ArrowDown" ? 1 : opcoes.length - 1) + opcoes.length) % opcoes.length;
      Array.from(lista.children).forEach((item, i) => item.setAttribute("aria-selected", String(i === ativo)));
      entrada.setAttribute("aria-activedescendant", lista.children[ativo].id);
      lista.children[ativo].scrollIntoView({ block: "nearest" });
    });
    fechar();
    conjunto.append(entrada, lista);
    return conjunto;
  }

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
    for (const invalidar of this.invalidarValores) invalidar();
    this.invalidarValores.clear();
    this.ajustesAutomaticos.clear();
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
      if (!this.tiposManuais.has(condicao)) {
        this.tiposManuais.set(condicao, condicao.valor !== "" || condicao.tipo !== "texto");
      }
      let ajustarTipo = () => {};
      let fecharValores = () => {};
      const campo = this.campo(condicao.campo, valor => {
        fecharValores();
        condicao.campo = valor;
        ajustarTipo();
        this.publicar();
      });
      const operador = document.createElement("select");
      for (const op of OPERADORES_MONGO) operador.add(new Option(t(`mongo op ${op}` as Chave), op));
      operador.value = condicao.operador;
      const tipo = document.createElement("select");
      for (const [valor, chave] of TIPOS) tipo.add(new Option(t(chave), valor));
      tipo.value = condicao.tipo;
      const sugestoesValor = this.campo(condicao.valor, texto => { condicao.valor = texto; this.publicar(); },
        texto => condicao.tipo === "texto" && condicao.campo && this.buscarValores
          ? this.buscarValores(condicao.campo, texto) : Promise.resolve([]), () => condicao.tipo === "texto" && !!condicao.campo);
      const valor = sugestoesValor.querySelector("input")!;
      fecharValores = this.fecharSugestoes.get(valor)!;
      valor.type = "text";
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
      conjuntoValor.append(sugestoesValor, calendario, abrirCalendario);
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
        fecharValores();
        valor.value = condicao.valor;
        valor.disabled = condicao.tipo === "nulo";
        abrirCalendario.hidden = calendario.hidden = condicao.tipo !== "data";
        valor.placeholder = condicao.tipo === "data" ? "2026-06-30T00:00:00.000Z" : condicao.tipo === "expressao" ? '["A", "B"]' : condicao.tipo === "booleano" ? "true / false" : "";
      };
      ajustarValor();
      ajustarTipo = () => {
        if (this.tiposManuais.get(condicao)) return;
        const tipoDetectado = this.tipos.get(condicao.campo);
        const sugerido = condicao.operador === "$exists" ? "booleano"
          : condicao.operador === "$size" ? "numero"
          : condicao.operador === "$regex" ? "texto"
          : ["$in", "$nin", "$all"].includes(condicao.operador)
            ? tipoDetectado === "texto" || tipoDetectado === "lista" ? "lista" : "expressao"
            : tipoDetectado ?? "texto";
        if (condicao.tipo === sugerido) return;
        condicao.tipo = sugerido;
        if (sugerido === "booleano" && !condicao.valor) condicao.valor = "true";
        tipo.value = sugerido;
        ajustarValor();
        this.publicar();
      };
      this.ajustesAutomaticos.set(condicao, ajustarTipo);
      tipo.addEventListener("change", () => {
        this.tiposManuais.set(condicao, true);
        condicao.tipo = tipo.value as TipoValor;
        if (condicao.tipo === "booleano") condicao.valor = "true";
        ajustarValor(); this.publicar();
      });
      operador.addEventListener("change", () => {
        condicao.operador = operador.value;
        if (["$in", "$nin", "$all"].includes(operador.value) && !["lista", "expressao"].includes(condicao.tipo)) { condicao.tipo = "lista"; }
        if (operador.value === "$exists") { condicao.tipo = "booleano"; condicao.valor = "true"; }
        if (operador.value === "$size") { condicao.tipo = "numero"; condicao.valor = "0"; }
        tipo.value = condicao.tipo; ajustarTipo(); ajustarValor(); this.publicar();
      });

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
