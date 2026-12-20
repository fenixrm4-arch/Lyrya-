let DB = { erros: [], ftd: [], checklists: {} };

async function init() {
  registrarServiceWorker();
  configurarAbas();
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
    DB = await res.json();
  } catch (err) {
    const lista = document.getElementById("lista-erros");
    if (lista) lista.innerHTML =
      `<div class="card"><p class="hint">Não foi possível carregar a base local (dados.json). Verifique se o arquivo está na raiz do repositório.</p></div>`;
  }
}

function preencherFiltros() {
  const selectMarca = document.getElementById("select-marca");
  const selectModelo = document.getElementById("select-modelo");
  const inputCodigo = document.getElementById("input-codigo");

  const marcas = [...new Set(DB.erros.map((e) => e.marca))].sort();
  marcas.forEach((m) => {
    const opt = document.createElement("option");
    opt.value = m;
    opt.textContent = m;
    selectMarca.appendChild(opt);
  });

  function atualizarModelos() {
    const m = selectMarca.value;
    selectModelo.innerHTML = `<option value="">Todos os modelos</option>`;
    const modelos = [
      ...new Set(DB.erros.filter((e) => !m || e.marca === m).map((e) => e.modelo)),
    ].sort();
    modelos.forEach((mod) => {
      const opt = document.createElement("option");
      opt.value = mod;
      opt.textContent = mod;
      selectModelo.appendChild(opt);
    });
  }

  selectMarca.addEventListener("change", () => {
    atualizarModelos();
    renderizarErros();
  });
  selectModelo.addEventListener("change", renderizarErros);
  inputCodigo.addEventListener("input", renderizarErros);
  document.getElementById("input-ftd-busca").addEventListener("input", renderizarFTD);
  document.getElementById("select-checklist-tipo").addEventListener("change", renderizarChecklist);
  document.getElementById("btn-reset-checklist").addEventListener("click", () => {
    const tipo = document.getElementById("select-checklist-tipo").value;
    localStorage.removeItem("lyrya_chk_" + tipo);
    renderizarChecklist();
  });

  atualizarModelos();
}

function renderizarErros() {
  const marca = document.getElementById("select-marca").value;
  const modelo = document.getElementById("select-modelo").value;
  const codigo = document.getElementById("input-codigo").value.trim().toLowerCase();
  const container = document.getElementById("lista-erros");

  const filtrados = DB.erros.filter((e) => {
    if (marca && e.marca !== marca) return false;
    if (modelo && e.modelo !== modelo) return false;
    if (codigo && !e.codigo.toLowerCase().includes(codigo) && !e.descricao.toLowerCase().includes(codigo)) return false;
    return true;
  });

  if (!filtrados.length) {
    container.innerHTML = `<div class="card"><p class="hint">Nenhum código específico encontrado para esse filtro.</p></div>`;
    return;
  }

  container.innerHTML = filtrados.map((e) => `
    <div class="card error-item">
      <div class="error-header">
        <span class="code-pill">${e.codigo}</span>
        <span class="meta">${e.marca} • ${e.modelo}</span>
      </div>
      <h3>${e.descricao}</h3>
      <p class="meta" style="margin-top:6px;">Causa provável: ${e.causa}</p>
      <ol class="steps">${e.acoes.map((a) => `<li>${a}</li>`).join("")}</ol>
    </div>`).join("");
}

function renderizarFTD() {
  const busca = document.getElementById("input-ftd-busca").value.trim().toLowerCase();
  const container = document.getElementById("lista-ftd");
  const filtrados = DB.ftd.filter((f) =>
    !busca ||
    f.marca.toLowerCase().includes(busca) ||
    f.modelo.toLowerCase().includes(busca) ||
    f.gas.toLowerCase().includes(busca) ||
    f.tipo.toLowerCase().includes(busca)
  );

  if (!filtrados.length) {
    container.innerHTML = `<div class="card"><p class="hint">Nenhuma ficha encontrada para essa pesquisa.</p></div>`;
    return;
  }

  container.innerHTML = filtrados.map((f) => `
    <div class="card">
      <div class="error-header">
        <strong>${f.marca} — ${f.modelo}</strong>
        <span class="code-pill">${f.gas}</span>
      </div>
      <p class="meta">Tipo: ${f.tipo} • Capacidade: ${f.capacidade}</p>
      <p style="font-size:13px; margin-top:8px;"><strong>Pressão / Referência:</strong> ${f.referencia}</p>
      <p style="font-size:13px; margin-top:6px;"><strong>Notas de Campo:</strong> ${f.notas}</p>
    </div>`).join("");
}

function renderizarChecklist() {
  const tipo = document.getElementById("select-checklist-tipo").value;
  const itens = DB.checklists[tipo] || [];
  let salvos = {};
  try { salvos = JSON.parse(localStorage.getItem("lyrya_chk_" + tipo) || "{}"); }
  catch (_) { salvos = {}; }
  const container = document.getElementById("lista-checklist");

  container.innerHTML = itens.map((texto, idx) => {
    const done = Boolean(salvos[idx]);
    return `
      <label class="check-row ${done ? "done" : ""}">
        <input type="checkbox" data-idx="${idx}" ${done ? "checked" : ""} />
        <span>${texto}</span>
      </label>`;
  }).join("");

  const atualizarProgresso = () => {
    const total = itens.length || 1;
    const feitos = itens.filter((_, idx) => Boolean(salvos[idx])).length;
    const pct = Math.round((feitos / total) * 100);
    document.getElementById("checklist-progress-bar").style.width = pct + "%";
    document.getElementById("checklist-progress-text").textContent = `${pct}% concluído (${feitos}/${itens.length})`;
  };

  container.querySelectorAll("input[type='checkbox']").forEach((chk) => {
    chk.addEventListener("change", () => {
      salvos[chk.dataset.idx] = chk.checked;
      localStorage.setItem("lyrya_chk_" + tipo, JSON.stringify(salvos));
      chk.closest(".check-row").classList.toggle("done", chk.checked);
      atualizarProgresso();
    });
  });
  atualizarProgresso();
}

function iniciarChat() {
  const box = document.getElementById("chat-messages");
  const form = document.getElementById("chat-form");
  const input = document.getElementById("chat-input");

  function addMsg(texto, autor) {
    const div = document.createElement("div");
    div.className = "msg " + autor;
    div.textContent = texto;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  addMsg("Olá! Eu sou a LYRYA. Posso consultar os códigos e as fichas que estão disponíveis nesta versão. Envie a marca e o código do equipamento.", "lyrya");

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const texto = input.value.trim();
    if (!texto) return;
    addMsg(texto, "user");
    input.value = "";

    const q = texto.toLowerCase();
    const erroMatch = DB.erros.find((item) =>
      q.includes(item.codigo.toLowerCase()) &&
      (q.includes(item.marca.toLowerCase()) ||
      !DB.erros.some((x) => x.codigo.toLowerCase() === item.codigo.toLowerCase() && x.marca !== item.marca))
    );

    if (erroMatch) {
      addMsg(`[${erroMatch.marca} - ${erroMatch.modelo}] Código ${erroMatch.codigo}: ${erroMatch.descricao}. Causa provável: ${erroMatch.causa}. Primeiro passo: ${erroMatch.acoes[0]}`, "lyrya");
    } else if (q.includes("checklist")) {
      addMsg("Use a aba Checklist na barra de navegação para acompanhar o procedimento item por item.", "lyrya");
    } else {
      addMsg("Ainda não encontrei essa informação na base local. Informe fabricante e código exato ou consulte as abas Códigos de erro e Fichas técnicas.", "lyrya");
    }
  });
}

document.addEventListener("DOMContentLoaded", init);
