import { t } from "../idioma";
import { confirmar, pedirTexto } from "../componentes/dialogo-simples";

export interface FiltroSalvo { nome: string; filtro: string; ordenacao: string; padrao?: boolean; }

interface FiltroComDestino extends FiltroSalvo { chave: string; banco: string; colecao: string; }

/** Filtros locais separados pelo perfil estável, banco e coleção. */
export class FiltrosSalvosMongo {
  readonly elemento = document.createElement("div");
  private readonly lista = document.createElement("select");
  private readonly salvar = document.createElement("button");
  private readonly padrao = document.createElement("input");
  private chave = "";
  private perfil = "";
  private selecao = 0;
  private filtroAtual: { chave: string; nome: string } | undefined;

  constructor(
    private readonly obter: () => Omit<FiltroSalvo, "nome"> | null,
    private readonly aplicar: (filtro: Omit<FiltroSalvo, "nome">) => void,
    private readonly avisar: (texto: string, erro?: boolean) => void,
    private readonly selecionarDestino: (banco: string, colecao: string) => Promise<boolean>,
  ) {
    this.elemento.className = "mongo-filtros-salvos";
    const rotulo = document.createElement("label");
    this.lista.setAttribute("aria-label", t("mongo filtros salvos"));
    rotulo.append(t("mongo filtros salvos"), this.lista);
    this.salvar.textContent = t("mongo salvar filtro");
    this.salvar.addEventListener("click", () => void this.gravar());
    this.padrao.type = "checkbox";
    const rotuloPadrao = document.createElement("label");
    rotuloPadrao.className = "mongo-filtros-salvos__padrao";
    rotuloPadrao.append(this.padrao, t("mongo usar filtro padrao"));
    this.padrao.addEventListener("change", () => {
      try {
        const selecionado = this.selecionado();
        if (!selecionado || selecionado.chave !== this.chave) return;
        const nome = selecionado.nome;
        const filtros = this.ler();
        if (!nome || !filtros.some(item => item.nome === nome)) return;
        const marcado = this.padrao.checked;
        localStorage.setItem(this.chave, JSON.stringify(filtros.map(item => ({
          ...item, padrao: marcado ? item.nome === nome : false,
        }))));
        this.atualizar(this.identificador(this.chave, nome));
      } catch {
        this.atualizar(this.lista.value);
        this.avisar(t("mongo erro filtros salvos"), true);
      }
    });
    this.lista.addEventListener("focus", () => this.atualizar(this.lista.value));
    this.lista.addEventListener("change", () => void this.carregarSelecionado());
    this.elemento.append(rotulo, this.salvar, rotuloPadrao);
  }

  contexto(perfil: string, banco: string, colecao: string): void {
    this.perfil = perfil;
    const chave = banco && colecao ? `cururu.filtros-mongo.${JSON.stringify([perfil, banco, colecao])}` : "";
    const mudou = chave !== this.chave;
    this.chave = chave;
    this.salvar.disabled = !this.chave;
    if (!mudou) { this.atualizar(this.lista.value); return; }
    this.filtroAtual = undefined;
    try {
      const padrao = this.ler().find(item => item.padrao === true);
      this.aplicar(padrao ?? { filtro: "{}", ordenacao: "{}" });
      if (padrao) this.filtroAtual = { chave: this.chave, nome: padrao.nome };
      this.atualizar(padrao ? this.identificador(this.chave, padrao.nome) : "");
    } catch { this.avisar(t("mongo erro filtros salvos"), true); }
  }

  private ler(chave = this.chave): FiltroSalvo[] {
    if (!chave) return [];
    const dados: unknown = JSON.parse(localStorage.getItem(chave) ?? "[]");
    if (!Array.isArray(dados) || !dados.every(item => item && typeof item.nome === "string"
      && typeof item.filtro === "string" && typeof item.ordenacao === "string")) throw new Error();
    return dados;
  }

  private identificador(chave: string, nome: string): string {
    return JSON.stringify([chave, nome]);
  }

  private todos(): FiltroComDestino[] {
    const filtros: FiltroComDestino[] = [];
    const prefixo = "cururu.filtros-mongo.";
    for (let i = 0; i < localStorage.length; i++) {
      const chave = localStorage.key(i)!;
      if (!chave.startsWith(prefixo)) continue;
      let destino: unknown;
      try { destino = JSON.parse(chave.slice(prefixo.length)); } catch { continue; }
      if (!Array.isArray(destino) || destino.length !== 3 || destino[0] !== this.perfil
        || !destino.every(item => typeof item === "string")) continue;
      for (const filtro of this.ler(chave)) {
        filtros.push({ ...filtro, chave, banco: destino[1], colecao: destino[2] });
      }
    }
    return filtros.sort((a, b) => a.nome.localeCompare(b.nome)
      || a.banco.localeCompare(b.banco) || a.colecao.localeCompare(b.colecao));
  }

  private selecionado(): FiltroComDestino | undefined {
    return this.todos().find(item => this.identificador(item.chave, item.nome) === this.lista.value);
  }

  private async carregarSelecionado(): Promise<void> {
    const selecao = ++this.selecao;
    try {
      const salvo = this.selecionado();
      if (!salvo) { this.filtroAtual = undefined; this.atualizar(); return; }
      const destinoPronto = salvo.chave === this.chave
        || await this.selecionarDestino(salvo.banco, salvo.colecao);
      if (selecao !== this.selecao) return;
      if (!destinoPronto || salvo.chave !== this.chave) {
        this.atualizar(this.lista.value);
        return;
      }
      this.aplicar(salvo);
      this.filtroAtual = { chave: salvo.chave, nome: salvo.nome };
      this.atualizar(this.identificador(salvo.chave, salvo.nome));
    } catch { this.avisar(t("mongo erro filtros salvos"), true); }
  }

  private atualizar(identificador = ""): void {
    try {
      const filtros = this.todos();
      this.lista.replaceChildren(new Option(t("mongo escolher filtro"), ""), ...filtros.map(item => {
        const nome = item.padrao ? t("mongo nome filtro padrao", { nome: item.nome }) : item.nome;
        return new Option(t("mongo filtro com destino", { nome, banco: item.banco, colecao: item.colecao }),
          this.identificador(item.chave, item.nome));
      }));
      this.lista.value = identificador;
      this.lista.disabled = filtros.length === 0;
      const selecionado = this.selecionado();
      this.padrao.disabled = !selecionado || selecionado.chave !== this.chave;
      this.padrao.checked = selecionado?.chave === this.chave && selecionado?.padrao === true;
    } catch { this.avisar(t("mongo erro filtros salvos"), true); }
  }

  private async gravar(): Promise<void> {
    const chave = this.chave;
    const filtro = this.obter();
    if (!chave || !filtro) { this.avisar(t("mongo filtro salvar invalido"), true); return; }
    const nomeSugerido = this.filtroAtual?.chave === chave ? this.filtroAtual.nome : "";
    const nome = await pedirTexto({
      titulo: t("mongo salvar filtro"), rotulo: t("mongo nome filtro"), valor: nomeSugerido,
    });
    if (!nome || chave !== this.chave) return;
    try {
      let filtros = this.ler();
      if (filtros.some(item => item.nome === nome) && !await confirmar({
        titulo: t("mongo salvar filtro"), mensagem: t("mongo substituir filtro"),
        rotuloConfirmar: t("salvar"), destrutivo: false,
      })) return;
      if (chave !== this.chave) return;
      // Relê depois do diálogo para preservar salvamentos feitos em outra aba.
      const atuais = this.ler();
      const padrao = atuais.some(item => item.nome === nome && item.padrao === true);
      filtros = atuais.filter(item => item.nome !== nome);
      filtros.push({ nome, ...filtro, padrao });
      localStorage.setItem(chave, JSON.stringify(filtros));
      this.filtroAtual = { chave, nome };
      this.atualizar(this.identificador(this.chave, nome));
      this.avisar(t("mongo filtro salvo"));
    } catch { this.avisar(t("mongo erro filtros salvos"), true); }
  }
}
