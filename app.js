let DB = { erros: [], ftd: [], checklists: {} };
let ERRO_BASE = "";

function escapeHTML(valor) {
  return String(valor ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
}

function normalizarTexto(valor) {
  return String(valor ?? "").toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").trim();
}

function termosDaBusca(valor) {
  return normalizarTexto(valor).split(/[^a-z0-9_-]+/).filter(Boolean);
}

function correspondeBusca(campos, consulta) {
  const termos = termosDaBusca(consulta);
  if (!termos.length) return true;
  const texto = normalizarTexto(campos.filter(Boolean).join(" "));
  return termos.every((termo) => texto.includes(termo));
}

function lerStorage(chave, padrao = {}) {
  try {
    const valor = localStorage.getItem(chave);
    return valor ? JSON.parse(valor) : padrao;
  } catch (_) {
    return padrao;
  }
}

function gravarStorage(chave, valor) {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
    return true;
  } catch (_) {
    return false;
  }
}

function atualizarStatusConexao() {
  const online = navigator.onLine;
  const dot = document.getElementById("status-dot");
  const badge = document.getElementById("status-badge");
  if (dot) {
    dot.classList.toggle("online", online);
    dot.classList.toggle("offline", !online);
  }
  if (badge) {
    badge.textContent = online ? "Online" : "Offline";
    badge.classList.toggle("online", online);
    badge.classList.toggle("offline", !online);
  }
}

async function init() {
  atualizarStatusConexao();
  window.addEventListener("online", atualizarStatusConexao);
  window.addEventListener("offline", atualizarStatusConexao);
  registrarServiceWorker();
  configurarAbas();
  configurarEventosFixos();
  await carregarDados();
  preencherFiltros();
  renderizarErros();
  renderizarFTD();
  renderizarChecklist();
  iniciarChat();
}

function registrarServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

function configurarAbas() {
  const tabs = document.querySelectorAll(".tab");
  tabs.forEach((btn) => btn.addEventListener("click", () => {
    tabs.forEach((b) => {
      b.classList.toggle("active", b === btn);
      b.setAttribute("aria-selected", String(b === btn));
    });
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
    document.getElementById("tab-" + btn.dataset.tab)?.classList.add("active");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }));
}

async function carregarDados() {
  const alvos = ["lista-erros", "lista-ftd", "lista-checklist"];
  try {
    const resposta = await fetch("./dados.json", { cache: "no-store" });
    if (!resposta.ok) throw new Error("HTTP " + resposta.status);
    const dados = await resposta.json();
    if (!dados || typeof dados !== "object") throw new Error("Formato inválido");
    DB = {
      erros: Array.isArray(dados.erros) ? dados.erros : [],
      ftd: Array.isArray(dados.ftd) ? dados.ftd : [],
      checklists: dados.checklists && typeof dados.checklists === "object" ? dados.checklists : {}
    };
    ERRO_BASE = "";
  } catch (_) {
    ERRO_BASE = "Não foi possível carregar dados.json. Confira se o arquivo está na raiz do repositório e se o JSON está válido.";
    alvos.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = '<div class="card"><p class="hint">' + escapeHTML(ERRO_BASE) + "</p></div>";
    });
  }
}

function configurarEventosFixos() {
  document.getElementById("select-marca")?.addEventListener("change", () => {
    atualizarModelos();
    renderizarErros();
  });
  document.getElementById("select-modelo")?.addEventListener("change", renderizarErros);
  document.getElementById("input-codigo")?.addEventListener("input", renderizarErros);
  document.getElementById("input-ftd-busca")?.addEventListener("input", renderizarFTD);
  document.getElementById("select-checklist-tipo")?.addEventListener("change", renderizarChecklist);
  document.getElementById("btn-reset-checklist")?.addEventListener("click", () => {
    const tipo = document.getElementById("select-checklist-tipo")?.value;
    if (!tipo) return;
    try { localStorage.removeItem("lyrya_v1_chk_" + tipo); } catch (_) {}
    renderizarChecklist();
  });
}

function preencherSelect(select, primeiroTexto, valores) {
  if (!select) return;
  const anterior = select.value;
  select.replaceChildren(new Option(primeiroTexto, ""));
  valores.forEach((valor) => select.add(new Option(valor, valor)));
  if (valores.includes(anterior)) select.value = anterior;
}

function atualizarModelos() {
  const marca = document.getElementById("select-marca")?.value || "";
  const modelos = [...new Set(DB.erros
    .filter((e) => !marca || e.marca === marca)
    .map((e) => e.modelo).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  preencherSelect(document.getElementById("select-modelo"), "Todos os modelos", modelos);
}

function preencherFiltros() {
  const marcas = [...new Set(DB.erros.map((e) => e.marca).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  preencherSelect(document.getElementById("select-marca"), "Todas as marcas", marcas);
  atualizarModelos();
}

function renderizarErros() {
  const container = document.getElementById("lista-erros");
  if (!container || ERRO_BASE) return;
  const marca = document.getElementById("select-marca")?.value || "";
  const modelo = document.getElementById("select-modelo")?.value || "";
  const busca = document.getElementById("input-codigo")?.value || "";
  const filtrados = DB.erros.filter((e) =>
    (!marca || e.marca === marca) &&
    (!modelo || e.modelo === modelo) &&
    correspondeBusca([e.codigo, e.descricao, e.causa, e.marca, e.modelo,
      ...(Array.isArray(e.acoes) ? e.acoes : [])], busca)
  );

  if (!filtrados.length) {
    container.innerHTML = '<div class="card"><p class="hint">Nenhum resultado. Tente pesquisar por código, marca, modelo, causa ou procedimento.</p></div>';
    return;
  }

  container.innerHTML = filtrados.map((e) => {
    const acoes = Array.isArray(e.acoes) ? e.acoes : [];
    return '<article class="card error-item"><div class="error-header">' +
      '<span class="code-pill">' + escapeHTML(e.codigo) + '</span>' +
      '<span class="meta">' + escapeHTML(e.marca) + " • " + escapeHTML(e.modelo) + '</span></div>' +
      "<h3>" + escapeHTML(e.descricao) + "</h3>" +
      '<p class="meta" style="margin-top:6px;">Causa provável: ' + escapeHTML(e.causa) + "</p>" +
      (acoes.length ? '<ol class="steps">' + acoes.map((a) => "<li>" + escapeHTML(a) + "</li>").join("") + "</ol>" : "") +
      "</article>";
  }).join("");
}

function renderizarFTD() {
  const container = document.getElementById("lista-ftd");
  if (!container || ERRO_BASE) return;
  const busca = document.getElementById("input-ftd-busca")?.value || "";
  const filtrados = DB.ftd.filter((f) => correspondeBusca([
    f.marca, f.modelo, f.gas, f.tipo, f.capacidade, f.referencia, f.notas
  ], busca));

  if (!filtrados.length) {
    container.innerHTML = '<div class="card"><p class="hint">Nenhuma ficha encontrada. Pesquise por marca, modelo, gás, capacidade ou característica.</p></div>';
    return;
  }

  container.innerHTML = filtrados.map((f) =>
    '<article class="card"><div class="error-header"><strong>' +
    escapeHTML(f.marca) + " — " + escapeHTML(f.modelo) + '</strong><span class="code-pill">' +
    escapeHTML(f.gas) + "</span></div>" +
    '<p class="meta">Tipo: ' + escapeHTML(f.tipo) + " • Capacidade: " + escapeHTML(f.capacidade) + "</p>" +
    '<p style="font-size:13px;margin-top:8px;"><strong>Pressão / Referência:</strong> ' + escapeHTML(f.referencia) + "</p>" +
    '<p style="font-size:13px;margin-top:6px;"><strong>Notas de campo:</strong> ' + escapeHTML(f.notas) + "</p></article>"
  ).join("");
}

function renderizarChecklist() {
  const tipo = document.getElementById("select-checklist-tipo")?.value || "";
  const container = document.getElementById("lista-checklist");
  const bar = document.getElementById("checklist-progress-bar");
  const textoProgresso = document.getElementById("checklist-progress-text");
  if (!container || ERRO_BASE) return;

  const itens = Array.isArray(DB.checklists[tipo]) ? DB.checklists[tipo] : [];
  if (!itens.length) {
    container.innerHTML = '<div class="card"><p class="hint">Nenhum item cadastrado para este procedimento.</p></div>';
    if (bar) bar.style.width = "0%";
    if (textoProgresso) textoProgresso.textContent = "0% concluído (0/0)";
    return;
  }

  const chave = "lyrya_v1_chk_" + tipo;
  const salvos = lerStorage(chave, {});
  container.innerHTML = itens.map((item, indice) => {
    const concluido = Boolean(salvos[indice]);
    return '<label class="check-row ' + (concluido ? "done" : "") + '">' +
      '<input type="checkbox" data-idx="' + indice + '" ' + (concluido ? "checked" : "") + " />" +
      "<span>" + escapeHTML(item) + "</span></label>";
  }).join("");

  const atualizarProgresso = () => {
    const feitos = itens.filter((_, i) => Boolean(salvos[i])).length;
    const percentual = Math.round(feitos / itens.length * 100);
    if (bar) bar.style.width = percentual + "%";
    if (textoProgresso) textoProgresso.textContent = percentual + "% concluído (" + feitos + "/" + itens.length + ")";
  };

  container.querySelectorAll('input[type="checkbox"]').forEach((check) => {
    check.addEventListener("change", () => {
      salvos[check.dataset.idx] = check.checked;
      const salvo = gravarStorage(chave, salvos);
      check.closest(".check-row")?.classList.toggle("done", check.checked);
      atualizarProgresso();
      if (!salvo && textoProgresso) textoProgresso.textContent += " • não foi possível salvar neste aparelho";
    });
  });
  atualizarProgresso();
}

function iniciarChat() {
  const box = document.getElementById("chat-messages");
  const form = document.getElementById("chat-form");
  const input = document.getElementById("chat-input");
  if (!box || !form || !input || form.dataset.bound === "true") return;
  form.dataset.bound = "true";

  const addMsg = (mensagem, autor) => {
    const div = document.createElement("div");
    div.className = "msg " + autor;
    div.textContent = mensagem;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  };

  addMsg("Olá! Sou a LYRYA. Posso pesquisar nos códigos de erro e fichas técnicas cadastrados nesta versão. Informe o que sabe sobre o equipamento.", "lyrya");

  form.addEventListener("submit", (evento) => {
    evento.preventDefault();
    const pergunta = input.value.trim();
    if (!pergunta) return;
    addMsg(pergunta, "user");
    input.value = "";

    if (ERRO_BASE) {
      addMsg(ERRO_BASE, "lyrya");
      return;
    }

    const erros = DB.erros.filter((e) => correspondeBusca([
      e.codigo, e.marca, e.modelo, e.descricao, e.causa,
      ...(Array.isArray(e.acoes) ? e.acoes : [])
    ], pergunta));
    const fichas = DB.ftd.filter((f) => correspondeBusca([
      f.marca, f.modelo, f.gas, f.tipo, f.capacidade, f.referencia, f.notas
    ], pergunta));

    if (erros.length === 1) {
      const e = erros[0];
      const passos = Array.isArray(e.acoes) ? e.acoes.map((a, i) => (i + 1) + ". " + a).join(" ") : "";
      addMsg("Encontrei: " + e.marca + " — " + e.modelo + ", código " + e.codigo +
        ". " + e.descricao + ". Causa provável: " + e.causa + ". Verificações cadastradas: " +
        (passos || "consulte o manual específico do equipamento.") +
        " Confirme o modelo e siga os procedimentos de segurança do fabricante.", "lyrya");
    } else if (erros.length > 1) {
      addMsg("Encontrei " + erros.length + " registros relacionados. Refine com a marca, o modelo ou o código. " +
        erros.slice(0, 5).map((e) => e.marca + " " + e.modelo + " (" + e.codigo + ")").join("; "), "lyrya");
    } else if (fichas.length === 1) {
      const f = fichas[0];
      addMsg("Ficha encontrada: " + f.marca + " — " + f.modelo + ". Tipo: " + f.tipo +
        ". Capacidade: " + f.capacidade + ". Fluido: " + f.gas +
        ". Referência: " + f.referencia + ". Nota: " + f.notas, "lyrya");
    } else if (fichas.length > 1) {
      addMsg("Encontrei " + fichas.length + " fichas relacionadas. Informe a marca ou o modelo para restringir a consulta.", "lyrya");
    } else if (termosDaBusca(pergunta).includes("checklist")) {
      addMsg("Abra a aba Checklist na navegação inferior e escolha o procedimento desejado.", "lyrya");
    } else {
      addMsg("Não encontrei correspondência na base cadastrada. Tente informar código, fabricante, modelo, tipo de equipamento ou fluido. Esta versão consulta apenas os dados locais; não substitui o manual do fabricante nem um diagnóstico presencial.", "lyrya");
    }
  });
}

document.addEventListener("DOMContentLoaded", init);
