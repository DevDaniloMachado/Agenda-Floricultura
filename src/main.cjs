const path = require("path");
const fs = require("fs");
const { app, BrowserWindow, ipcMain, shell } = require("electron");

const isDev = !app.isPackaged;
let mainWindow;
let store;

const tabelasPermitidas = new Set([
  "eventos",
  "estoque",
  "checklist",
  "fornecedores",
  "funcionarios",
  "templates_evento"
]);

const campos = {
  eventos: [
    "nome_evento", "cliente", "telefone", "whatsapp", "endereco", "data_evento",
    "horario", "tipo_evento", "observacoes", "observacoes_internas",
    "valor_cobrado", "valor_custo", "status", "fotos_json"
  ],
  estoque: [
    "nome", "categoria", "unidade", "quantidade", "minimo", "custo_unitario",
    "fornecedor", "observacoes"
  ],
  checklist: ["evento_id", "grupo", "texto", "concluido", "ordem"],
  fornecedores: ["nome", "telefone", "whatsapp", "email", "categoria", "observacoes"],
  funcionarios: ["nome", "cargo", "telefone", "whatsapp", "observacoes"],
  templates_evento: ["nome", "tipo_evento", "descricao", "itens_json"]
};

function appDataDir() {
  const dir = path.join(app.getPath("userData"), "dados");
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(dir, "backups"), { recursive: true });
  fs.mkdirSync(path.join(dir, "exports"), { recursive: true });
  fs.mkdirSync(path.join(dir, "fotos"), { recursive: true });
  return dir;
}

function novoBanco() {
  return {
    meta: { versao: 1, atualizado_em: new Date().toISOString() },
    seq: {
      eventos: 0, kits: 0, kit_materiais: 0, estoque: 0, checklist: 0,
      fornecedores: 0, funcionarios: 0, templates_evento: 0
    },
    eventos: [],
    kits: [],
    kit_materiais: [],
    estoque: [],
    checklist: [],
    fornecedores: [],
    funcionarios: [],
    templates_evento: []
  };
}

function abrirBanco() {
  const arquivo = path.join(appDataDir(), "agenda-criativa-flores.json");
  if (fs.existsSync(arquivo)) {
    store = JSON.parse(fs.readFileSync(arquivo, "utf8"));
  } else {
    store = novoBanco();
  }
  store.arquivo = arquivo;
  for (const tabela of Object.keys(novoBanco().seq)) {
    store[tabela] ||= [];
    store.seq[tabela] ||= Math.max(0, ...store[tabela].map((r) => Number(r.id || 0)));
  }
  popularDadosIniciais();
  salvarBanco();
}

function salvarBanco() {
  store.meta.atualizado_em = new Date().toISOString();
  const gravavel = { ...store };
  delete gravavel.arquivo;
  const tmp = `${store.arquivo}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(gravavel, null, 2), "utf8");
  fs.renameSync(tmp, store.arquivo);
}

function proximoId(tabela) {
  store.seq[tabela] = Number(store.seq[tabela] || 0) + 1;
  return store.seq[tabela];
}

function inserir(tabela, dados) {
  const agora = new Date().toISOString();
  const registro = { id: proximoId(tabela), ...dados };
  if (tabela === "eventos") {
    registro.criado_em = agora;
    registro.atualizado_em = agora;
    registro.fotos_json ||= "[]";
  }
  if (tabela === "estoque") registro.atualizado_em = agora;
  store[tabela].push(registro);
  return registro;
}

function popularDadosIniciais() {
  if (!store.estoque.length) {
    [
      ["Rosa vermelha", "flores", "un", 120, 40, 4.5, "Fornecedor local"],
      ["Folhagem verde", "folhas", "maço", 35, 12, 9, "Fornecedor local"],
      ["Papel kraft", "papéis", "folha", 80, 20, 1.2, ""],
      ["Laço cetim", "laços", "un", 60, 15, 2.4, ""],
      ["Fita floral", "fitas", "m", 120, 30, 0.8, ""],
      ["Vaso vidro médio", "vasos", "un", 18, 6, 22, ""],
      ["Cachepô branco", "cachepôs", "un", 25, 8, 14, ""]
    ].forEach(([nome, categoria, unidade, quantidade, minimo, custo_unitario, fornecedor]) =>
      inserir("estoque", { nome, categoria, unidade, quantidade, minimo, custo_unitario, fornecedor, observacoes: "" })
    );
  }

  if (!store.templates_evento.length) {
    inserir("templates_evento", {
      nome: "Casamento clássico",
      tipo_evento: "casamento",
      descricao: "Modelo com arranjos, buquê, lapelas e centros de mesa.",
      itens_json: JSON.stringify([
        { nome: "Arranjo médio", quantidade: 30, custo_individual: 75, tempo_minutos: 25 },
        { nome: "Buquê de noiva", quantidade: 1, custo_individual: 280, tempo_minutos: 90 },
        { nome: "Lapela", quantidade: 10, custo_individual: 18, tempo_minutos: 8 },
        { nome: "Centro de mesa", quantidade: 8, custo_individual: 65, tempo_minutos: 20 }
      ])
    });
  }
}

function criarJanela() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 720,
    title: "Agenda Criativa Flores",
    backgroundColor: "#f7f4ef",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  if (isDev) {
    mainWindow.loadURL("http://127.0.0.1:5173");
  } else {
    mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }
}

function validarTabela(tabela) {
  if (!tabelasPermitidas.has(tabela)) throw new Error("Tabela não permitida.");
}

function contemBusca(registro, busca, chaves) {
  const haystack = chaves.map((c) => registro[c] || "").join(" ").toLowerCase();
  return haystack.includes(String(busca).toLowerCase());
}

function listarTabela(tabela, filtros = {}) {
  validarTabela(tabela);
  let linhas = [...store[tabela]];
  if (filtros.busca) {
    const chaves = tabela === "eventos"
      ? ["nome_evento", "cliente", "telefone", "whatsapp", "tipo_evento", "data_evento"]
      : ["nome", "observacoes", "categoria"];
    linhas = linhas.filter((item) => contemBusca(item, filtros.busca, chaves));
  }
  if (filtros.status && tabela === "eventos") linhas = linhas.filter((item) => item.status === filtros.status);
  if (filtros.mes && tabela === "eventos") linhas = linhas.filter((item) => String(item.data_evento || "").startsWith(filtros.mes));
  const ordenar = tabela === "eventos"
    ? (a, b) => `${a.data_evento} ${a.horario}`.localeCompare(`${b.data_evento} ${b.horario}`)
    : (a, b) => String(a.nome || "").localeCompare(String(b.nome || ""));
  return linhas.sort(ordenar);
}

function salvarTabela(tabela, dados) {
  validarTabela(tabela);
  const permitidos = campos[tabela].filter((campo) => Object.prototype.hasOwnProperty.call(dados, campo));
  if (!permitidos.length) throw new Error("Nenhum campo válido informado.");
  const payload = Object.fromEntries(permitidos.map((campo) => [campo, dados[campo]]));

  if (dados.id) {
    const index = store[tabela].findIndex((item) => Number(item.id) === Number(dados.id));
    if (index < 0) throw new Error("Registro não encontrado.");
    store[tabela][index] = { ...store[tabela][index], ...payload };
    if (tabela === "eventos" || tabela === "estoque") store[tabela][index].atualizado_em = new Date().toISOString();
    salvarBanco();
    return store[tabela][index];
  }

  const registro = inserir(tabela, payload);
  salvarBanco();
  return registro;
}

function removerTabela(tabela, id) {
  validarTabela(tabela);
  store[tabela] = store[tabela].filter((item) => Number(item.id) !== Number(id));
  if (tabela === "eventos") {
    const kitIds = store.kits.filter((kit) => Number(kit.evento_id) === Number(id)).map((kit) => kit.id);
    store.kits = store.kits.filter((kit) => Number(kit.evento_id) !== Number(id));
    store.kit_materiais = store.kit_materiais.filter((mat) => !kitIds.includes(mat.kit_id));
    store.checklist = store.checklist.filter((item) => Number(item.evento_id) !== Number(id));
  }
  salvarBanco();
  return { ok: true };
}

function checklistPadrao(eventoId) {
  [
    ["Produção", "arranjos prontos"],
    ["Produção", "buquês prontos"],
    ["Produção", "lapelas prontas"],
    ["Separação", "materiais separados"],
    ["Separação", "veículo carregado"],
    ["Entrega", "saiu para entrega"],
    ["Entrega", "entregue"],
    ["Entrega", "cliente confirmou"],
    ["Montagem", "decoração iniciada"],
    ["Montagem", "decoração concluída"]
  ].forEach(([grupo, texto], index) => inserir("checklist", { evento_id: eventoId, grupo, texto, concluido: 0, ordem: index + 1 }));
}

function eventoCompleto(eventoId) {
  const evento = store.eventos.find((item) => Number(item.id) === Number(eventoId));
  if (!evento) return null;
  const kits = store.kits
    .filter((kit) => Number(kit.evento_id) === Number(eventoId))
    .map((kit) => ({
      ...kit,
      materiais: store.kit_materiais.filter((mat) => Number(mat.kit_id) === Number(kit.id))
    }));
  const checklist = store.checklist
    .filter((item) => Number(item.evento_id) === Number(eventoId))
    .sort((a, b) => Number(a.ordem) - Number(b.ordem));
  return { ...evento, kits, checklist };
}

function salvarEventoCompleto(dados) {
  const evento = salvarTabela("eventos", dados.evento);
  const kitIds = store.kits.filter((kit) => Number(kit.evento_id) === Number(evento.id)).map((kit) => kit.id);
  store.kits = store.kits.filter((kit) => Number(kit.evento_id) !== Number(evento.id));
  store.kit_materiais = store.kit_materiais.filter((mat) => !kitIds.includes(mat.kit_id));

  (dados.kits || []).forEach((kit) => {
    const novoKit = inserir("kits", {
      evento_id: evento.id,
      nome: kit.nome || "Item sem nome",
      quantidade: Number(kit.quantidade || 1),
      custo_individual: Number(kit.custo_individual || 0),
      tempo_minutos: Number(kit.tempo_minutos || 0),
      observacoes: kit.observacoes || ""
    });
    (kit.materiais || []).forEach((mat) => inserir("kit_materiais", {
      kit_id: novoKit.id,
      material_id: mat.material_id ? Number(mat.material_id) : null,
      nome_material: mat.nome_material || mat.nome || "Material",
      categoria: mat.categoria || "flores",
      unidade: mat.unidade || "un",
      quantidade_por_item: Number(mat.quantidade_por_item || 0),
      custo_unitario: Number(mat.custo_unitario || 0)
    }));
  });

  if (!store.checklist.some((item) => Number(item.evento_id) === Number(evento.id))) checklistPadrao(evento.id);
  salvarBanco();
  return eventoCompleto(evento.id);
}

function explosaoMateriais(eventoId) {
  const kits = store.kits.filter((kit) => Number(kit.evento_id) === Number(eventoId));
  const mapa = new Map();
  kits.forEach((kit) => {
    store.kit_materiais.filter((mat) => Number(mat.kit_id) === Number(kit.id)).forEach((mat) => {
      const chave = mat.material_id || `${mat.nome_material}-${mat.categoria}-${mat.unidade}`;
      const itemEstoque = store.estoque.find((item) => Number(item.id) === Number(mat.material_id));
      const atual = mapa.get(chave) || {
        material_id: mat.material_id,
        nome_material: mat.nome_material,
        categoria: mat.categoria,
        unidade: mat.unidade,
        custo_unitario: mat.custo_unitario,
        necessario: 0,
        em_estoque: itemEstoque ? Number(itemEstoque.quantidade || 0) : 0,
        minimo: itemEstoque ? Number(itemEstoque.minimo || 0) : 0
      };
      atual.necessario += Number(kit.quantidade || 0) * Number(mat.quantidade_por_item || 0);
      mapa.set(chave, atual);
    });
  });
  return [...mapa.values()].map((item) => ({
    ...item,
    faltando: Math.max(0, Number(item.necessario) - Number(item.em_estoque)),
    valor_previsto: Number(item.necessario) * Number(item.custo_unitario || 0),
    status: Number(item.em_estoque) >= Number(item.necessario) ? "em estoque" : "faltando"
  })).sort((a, b) => `${a.categoria} ${a.nome_material}`.localeCompare(`${b.categoria} ${b.nome_material}`));
}

function baixarEstoque(eventoId) {
  explosaoMateriais(eventoId).filter((item) => item.material_id).forEach((item) => {
    const estoque = store.estoque.find((linha) => Number(linha.id) === Number(item.material_id));
    if (estoque) {
      estoque.quantidade = Math.max(0, Number(estoque.quantidade || 0) - Number(item.necessario || 0));
      estoque.atualizado_em = new Date().toISOString();
    }
  });
  const evento = store.eventos.find((item) => Number(item.id) === Number(eventoId));
  if (evento) {
    evento.status = "entregue";
    evento.atualizado_em = new Date().toISOString();
  }
  salvarBanco();
  return { ok: true, estoque: listarTabela("estoque") };
}

function gerarDashboard() {
  const hoje = new Date().toISOString().slice(0, 10);
  const mes = hoje.slice(0, 7);
  const eventosHoje = listarTabela("eventos").filter((ev) => ev.data_evento === hoje);
  const proximos = listarTabela("eventos").filter((ev) => ev.data_evento >= hoje).slice(0, 8);
  const eventosMes = listarTabela("eventos", { mes });
  const mesResumo = {
    eventos: eventosMes.length,
    faturamento: eventosMes.reduce((s, e) => s + Number(e.valor_cobrado || 0), 0),
    lucro: eventosMes.reduce((s, e) => s + Number(e.valor_cobrado || 0) - Number(e.valor_custo || 0), 0)
  };
  const estoqueBaixo = store.estoque.filter((item) => Number(item.quantidade) <= Number(item.minimo)).sort((a, b) => `${a.categoria} ${a.nome}`.localeCompare(`${b.categoria} ${b.nome}`));
  return { hoje, mes, eventosHoje, proximos, mesResumo, estoqueBaixo };
}

function gerarRelatorios({ mes, busca } = {}) {
  const mesFiltro = mes || new Date().toISOString().slice(0, 7);
  const eventos = listarTabela("eventos", { mes: mesFiltro, busca });
  const resumo = {
    eventos: eventos.length,
    faturamento: eventos.reduce((s, e) => s + Number(e.valor_cobrado || 0), 0),
    custo: eventos.reduce((s, e) => s + Number(e.valor_custo || 0), 0),
    lucro: eventos.reduce((s, e) => s + Number(e.valor_cobrado || 0) - Number(e.valor_custo || 0), 0)
  };
  const eventosIds = new Set(eventos.map((ev) => ev.id));
  const materiaisMap = new Map();
  store.kits.filter((kit) => eventosIds.has(kit.evento_id)).forEach((kit) => {
    store.kit_materiais.filter((mat) => mat.kit_id === kit.id).forEach((mat) => {
      const chave = `${mat.nome_material}-${mat.unidade}`;
      const atual = materiaisMap.get(chave) || { nome: mat.nome_material, categoria: mat.categoria, unidade: mat.unidade, quantidade: 0 };
      atual.quantidade += Number(kit.quantidade || 0) * Number(mat.quantidade_por_item || 0);
      materiaisMap.set(chave, atual);
    });
  });
  const clientesMap = new Map();
  store.eventos.forEach((ev) => {
    const chave = `${ev.cliente}-${ev.telefone}`;
    const atual = clientesMap.get(chave) || { cliente: ev.cliente, telefone: ev.telefone, eventos: 0, total: 0 };
    atual.eventos += 1;
    atual.total += Number(ev.valor_cobrado || 0);
    clientesMap.set(chave, atual);
  });
  const tiposMap = new Map();
  store.eventos.forEach((ev) => {
    const atual = tiposMap.get(ev.tipo_evento) || { nome: ev.tipo_evento, quantidade: 0, total: 0 };
    atual.quantidade += 1;
    atual.total += Number(ev.valor_cobrado || 0);
    tiposMap.set(ev.tipo_evento, atual);
  });
  return {
    mes: mesFiltro,
    eventos,
    resumo,
    materiais: [...materiaisMap.values()].sort((a, b) => b.quantidade - a.quantidade).slice(0, 12),
    clientes: [...clientesMap.values()].sort((a, b) => b.eventos - a.eventos || b.total - a.total).slice(0, 12),
    tipos: [...tiposMap.values()].sort((a, b) => b.quantidade - a.quantidade)
  };
}

function backupBanco() {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const destino = path.join(appDataDir(), "backups", `backup-${stamp}.json`);
  salvarBanco();
  fs.copyFileSync(store.arquivo, destino);
  shell.showItemInFolder(destino);
  return { ok: true, arquivo: destino };
}

function exportarCsv(nome, linhas) {
  const safeName = String(nome || "relatorio").replace(/[^\w-]+/g, "-").toLowerCase();
  const arquivo = path.join(appDataDir(), "exports", `${safeName}-${Date.now()}.csv`);
  const dados = Array.isArray(linhas) ? linhas : [];
  const headers = [...new Set(dados.flatMap((linha) => Object.keys(linha)))];
  const escape = (valor) => `"${String(valor ?? "").replace(/"/g, '""')}"`;
  const csv = [headers.join(";"), ...dados.map((linha) => headers.map((h) => escape(linha[h])).join(";"))].join("\n");
  fs.writeFileSync(arquivo, `\uFEFF${csv}`, "utf8");
  shell.showItemInFolder(arquivo);
  return { ok: true, arquivo };
}

app.whenReady().then(() => {
  abrirBanco();
  criarJanela();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) criarJanela();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

ipcMain.handle("db:listar", (_event, { tabela, filtros }) => listarTabela(tabela, filtros));
ipcMain.handle("db:obter", (_event, { tabela, id }) => {
  validarTabela(tabela);
  return store[tabela].find((item) => Number(item.id) === Number(id)) || null;
});
ipcMain.handle("db:salvar", (_event, { tabela, dados }) => salvarTabela(tabela, dados));
ipcMain.handle("db:remover", (_event, { tabela, id }) => removerTabela(tabela, id));
ipcMain.handle("evento:completo", (_event, { id }) => eventoCompleto(id));
ipcMain.handle("evento:salvarCompleto", (_event, dados) => salvarEventoCompleto(dados));
ipcMain.handle("evento:duplicar", (_event, { id }) => {
  const original = eventoCompleto(id);
  if (!original) throw new Error("Evento não encontrado.");
  const novo = {
    ...original,
    id: null,
    nome_evento: `${original.nome_evento} - cópia`,
    status: "orçamento",
    data_evento: new Date().toISOString().slice(0, 10)
  };
  return salvarEventoCompleto({ evento: novo, kits: original.kits });
});
ipcMain.handle("dashboard:resumo", () => gerarDashboard());
ipcMain.handle("materiais:explosao", (_event, { eventoId }) => explosaoMateriais(eventoId));
ipcMain.handle("estoque:baixar", (_event, { eventoId }) => baixarEstoque(eventoId));
ipcMain.handle("relatorios:gerar", (_event, filtros) => gerarRelatorios(filtros));
ipcMain.handle("sistema:backup", () => backupBanco());
ipcMain.handle("sistema:csv", (_event, { nome, linhas }) => exportarCsv(nome, linhas));
ipcMain.handle("sistema:imprimir", async () => {
  if (!mainWindow) return { ok: false };
  mainWindow.webContents.print({});
  return { ok: true };
});
