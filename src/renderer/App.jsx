import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const statusEvento = ["orçamento", "confirmado", "em produção", "finalizado", "entregue"];
const tiposEvento = ["casamento", "aniversário", "formatura", "corporativo", "data comemorativa", "decoração especial"];
const categorias = ["flores", "plantas", "folhas", "fitas", "laços", "papéis", "embalagens", "vasos", "cachepôs", "itens decorativos"];
const telaInicialEvento = {
  nome_evento: "",
  cliente: "",
  telefone: "",
  whatsapp: "",
  endereco: "",
  data_evento: new Date().toISOString().slice(0, 10),
  horario: "09:00",
  tipo_evento: "casamento",
  observacoes: "",
  observacoes_internas: "",
  valor_cobrado: 0,
  valor_custo: 0,
  status: "orçamento"
};

const api = window.agendaAPI || criarApiLocal();

function criarApiLocal() {
  const chave = "agenda-criativa-flores-demo";
  const base = () => ({
    seq: { eventos: 0, kits: 0, kit_materiais: 0, estoque: 0, checklist: 0, fornecedores: 0, funcionarios: 0, templates_evento: 0 },
    eventos: [], kits: [], kit_materiais: [], checklist: [], fornecedores: [], funcionarios: [],
    estoque: [
      { id: 1, nome: "Rosa vermelha", categoria: "flores", unidade: "un", quantidade: 120, minimo: 40, custo_unitario: 4.5, fornecedor: "Fornecedor local", observacoes: "" },
      { id: 2, nome: "Folhagem verde", categoria: "folhas", unidade: "maço", quantidade: 35, minimo: 12, custo_unitario: 9, fornecedor: "Fornecedor local", observacoes: "" },
      { id: 3, nome: "Papel kraft", categoria: "papéis", unidade: "folha", quantidade: 80, minimo: 20, custo_unitario: 1.2, fornecedor: "", observacoes: "" },
      { id: 4, nome: "Laço cetim", categoria: "laços", unidade: "un", quantidade: 60, minimo: 15, custo_unitario: 2.4, fornecedor: "", observacoes: "" }
    ],
    templates_evento: [{ id: 1, nome: "Casamento clássico", tipo_evento: "casamento", descricao: "Modelo com arranjos, buquê, lapelas e centros de mesa.", itens_json: JSON.stringify([{ nome: "Arranjo médio", quantidade: 30, custo_individual: 75, tempo_minutos: 25 }]) }]
  });
  const ler = () => {
    const atual = JSON.parse(localStorage.getItem(chave) || "null") || base();
    atual.seq.estoque = Math.max(atual.seq.estoque || 0, ...atual.estoque.map((i) => i.id));
    atual.seq.templates_evento = Math.max(atual.seq.templates_evento || 0, ...atual.templates_evento.map((i) => i.id));
    return atual;
  };
  const gravar = (db) => localStorage.setItem(chave, JSON.stringify(db));
  const ordenarEventos = (linhas) => linhas.sort((a, b) => `${a.data_evento} ${a.horario}`.localeCompare(`${b.data_evento} ${b.horario}`));
  const salvarGenerico = async (tabela, dados) => {
    const db = ler();
    if (dados.id) {
      db[tabela] = db[tabela].map((item) => Number(item.id) === Number(dados.id) ? { ...item, ...dados } : item);
      gravar(db);
      return db[tabela].find((item) => Number(item.id) === Number(dados.id));
    }
    db.seq[tabela] = Number(db.seq[tabela] || 0) + 1;
    const novo = { id: db.seq[tabela], ...dados };
    db[tabela].push(novo);
    gravar(db);
    return novo;
  };
  const eventoCompleto = async (id) => {
    const db = ler();
    const evento = db.eventos.find((e) => Number(e.id) === Number(id));
    if (!evento) return null;
    const kits = db.kits.filter((k) => Number(k.evento_id) === Number(id)).map((kit) => ({ ...kit, materiais: db.kit_materiais.filter((m) => Number(m.kit_id) === Number(kit.id)) }));
    const checklist = db.checklist.filter((c) => Number(c.evento_id) === Number(id)).sort((a, b) => a.ordem - b.ordem);
    return { ...evento, kits, checklist };
  };
  const explosaoMateriais = async (eventoId) => {
    const db = ler();
    return calcularExplosaoLocal(
      db.kits.filter((k) => Number(k.evento_id) === Number(eventoId)).map((kit) => ({ ...kit, materiais: db.kit_materiais.filter((m) => Number(m.kit_id) === Number(kit.id)) })),
      db.estoque
    );
  };
  return {
    listar: async (tabela, filtros = {}) => {
      const db = ler();
      let linhas = [...db[tabela]];
      if (filtros.mes && tabela === "eventos") linhas = linhas.filter((e) => String(e.data_evento).startsWith(filtros.mes));
      return tabela === "eventos" ? ordenarEventos(linhas) : linhas.sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || "")));
    },
    obter: async (tabela, id) => ler()[tabela].find((item) => Number(item.id) === Number(id)),
    salvar: salvarGenerico,
    remover: async (tabela, id) => { const db = ler(); db[tabela] = db[tabela].filter((item) => Number(item.id) !== Number(id)); gravar(db); return { ok: true }; },
    eventoCompleto,
    salvarEventoCompleto: async ({ evento, kits }) => {
      const salvo = await salvarGenerico("eventos", evento);
      const db = ler();
      const antigos = db.kits.filter((k) => Number(k.evento_id) === Number(salvo.id)).map((k) => k.id);
      db.kits = db.kits.filter((k) => Number(k.evento_id) !== Number(salvo.id));
      db.kit_materiais = db.kit_materiais.filter((m) => !antigos.includes(m.kit_id));
      kits.forEach((kit) => {
        db.seq.kits += 1;
        const novoKit = { id: db.seq.kits, evento_id: salvo.id, ...kit };
        delete novoKit.materiais;
        db.kits.push(novoKit);
        (kit.materiais || []).forEach((mat) => { db.seq.kit_materiais += 1; db.kit_materiais.push({ id: db.seq.kit_materiais, kit_id: novoKit.id, ...mat }); });
      });
      if (!db.checklist.some((c) => Number(c.evento_id) === Number(salvo.id))) {
        ["arranjos prontos", "buquês prontos", "lapelas prontas", "materiais separados", "veículo carregado", "saiu para entrega", "entregue", "cliente confirmou", "decoração iniciada", "decoração concluída"].forEach((texto, i) => {
          db.seq.checklist += 1;
          db.checklist.push({ id: db.seq.checklist, evento_id: salvo.id, grupo: i < 3 ? "Produção" : i < 5 ? "Separação" : i < 8 ? "Entrega" : "Montagem", texto, concluido: 0, ordem: i + 1 });
        });
      }
      gravar(db);
      return eventoCompleto(salvo.id);
    },
    duplicarEvento: async (id) => {
      const original = await eventoCompleto(id);
      return api.salvarEventoCompleto({ evento: { ...original, id: null, nome_evento: `${original.nome_evento} - cópia`, status: "orçamento" }, kits: original.kits });
    },
    dashboard: async () => {
      const db = ler();
      const hoje = new Date().toISOString().slice(0, 10);
      const mes = hoje.slice(0, 7);
      const eventosMes = db.eventos.filter((e) => String(e.data_evento).startsWith(mes));
      return { hoje, mes, eventosHoje: ordenarEventos(db.eventos.filter((e) => e.data_evento === hoje)), proximos: ordenarEventos(db.eventos.filter((e) => e.data_evento >= hoje)).slice(0, 8), mesResumo: { eventos: eventosMes.length, faturamento: eventosMes.reduce((s, e) => s + Number(e.valor_cobrado || 0), 0), lucro: eventosMes.reduce((s, e) => s + Number(e.valor_cobrado || 0) - Number(e.valor_custo || 0), 0) }, estoqueBaixo: db.estoque.filter((i) => Number(i.quantidade) <= Number(i.minimo)) };
    },
    explosaoMateriais,
    baixarEstoque: async (eventoId) => { const db = ler(); const itens = await explosaoMateriais(eventoId); itens.forEach((item) => { const est = db.estoque.find((e) => e.id === item.material_id); if (est) est.quantidade = Math.max(0, Number(est.quantidade) - Number(item.necessario)); }); gravar(db); return { ok: true }; },
    relatorios: async ({ mes }) => { const eventos = (await api.listar("eventos", { mes })); return { mes, eventos, resumo: { eventos: eventos.length, faturamento: eventos.reduce((s, e) => s + Number(e.valor_cobrado || 0), 0), custo: eventos.reduce((s, e) => s + Number(e.valor_custo || 0), 0), lucro: eventos.reduce((s, e) => s + Number(e.valor_cobrado || 0) - Number(e.valor_custo || 0), 0) }, materiais: [], clientes: [], tipos: [] }; },
    backup: async () => ({ ok: true, arquivo: "Backup disponível no aplicativo desktop." }),
    exportarCsv: async () => ({ ok: true }),
    imprimir: async () => window.print()
  };
}

function moeda(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function dataBR(data) {
  if (!data) return "";
  return new Date(`${data}T12:00:00`).toLocaleDateString("pt-BR");
}

function normalizar(valor) {
  return String(valor || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function App() {
  const [tela, setTela] = useState("painel");
  const [tema, setTema] = useState(localStorage.getItem("tema") || "claro");
  const [eventos, setEventos] = useState([]);
  const [estoque, setEstoque] = useState([]);
  const [fornecedores, setFornecedores] = useState([]);
  const [funcionarios, setFuncionarios] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [eventoAtivo, setEventoAtivo] = useState(null);
  const [busca, setBusca] = useState("");
  const [toast, setToast] = useState("");

  async function carregar() {
    const [ev, est, forn, funcs, temps, dash] = await Promise.all([
      api.listar("eventos"),
      api.listar("estoque"),
      api.listar("fornecedores"),
      api.listar("funcionarios"),
      api.listar("templates_evento"),
      api.dashboard()
    ]);
    setEventos(ev);
    setEstoque(est);
    setFornecedores(forn);
    setFuncionarios(funcs);
    setTemplates(temps);
    setDashboard(dash);
  }

  useEffect(() => {
    carregar();
  }, []);

  useEffect(() => {
    document.documentElement.dataset.tema = tema;
    localStorage.setItem("tema", tema);
  }, [tema]);

  async function abrirEvento(id) {
    const completo = await api.eventoCompleto(id);
    setEventoAtivo(completo);
    setTela("evento");
  }

  async function novoEvento(template) {
    const base = { ...telaInicialEvento };
    const kits = template ? JSON.parse(template.itens_json).map((item) => ({ ...item, materiais: [] })) : [];
    if (template) {
      base.tipo_evento = template.tipo_evento;
      base.nome_evento = template.nome;
      base.observacoes = template.descricao;
    }
    setEventoAtivo({ ...base, kits, checklist: [] });
    setTela("evento");
  }

  async function salvarEvento(dados) {
    const salvo = await api.salvarEventoCompleto(dados);
    setEventoAtivo(salvo);
    await carregar();
    setToast("Evento salvo com sucesso.");
  }

  async function removerRegistro(tabela, id) {
    if (!confirm("Deseja remover este cadastro?")) return;
    await api.remover(tabela, id);
    await carregar();
  }

  async function backup() {
    const res = await api.backup();
    setToast(`Backup criado: ${res.arquivo}`);
  }

  const eventosFiltrados = useMemo(() => {
    const q = normalizar(busca);
    if (!q) return eventos;
    return eventos.filter((e) => normalizar(`${e.nome_evento} ${e.cliente} ${e.telefone} ${e.whatsapp} ${e.tipo_evento} ${e.data_evento}`).includes(q));
  }, [eventos, busca]);

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">AC</div>
          <div>
            <strong>Agenda Criativa Flores</strong>
            <span>Gestão offline para floricultura</span>
          </div>
        </div>

        <nav>
          {[
            ["painel", "Painel"],
            ["agenda", "Agenda"],
            ["eventos", "Eventos"],
            ["estoque", "Estoque"],
            ["checklist", "Checklist"],
            ["historico", "Histórico"],
            ["relatorios", "Relatórios"],
            ["cadastros", "Cadastros"]
          ].map(([id, label]) => (
            <button key={id} className={tela === id ? "ativo" : ""} onClick={() => setTela(id)}>{label}</button>
          ))}
        </nav>

        <div className="sidebar-actions">
          <button className="primary" onClick={() => novoEvento()}>Novo evento</button>
          <button onClick={backup}>Backup local</button>
          <button onClick={() => setTema(tema === "claro" ? "escuro" : "claro")}>{tema === "claro" ? "Modo escuro" : "Modo claro"}</button>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div>
            <h1>{tituloTela(tela)}</h1>
            <p>Dados salvos localmente. O sistema funciona sem internet.</p>
          </div>
          <div className="searchbox">
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar cliente, telefone, evento ou data" />
          </div>
        </header>

        {tela === "painel" && <Painel dashboard={dashboard} abrirEvento={abrirEvento} estoque={estoque} />}
        {tela === "agenda" && <Agenda eventos={eventosFiltrados} abrirEvento={abrirEvento} />}
        {tela === "eventos" && <Eventos eventos={eventosFiltrados} abrirEvento={abrirEvento} novoEvento={novoEvento} duplicar={async (id) => { const ev = await api.duplicarEvento(id); await carregar(); abrirEvento(ev.id); }} templates={templates} />}
        {tela === "evento" && eventoAtivo && <EditorEvento eventoInicial={eventoAtivo} estoque={estoque} salvar={salvarEvento} voltar={() => setTela("eventos")} recarregar={carregar} />}
        {tela === "estoque" && <Estoque estoque={estoque} salvar={async (dados) => { await api.salvar("estoque", dados); await carregar(); }} remover={(id) => removerRegistro("estoque", id)} />}
        {tela === "checklist" && <Checklist eventos={eventosFiltrados} abrirEvento={abrirEvento} />}
        {tela === "historico" && <Historico eventos={eventosFiltrados} abrirEvento={abrirEvento} />}
        {tela === "relatorios" && <Relatorios />}
        {tela === "cadastros" && <Cadastros fornecedores={fornecedores} funcionarios={funcionarios} templates={templates} carregar={carregar} removerRegistro={removerRegistro} />}
      </section>

      {toast && <button className="toast" onClick={() => setToast("")}>{toast}</button>}
    </main>
  );
}

function tituloTela(tela) {
  return {
    painel: "Painel inicial",
    agenda: "Agenda inteligente",
    eventos: "Cadastro de eventos",
    evento: "Evento",
    estoque: "Controle de estoque",
    checklist: "Checklist do dia",
    historico: "Histórico completo",
    relatorios: "Relatórios",
    cadastros: "Fornecedores, funcionários e templates"
  }[tela] || "Agenda Criativa Flores";
}

function Painel({ dashboard, abrirEvento }) {
  if (!dashboard) return <div className="loading">Carregando painel...</div>;
  return (
    <div className="stack">
      <div className="metric-grid">
        <Metric label="Eventos no mês" value={dashboard.mesResumo.eventos} />
        <Metric label="Faturamento" value={moeda(dashboard.mesResumo.faturamento)} />
        <Metric label="Lucro estimado" value={moeda(dashboard.mesResumo.lucro)} />
        <Metric label="Estoque baixo" value={dashboard.estoqueBaixo.length} tone={dashboard.estoqueBaixo.length ? "danger" : "ok"} />
      </div>
      <div className="two-columns">
        <section className="panel">
          <h2>Eventos de hoje</h2>
          <ListaEventos eventos={dashboard.eventosHoje} abrirEvento={abrirEvento} vazio="Nenhum evento para hoje." />
        </section>
        <section className="panel">
          <h2>Próximos eventos</h2>
          <ListaEventos eventos={dashboard.proximos} abrirEvento={abrirEvento} vazio="Nenhum evento futuro cadastrado." />
        </section>
      </div>
      <section className="panel">
        <h2>Alertas de estoque baixo</h2>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Material</th><th>Categoria</th><th>Atual</th><th>Mínimo</th></tr></thead>
            <tbody>{dashboard.estoqueBaixo.map((i) => <tr key={i.id}><td>{i.nome}</td><td>{i.categoria}</td><td>{i.quantidade} {i.unidade}</td><td>{i.minimo} {i.unidade}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Metric({ label, value, tone }) {
  return <div className={`metric ${tone || ""}`}><span>{label}</span><strong>{value}</strong></div>;
}

function ListaEventos({ eventos, abrirEvento, vazio }) {
  if (!eventos.length) return <p className="muted">{vazio}</p>;
  return <div className="event-list">{eventos.map((ev) => <button key={ev.id} className="event-row" onClick={() => abrirEvento(ev.id)}><Status status={ev.status} /><strong>{ev.nome_evento}</strong><span>{dataBR(ev.data_evento)} às {ev.horario}</span><span>{ev.cliente}</span></button>)}</div>;
}

function Status({ status }) {
  return <span className={`status ${normalizar(status).replace(/\s/g, "-")}`}>{status}</span>;
}

function Agenda({ eventos, abrirEvento }) {
  const porData = eventos.reduce((acc, ev) => {
    acc[ev.data_evento] ||= [];
    acc[ev.data_evento].push(ev);
    return acc;
  }, {});
  return (
    <div className="calendar-grid">
      {Object.keys(porData).slice(0, 35).map((data) => (
        <section className="day" key={data}>
          <h3>{dataBR(data)}</h3>
          {porData[data].map((ev) => <button key={ev.id} className="calendar-event" onClick={() => abrirEvento(ev.id)}><Status status={ev.status} />{ev.horario} - {ev.nome_evento}</button>)}
        </section>
      ))}
      {!Object.keys(porData).length && <div className="empty">Nenhum evento encontrado.</div>}
    </div>
  );
}

function Eventos({ eventos, abrirEvento, novoEvento, duplicar, templates }) {
  return (
    <div className="stack">
      <div className="toolbar">
        <button className="primary" onClick={() => novoEvento()}>Cadastrar evento</button>
        {templates.map((template) => <button key={template.id} onClick={() => novoEvento(template)}>Usar template: {template.nome}</button>)}
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Evento</th><th>Cliente</th><th>Data</th><th>Status</th><th>Valor</th><th>Ações</th></tr></thead>
          <tbody>
            {eventos.map((ev) => (
              <tr key={ev.id}>
                <td><strong>{ev.nome_evento}</strong><br /><span>{ev.tipo_evento}</span></td>
                <td>{ev.cliente}<br /><span>{ev.whatsapp}</span></td>
                <td>{dataBR(ev.data_evento)}<br /><span>{ev.horario}</span></td>
                <td><Status status={ev.status} /></td>
                <td>{moeda(ev.valor_cobrado)}</td>
                <td className="row-actions"><button onClick={() => abrirEvento(ev.id)}>Abrir</button><button onClick={() => duplicar(ev.id)}>Duplicar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function EditorEvento({ eventoInicial, estoque, salvar, voltar, recarregar }) {
  const [evento, setEvento] = useState({ ...telaInicialEvento, ...eventoInicial });
  const [kits, setKits] = useState(eventoInicial.kits || []);
  const [explosao, setExplosao] = useState([]);

  async function atualizarExplosao(id = evento.id) {
    if (!id) return setExplosao(calcularExplosaoLocal(kits, estoque));
    setExplosao(await api.explosaoMateriais(id));
  }

  useEffect(() => {
    atualizarExplosao();
  }, [eventoInicial.id]);

  function setCampo(campo, valor) {
    setEvento((atual) => ({ ...atual, [campo]: valor }));
  }

  function adicionarKit() {
    setKits((lista) => [...lista, { nome: "Novo item", quantidade: 1, custo_individual: 0, tempo_minutos: 0, observacoes: "", materiais: [] }]);
  }

  function atualizarKit(index, campo, valor) {
    setKits((lista) => lista.map((kit, i) => i === index ? { ...kit, [campo]: valor } : kit));
  }

  function adicionarMaterial(index) {
    setKits((lista) => lista.map((kit, i) => i === index ? { ...kit, materiais: [...(kit.materiais || []), { nome_material: "Rosa vermelha", categoria: "flores", unidade: "un", quantidade_por_item: 1, custo_unitario: 0 }] } : kit));
  }

  function atualizarMaterial(kitIndex, matIndex, campo, valor) {
    setKits((lista) => lista.map((kit, i) => {
      if (i !== kitIndex) return kit;
      const materiais = (kit.materiais || []).map((mat, j) => {
        if (j !== matIndex) return mat;
        const novo = { ...mat, [campo]: valor };
        if (campo === "material_id") {
          const item = estoque.find((e) => e.id === Number(valor));
          if (item) Object.assign(novo, { material_id: item.id, nome_material: item.nome, categoria: item.categoria, unidade: item.unidade, custo_unitario: item.custo_unitario });
        }
        return novo;
      });
      return { ...kit, materiais };
    }));
  }

  async function salvarTudo() {
    const salvo = await salvar({ evento, kits });
    setEvento(salvo);
    setKits(salvo.kits || []);
    setExplosao(await api.explosaoMateriais(salvo.id));
  }

  async function baixarEstoque() {
    if (!evento.id) return;
    if (!confirm("Baixar automaticamente o estoque deste evento e marcar como entregue?")) return;
    await api.baixarEstoque(evento.id);
    await recarregar();
    setExplosao(await api.explosaoMateriais(evento.id));
  }

  return (
    <div className="stack">
      <div className="toolbar sticky">
        <button onClick={voltar}>Voltar</button>
        <button className="primary" onClick={salvarTudo}>Salvar evento</button>
        <button onClick={() => api.imprimir()}>Imprimir ordem de produção</button>
        <button onClick={baixarEstoque} disabled={!evento.id}>Baixar estoque</button>
      </div>

      <section className="panel">
        <h2>Dados do evento</h2>
        <div className="form-grid">
          <Input label="Nome do evento" value={evento.nome_evento} onChange={(v) => setCampo("nome_evento", v)} required />
          <Input label="Cliente" value={evento.cliente} onChange={(v) => setCampo("cliente", v)} required />
          <Input label="Telefone" value={evento.telefone} onChange={(v) => setCampo("telefone", v)} required />
          <Input label="WhatsApp" value={evento.whatsapp} onChange={(v) => setCampo("whatsapp", v)} required />
          <Input label="Endereço do evento" value={evento.endereco} onChange={(v) => setCampo("endereco", v)} required wide />
          <Input label="Data" type="date" value={evento.data_evento} onChange={(v) => setCampo("data_evento", v)} required />
          <Input label="Horário" type="time" value={evento.horario} onChange={(v) => setCampo("horario", v)} required />
          <Select label="Tipo do evento" value={evento.tipo_evento} onChange={(v) => setCampo("tipo_evento", v)} options={tiposEvento} />
          <Select label="Status" value={evento.status} onChange={(v) => setCampo("status", v)} options={statusEvento} />
          <Input label="Valor cobrado" type="number" value={evento.valor_cobrado} onChange={(v) => setCampo("valor_cobrado", Number(v))} />
          <Input label="Valor de custo" type="number" value={evento.valor_custo} onChange={(v) => setCampo("valor_custo", Number(v))} />
          <Input label="Observações" value={evento.observacoes} onChange={(v) => setCampo("observacoes", v)} wide />
          <Input label="Observações internas" value={evento.observacoes_internas} onChange={(v) => setCampo("observacoes_internas", v)} wide />
        </div>
      </section>

      <section className="panel">
        <div className="section-head"><h2>Kits e produção</h2><button onClick={adicionarKit}>Adicionar item</button></div>
        {kits.map((kit, kitIndex) => (
          <div className="kit-block" key={kitIndex}>
            <div className="kit-grid">
              <Input label="Nome do item" value={kit.nome} onChange={(v) => atualizarKit(kitIndex, "nome", v)} />
              <Input label="Quantidade" type="number" value={kit.quantidade} onChange={(v) => atualizarKit(kitIndex, "quantidade", Number(v))} />
              <Input label="Custo individual" type="number" value={kit.custo_individual} onChange={(v) => atualizarKit(kitIndex, "custo_individual", Number(v))} />
              <Input label="Tempo estimado (min)" type="number" value={kit.tempo_minutos} onChange={(v) => atualizarKit(kitIndex, "tempo_minutos", Number(v))} />
              <button className="danger-soft" onClick={() => setKits((lista) => lista.filter((_, i) => i !== kitIndex))}>Remover item</button>
            </div>
            <div className="materials">
              <div className="section-head compact"><strong>Composição de materiais</strong><button onClick={() => adicionarMaterial(kitIndex)}>Adicionar material</button></div>
              {(kit.materiais || []).map((mat, matIndex) => (
                <div className="material-row" key={matIndex}>
                  <label><span>Estoque</span><select value={mat.material_id || ""} onChange={(e) => atualizarMaterial(kitIndex, matIndex, "material_id", e.target.value)}><option value="">Manual</option>{estoque.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}</select></label>
                  <Input label="Material" value={mat.nome_material} onChange={(v) => atualizarMaterial(kitIndex, matIndex, "nome_material", v)} />
                  <Select label="Categoria" value={mat.categoria} onChange={(v) => atualizarMaterial(kitIndex, matIndex, "categoria", v)} options={categorias} />
                  <Input label="Unidade" value={mat.unidade} onChange={(v) => atualizarMaterial(kitIndex, matIndex, "unidade", v)} />
                  <Input label="Qtd. por item" type="number" value={mat.quantidade_por_item} onChange={(v) => atualizarMaterial(kitIndex, matIndex, "quantidade_por_item", Number(v))} />
                  <button onClick={() => setKits((lista) => lista.map((k, i) => i === kitIndex ? { ...k, materiais: k.materiais.filter((_, j) => j !== matIndex) } : k))}>Remover</button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section className="panel">
        <div className="section-head"><h2>Explosão de materiais</h2><button onClick={() => atualizarExplosao()}>Recalcular</button></div>
        <ExplosaoTable explosao={evento.id ? explosao : calcularExplosaoLocal(kits, estoque)} />
      </section>

      {evento.id && <ChecklistOperacional eventoId={evento.id} />}
    </div>
  );
}

function calcularExplosaoLocal(kits, estoque) {
  const mapa = new Map();
  kits.forEach((kit) => (kit.materiais || []).forEach((mat) => {
    const chave = mat.material_id || `${mat.nome_material}-${mat.unidade}`;
    const atual = mapa.get(chave) || { ...mat, necessario: 0, em_estoque: 0 };
    const item = estoque.find((e) => e.id === Number(mat.material_id));
    atual.necessario += Number(kit.quantidade || 0) * Number(mat.quantidade_por_item || 0);
    atual.em_estoque = item ? Number(item.quantidade) : 0;
    atual.minimo = item ? Number(item.minimo) : 0;
    mapa.set(chave, atual);
  }));
  return [...mapa.values()].map((item) => ({ ...item, faltando: Math.max(0, item.necessario - item.em_estoque), status: item.em_estoque >= item.necessario ? "em estoque" : "faltando" }));
}

function ExplosaoTable({ explosao }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Material</th><th>Categoria</th><th>Necessário</th><th>Em estoque</th><th>Faltando</th><th>Status</th></tr></thead>
        <tbody>
          {explosao.map((item, index) => (
            <tr key={index} className={item.faltando > 0 ? "linha-alerta" : ""}>
              <td>{item.nome_material}</td><td>{item.categoria}</td><td>{item.necessario} {item.unidade}</td><td>{item.em_estoque} {item.unidade}</td><td>{item.faltando} {item.unidade}</td><td>{item.status}</td>
            </tr>
          ))}
          {!explosao.length && <tr><td colSpan="6">Cadastre kits e materiais para calcular automaticamente.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function ChecklistOperacional({ eventoId }) {
  const [evento, setEvento] = useState(null);
  async function carregar() {
    setEvento(await api.eventoCompleto(eventoId));
  }
  useEffect(() => { carregar(); }, [eventoId]);
  async function marcar(item) {
    await api.salvar("checklist", { ...item, concluido: item.concluido ? 0 : 1 });
    carregar();
  }
  if (!evento) return null;
  const grupos = evento.checklist.reduce((acc, item) => {
    acc[item.grupo] ||= [];
    acc[item.grupo].push(item);
    return acc;
  }, {});
  return (
    <section className="panel print-area">
      <div className="section-head"><h2>Checklist operacional</h2><button onClick={() => api.imprimir()}>Imprimir checklist</button></div>
      <div className="check-grid">
        {Object.entries(grupos).map(([grupo, itens]) => (
          <div key={grupo} className="check-group">
            <h3>{grupo}</h3>
            {itens.map((item) => <button key={item.id} className={item.concluido ? "check done" : "check"} onClick={() => marcar(item)}>{item.concluido ? "Concluído" : "Pendente"}<strong>{item.texto}</strong></button>)}
          </div>
        ))}
      </div>
    </section>
  );
}

function Estoque({ estoque, salvar, remover }) {
  const [form, setForm] = useState({ nome: "", categoria: "flores", unidade: "un", quantidade: 0, minimo: 0, custo_unitario: 0, fornecedor: "", observacoes: "" });
  async function enviar() {
    await salvar(form);
    setForm({ nome: "", categoria: "flores", unidade: "un", quantidade: 0, minimo: 0, custo_unitario: 0, fornecedor: "", observacoes: "" });
  }
  return (
    <div className="stack">
      <section className="panel">
        <h2>Cadastro de material</h2>
        <div className="form-grid">
          <Input label="Nome" value={form.nome} onChange={(v) => setForm({ ...form, nome: v })} />
          <Select label="Categoria" value={form.categoria} onChange={(v) => setForm({ ...form, categoria: v })} options={categorias} />
          <Input label="Unidade" value={form.unidade} onChange={(v) => setForm({ ...form, unidade: v })} />
          <Input label="Quantidade" type="number" value={form.quantidade} onChange={(v) => setForm({ ...form, quantidade: Number(v) })} />
          <Input label="Estoque mínimo" type="number" value={form.minimo} onChange={(v) => setForm({ ...form, minimo: Number(v) })} />
          <Input label="Custo unitário" type="number" value={form.custo_unitario} onChange={(v) => setForm({ ...form, custo_unitario: Number(v) })} />
          <Input label="Fornecedor" value={form.fornecedor} onChange={(v) => setForm({ ...form, fornecedor: v })} />
          <button className="primary align-end" onClick={enviar}>Salvar material</button>
        </div>
      </section>
      <section className="panel">
        <h2>Estoque integrado</h2>
        <div className="table-wrap"><table><thead><tr><th>Material</th><th>Categoria</th><th>Quantidade</th><th>Mínimo</th><th>Custo</th><th>Ações</th></tr></thead><tbody>{estoque.map((item) => <tr key={item.id} className={Number(item.quantidade) <= Number(item.minimo) ? "linha-alerta" : ""}><td>{item.nome}</td><td>{item.categoria}</td><td>{item.quantidade} {item.unidade}</td><td>{item.minimo} {item.unidade}</td><td>{moeda(item.custo_unitario)}</td><td className="row-actions"><button onClick={() => setForm(item)}>Editar</button><button onClick={() => remover(item.id)}>Remover</button></td></tr>)}</tbody></table></div>
      </section>
    </div>
  );
}

function Checklist({ eventos, abrirEvento }) {
  return <div className="stack"><section className="panel"><h2>Escolha o evento do dia</h2><ListaEventos eventos={eventos} abrirEvento={abrirEvento} vazio="Nenhum evento encontrado." /></section></div>;
}

function Historico({ eventos, abrirEvento }) {
  const total = eventos.reduce((s, e) => s + Number(e.valor_cobrado || 0), 0);
  const lucro = eventos.reduce((s, e) => s + Number(e.valor_cobrado || 0) - Number(e.valor_custo || 0), 0);
  return <div className="stack"><div className="metric-grid"><Metric label="Eventos encontrados" value={eventos.length} /><Metric label="Valor cobrado" value={moeda(total)} /><Metric label="Lucro estimado" value={moeda(lucro)} /></div><Eventos eventos={eventos} abrirEvento={abrirEvento} novoEvento={() => {}} duplicar={() => {}} templates={[]} /></div>;
}

function Relatorios() {
  const [mes, setMes] = useState(new Date().toISOString().slice(0, 7));
  const [dados, setDados] = useState(null);
  async function gerar() {
    setDados(await api.relatorios({ mes }));
  }
  useEffect(() => { gerar(); }, []);
  async function exportar() {
    if (!dados) return;
    await api.exportarCsv("relatorio-agenda-criativa", [
      ...dados.eventos,
      ...dados.materiais.map((m) => ({ tipo_linha: "material", ...m })),
      ...dados.clientes.map((c) => ({ tipo_linha: "cliente", ...c }))
    ]);
  }
  return (
    <div className="stack">
      <div className="toolbar"><Input label="Mês" type="month" value={mes} onChange={setMes} /><button className="primary" onClick={gerar}>Gerar relatório</button><button onClick={exportar}>Exportar Excel</button><button onClick={() => api.imprimir()}>Exportar PDF / imprimir</button></div>
      {dados && <>
        <div className="metric-grid"><Metric label="Eventos" value={dados.resumo.eventos} /><Metric label="Faturamento" value={moeda(dados.resumo.faturamento)} /><Metric label="Custo" value={moeda(dados.resumo.custo)} /><Metric label="Lucro estimado" value={moeda(dados.resumo.lucro)} /></div>
        <div className="two-columns">
          <section className="panel"><h2>Materiais mais usados</h2><SimpleTable rows={dados.materiais} /></section>
          <section className="panel"><h2>Clientes recorrentes</h2><SimpleTable rows={dados.clientes} /></section>
        </div>
        <section className="panel"><h2>Eventos do mês</h2><ListaEventos eventos={dados.eventos} abrirEvento={() => {}} vazio="Sem eventos no mês." /></section>
      </>}
    </div>
  );
}

function SimpleTable({ rows }) {
  if (!rows.length) return <p className="muted">Sem dados.</p>;
  const headers = Object.keys(rows[0]);
  return <div className="table-wrap"><table><thead><tr>{headers.map((h) => <th key={h}>{h.replaceAll("_", " ")}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i}>{headers.map((h) => <td key={h}>{row[h]}</td>)}</tr>)}</tbody></table></div>;
}

function Cadastros({ fornecedores, funcionarios, templates, carregar, removerRegistro }) {
  return (
    <div className="stack">
      <CadastroSimples titulo="Fornecedores" tabela="fornecedores" campos={["nome", "telefone", "whatsapp", "email", "categoria", "observacoes"]} dados={fornecedores} carregar={carregar} removerRegistro={removerRegistro} />
      <CadastroSimples titulo="Funcionários" tabela="funcionarios" campos={["nome", "cargo", "telefone", "whatsapp", "observacoes"]} dados={funcionarios} carregar={carregar} removerRegistro={removerRegistro} />
      <section className="panel"><h2>Templates prontos de eventos</h2><SimpleTable rows={templates.map((t) => ({ nome: t.nome, tipo: t.tipo_evento, descricao: t.descricao }))} /></section>
    </div>
  );
}

function CadastroSimples({ titulo, tabela, campos, dados, carregar, removerRegistro }) {
  const [form, setForm] = useState(Object.fromEntries(campos.map((c) => [c, ""])));
  async function salvar() {
    await api.salvar(tabela, form);
    setForm(Object.fromEntries(campos.map((c) => [c, ""])));
    carregar();
  }
  return (
    <section className="panel">
      <h2>{titulo}</h2>
      <div className="form-grid">{campos.map((campo) => <Input key={campo} label={campo.replaceAll("_", " ")} value={form[campo] || ""} onChange={(v) => setForm({ ...form, [campo]: v })} />)}<button className="primary align-end" onClick={salvar}>Salvar</button></div>
      <div className="table-wrap"><table><tbody>{dados.map((item) => <tr key={item.id}><td><strong>{item.nome}</strong></td><td>{item.telefone || item.cargo}</td><td className="row-actions"><button onClick={() => setForm(item)}>Editar</button><button onClick={() => removerRegistro(tabela, item.id)}>Remover</button></td></tr>)}</tbody></table></div>
    </section>
  );
}

function Input({ label, value, onChange, type = "text", wide, required }) {
  return <label className={wide ? "wide" : ""}><span>{label}{required ? " *" : ""}</span><input type={type} value={value ?? ""} onChange={(e) => onChange(e.target.value)} /></label>;
}

function Select({ label, value, onChange, options }) {
  return <label><span>{label}</span><select value={value || options[0]} onChange={(e) => onChange(e.target.value)}>{options.map((op) => <option key={op} value={op}>{op}</option>)}</select></label>;
}

createRoot(document.getElementById("root")).render(<App />);
