const { contextBridge, ipcRenderer } = require("electron");

const invoke = (channel, payload) => ipcRenderer.invoke(channel, payload);

contextBridge.exposeInMainWorld("agendaAPI", {
  listar: (tabela, filtros = {}) => invoke("db:listar", { tabela, filtros }),
  obter: (tabela, id) => invoke("db:obter", { tabela, id }),
  salvar: (tabela, dados) => invoke("db:salvar", { tabela, dados }),
  remover: (tabela, id) => invoke("db:remover", { tabela, id }),
  eventoCompleto: (id) => invoke("evento:completo", { id }),
  salvarEventoCompleto: (dados) => invoke("evento:salvarCompleto", dados),
  duplicarEvento: (id) => invoke("evento:duplicar", { id }),
  dashboard: () => invoke("dashboard:resumo"),
  explosaoMateriais: (eventoId) => invoke("materiais:explosao", { eventoId }),
  baixarEstoque: (eventoId) => invoke("estoque:baixar", { eventoId }),
  relatorios: (filtros) => invoke("relatorios:gerar", filtros),
  backup: () => invoke("sistema:backup"),
  exportarCsv: (nome, linhas) => invoke("sistema:csv", { nome, linhas }),
  imprimir: () => invoke("sistema:imprimir")
});
