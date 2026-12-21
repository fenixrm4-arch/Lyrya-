let DB = { erros: [], ftd: [], checklists: {} };

function escapeHTML(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizarTexto(valor) {
  return String(valor ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function contemTermoExato(texto, termo) {
  const t = normalizarTexto(texto);
  const k = normalizarTexto(termo);
  if (!t || !k) return false;
  const tokens = t.split(/[^a-z0-9_-]+/).filter(Boolean);
  return tokens.includes(k);
}

function atualizarStatusConexao() {
  const dot = document.getElementById("status-dot");
  const badge = document.getElementById("status-badge");
  const online = navigator.onLine;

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
  tabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      tabs.forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-selected", "false");
      });
      document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");
      const panel = document.getElementById("tab-" + btn.dataset.tab);
      if (panel) panel.classList.add("active");
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });
}

async function carregarDados() {
  try {
    const res = await fetch("./dados.json", { cache: "no-store" });
    if (!res.ok) throw new Error("Falha ao ler dados.json");
    const data = await res.json();

    DB = {
      erros: Array.isArray(data?.erros) ? data.erros : [],
      ftd: Array.isArray(data?.ftd) ? data.ftd : [],
      checklists: data?.checklists && typeof data.checklists === "object" ? data.checklists : {},
    };
  } catch (_) {
    const msgErro = `<div class="card"><p class="hint">Não foi possível carregar a base local (dados.json). Verifique se o arquivo está na raiz do repositório.</p></div>`;
    const listaErros = document.getElementById("lista-erros");
    const listaFtd = document.getElementById("lista-ftd");
    const listaChecklist = document.getElementById("lista-checklist");
    if (listaErros) listaErros.innerHTML = msgErro;
    if (listaFtd) listaFtd.innerHTML = msgErro;
    if (listaChecklist) listaChecklist.innerHTML = msgErro;
  }
}

function configurarEventosFixos() {
  const selectMarca = document.getElementById("select-marca");
  const selectModelo = document.getElementById("select-modelo");
  const inputCodigo = document.getElementById("input-codigo");
  const inputFtd = document.getElementById("input-ftd-busca");
  const selectChecklist = document.getElementById("select-checklist-tipo");
  const btnReset = document.getElementById("btn-reset-checklist");

  selectMarca?.addEventListener("change", () => {
    atualizarModelos();
    renderizarErros();
  });
  selectModelo?.addEventListener("change", renderizarErros);
  inputCodigo?.addEventListener("input", renderizarErros);
  inputFtd?.addEventListener("input", renderizarFTD);
  selectChecklist?.addEventListener("change", renderizarChecklist);

  btnReset?.addEventListener("click", () => {
    const tipo = selectChecklist?.value;
    if (!tipo) return;
    localStorage.removeItem("lyrya_v1_chk_" + tipo);
    renderizarChecklist();
  });
}

function atualizarModelos() {
  const selectMarca = document.getElementById("select-marca");
  const selectModelo = document.getElementById("select-modelo");
  if (!selectMarca || !selectModelo) return;

  const marcaSelecionada = selectMarca.value;
  const modeloAnterior = selectModelo.value;

  selectModelo.innerHTML = `<option value="">Todos os modelos</option>`;
  const modelos = [
    ...new Set(
      DB.erros
        .filter((e) => !marcaSelecionada || e.marca === marcaSelecionada)
        .map((e) => e.modelo)
        .filter(Boolean)
    ),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));

  modelos.forEach((mod) => {
    const opt = document.createElement("option");
    opt.value = mod;
    opt.textContent = mod;
    selectModelo.appendChild(opt);
  });

  if (modelos.includes(modeloAnterior)) {
    selectModelo.value = modeloAnterior;
  }
}

function preencherFiltros() {
  const selectMarca = document.getElementById("select-marca");
  if (!selectMarca) return;

  const valorAtual = selectMarca.value;
  selectMarca.innerHTML = `<option value="">Todas as marcas</option>`;

  const marcas = [...new Set(DB.erros.map((e) => e.marca).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "pt-BR")
  );

  marcas.forEach((m) => {
    const opt = document.createElement("option");
    opt.value = m;
    opt.textContent = m;
    selectMarca.appendChild(opt);
  });

  if (marcas.includes(valorAtual)) {
    selectMarca.value = valorAtual;
  }

  atualizarModelos();
}

function renderizarErros() {
  const container = document.getElementById("lista-erros");
  if (!container) return;

  const marca = document.getElementById("select-marca")?.value || "";
  const modelo = document.getElementById("select-modelo")?.value || "";
  const codigo = normalizarTexto(document.getElementById("input-codigo")?.value || "");

  const filtrados = DB.erros.filter((e) => {
    if (marca && e.marca !== marca) return false;
    if (modelo && e.modelo !== modelo) return false;
    if (codigo) {
      const matchCod = normalizarTexto(e.codigo).includes(codigo);
      const matchDesc = normalizarTexto(e.descricao).includes(codigo);
      if (!matchCod && !matchDesc) return false;
    }
    return true;
  });

  if (!filtrados.length) {
    container.innerHTML = `<div class="card"><p class="hint">Nenhum código específico encontrado para esse filtro.</p></div>`;
    return;
  }

  container.innerHTML = filtrados
    .map((e) => {
      const acoes = Array.isArray(e.acoes) ? e.acoes : [];
      return `
        <div class="card error-item">
          <div class="error-header">
            <span class="code-pill">${escapeHTML(e.codigo)}</span>
            <span class="meta">${escapeHTML(e.marca)} • ${escapeHTML(e.modelo)}</span>
          </div>
          <h3>${escapeHTML(e.descricao)}</h3>
          <p class="meta" style="margin-top:6px;">Causa provável: ${escapeHTML(e.causa)}</p>
          <ol class="steps">${acoes.map((a) => `<li>${escapeHTML(a)}</li>`).join("")}</ol>
        </div>`;
    })
    .join("");
}

function renderizarFTD() {
  const container = document.getElementById("lista-ftd");
  if (!container) return;

  const busca = normalizarTexto(document.getElementById("input-ftd-busca")?.value || "");
  const filtrados = DB.ftd.filter(
    (f) =>
      !busca ||
      normalizarTexto(f.marca).includes(busca) ||
      normalizarTexto(f.modelo).includes(busca) ||
      normalizarTexto(f.gas).includes(busca) ||
      normalizarTexto(f.tipo).includes(busca)
  );

  if (!filtrados.length) {
    container.innerHTML = `<div class="card"><p class="hint">Nenhuma ficha encontrada para essa pesquisa.</p></div>`;
    return;
  }

  container.innerHTML = filtrados
    .map(
      (f) => `
      <div class="card">
        <div class="error-header">
          <strong>${escapeHTML(f.marca)} — ${escapeHTML(f.modelo)}</strong>
          <span class="code-pill">${escapeHTML(f.gas)}</span>
        </div>
        <p class="meta">Tipo: ${escapeHTML(f.tipo)} • Capacidade: ${escapeHTML(f.capacidade)}</p>
        <p style="font-size:13px; margin-top:8px;"><strong>Pressão / Referência:</strong> ${escapeHTML(f.referencia)}</p>
        <p style="font-size:13px; margin-top:6px;"><strong>Notas de Campo:</strong> ${escapeHTML(f.notas)}</p>
      </div>`
    )
    .join("");
}

function renderizarChecklist() {
  const tipo = document.getElementById("select-checklist-tipo")?.value || "";
  const container = document.getElementById("lista-checklist");
  const bar = document.getElementById("checklist-progress-bar");
  const text = document.getElementById("checklist-progress-text");
  if (!container) return;

  const itens = Array.isArray(DB.checklists[tipo]) ? DB.checklists[tipo] : [];
  if (!itens.length) {
    container.innerHTML = `<div class="card"><p class="hint">Nenhum item de checklist cadastrado para este tipo.</p></div>`;
    if (bar) bar.style.width = "0%";
    if (text) text.textContent = "0% concluído (0/0)";
    return;
  }

  const chaveStorage = "lyrya_v1_chk_" + tipo;
  let salvos = {};
  try {
    salvos = JSON.parse(localStorage.getItem(chaveStorage) || "{}");
  } catch (_) {
    salvos = {};
  }

  container.innerHTML = itens
    .map((texto, idx) => {
      const done = Boolean(salvos[idx]);
      return `
        <label class="check-row ${done ? "done" : ""}">
          <input type="checkbox" data-idx="${idx}" ${done ? "checked" : ""} />
          <span>${escapeHTML(texto)}</span>
        </label>`;
    })
    .join("");

  const atualizarProgresso = () => {
    const feitos = itens.filter((_, idx) => Boolean(salvos[idx])).length;
    const pct = Math.round((feitos / itens.length) * 100);
    if (bar) bar.style.width = pct + "%";
    if (text) text.textContent = `${pct}% concluído (${feitos}/${itens.length})`;
  };

  container.querySelectorAll("input[type='checkbox']").forEach((chk) => {
    chk.addEventListener("change", () => {
      salvos[chk.dataset.idx] = chk.checked;
      localStorage.setItem(chaveStorage, JSON.stringify(salvos));
      chk.closest(".check-row")?.classList.toggle("done", chk.checked);
      atualizarProgresso();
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

  function addMsg(texto, autor) {
    const div = document.createElement("div");
    div.className = "msg " + autor;
    div.textContent = texto;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  addMsg(
    "Olá! Eu sou a LYRYA. Posso consultar os códigos e as fichas que estão disponíveis nesta versão. Envie a marca e o código do equipamento.",
    "lyrya"
  );

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const texto = input.value.trim();
    if (!texto) return;
    addMsg(texto, "user");
    input.value = "";

    const q = normalizarTexto(texto);
    const matches = DB.erros.filter((item) => {
      const cod = normalizarTexto(item.codigo);
      const marca = normalizarTexto(item.marca);
      const modelo = normalizarTexto(item.modelo);
      const hasCod = cod && contemTermoExato(q, cod);
      const hasMarca = marca && q.includes(marca);
      const hasModelo = modelo && q.includes(modelo);
      const totalCod = DB.erros.filter((x) => normalizarTexto(x.codigo) === cod).length;
      return hasCod && (hasMarca || hasModelo || totalCod === 1);
    });

    if (matches.length === 1) {
      const erro = matches[0];
      const primeiroPasso = Array.isArray(erro.acoes) && erro.acoes[0] ? erro.acoes[0] : "Consulte o manual do fabricante.";
      addMsg(
        `[${erro.marca} - ${erro.modelo}] Código ${erro.codigo}: ${erro.descricao}. Causa provável: ${erro.causa}. Primeiro passo: ${primeiroPasso}`,
        "lyrya"
      );
    } else if (matches.length > 1) {
      const resumo = matches.slice(0, 4).map((m) => `${m.marca} ${m.modelo} (${m.codigo})`).join("; ");
      addMsg(`Encontrei mais de um equipamento para esse código: ${resumo}. Informe a marca ou modelo exato.`, "lyrya");
    } else if (q.includes("checklist")) {
      addMsg("Use a aba Checklist na barra de navegação para acompanhar o procedimento item por item.", "lyrya");
    } else {
      addMsg(
        "Ainda não encontrei essa informação na base local. Informe fabricante e código exato ou consulte as abas Códigos de erro e Fichas técnicas.",
        "lyrya"
      );
    }
  });
}

document.addEventListener("DOMContentLoaded", init);
