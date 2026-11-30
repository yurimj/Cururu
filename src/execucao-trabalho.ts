import "./tema";
import { idiomaAtual } from "./idioma";
import { montarJanelaDeExecucao } from "./telas/dialogo-execucao-trabalho";
import { registrarJanelaTrabalho } from "./api";

document.documentElement.lang = idiomaAtual();
void montarJanelaDeExecucao().catch((erro: unknown) => {
  console.error(erro);
  void registrarJanelaTrabalho(
    new URLSearchParams(location.search).get("id") ?? "desconhecido",
    "falha na inicialização do acompanhamento",
    erro,
  );
});
