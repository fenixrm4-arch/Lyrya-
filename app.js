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
      tabs.forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById("tab-" + btn.dataset.tab).classList.add("active");
    });
  });
}

async function carregarDados() {
  try {
    const res = await fetch("./dados.json", { cache: "no-store" });
    if (!res.ok) throw new Error("Falha ao ler dados.json");
    DB = await res.json();
  } catch (err) {
    document.getElementById("lista-erros").innerHTML =
      `<div class="card"><p class="hint">Erro ao carregar <code>./dados.json</code>: ${err.message}</p></div>`;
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
    selectModelo.innerHTML = `<option value="">Todos</option>`;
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

  container.innerHTML = filtrados
    .map(
      (e) => `
      <div class="card error-item">
        <div class="error-header">
          <span class="code-pill">${e.codigo}</span>
          <span class="meta">${e.marca} • ${e.modelo}</span>
        </div>
        <h3>${e.descricao}</h3>
        <p class="meta" style="margin-top:4px;">Causa provável: ${e.causa}</p>
        <ol class="steps">
          ${e.acoes.map((a) => `<li>${a}</li>`).join("")}
        </ol>
      </div>`
    )
    .join("");
}

function renderizarFTD() {
  const busca = document.getElementById("input-ftd-busca").value.trim().toLowerCase();
  const container = document.getElementById("lista-ftd");
  const filtrados = DB.ftd.filter(
    (f) =>
      !busca ||
      f.marca.toLowerCase().includes(busca) ||
      f.modelo.toLowerCase().includes(busca) ||
      f.gas.toLowerCase().includes(busca) ||
      f.tipo.toLowerCase().includes(busca)
  );

  container.innerHTML = filtrados
    .map(
      (f) => `
      <div class="card">
        <div class="error-header">
          <strong>${f.marca} — ${f.modelo}</strong>
          <span class="code-pill">${f.gas}</span>
        </div>
        <p class="meta">Tipo: ${f.tipo} • Capacidade: ${f.capacidade}</p>
        <p style="font-size:0.88rem; margin-top:6px;"><strong>Pressão / Referência:</strong> ${f.referencia}</p>
        <p style="font-size:0.88rem; margin-top:4px;"><strong>Notas de Campo:</strong> ${f.notas}</p>
      </div>`
    )
    .join("");
}

function renderizarChecklist() {
  const tipo = document.getElementById("select-checklist-tipo").value;
  const itens = DB.checklists[tipo] || [];
  const salvos = JSON.parse(localStorage.getItem("lyrya_chk_" + tipo) || "{}");
  const container = document.getElementById("lista-checklist");

  container.innerHTML = itens
    .map((texto, idx) => {
      const done = Boolean(salvos[idx]);
      return `
        <label class="check-row ${done ? "done" : ""}">
          <input type="checkbox" data-idx="${idx}" ${done ? "checked" : ""} />
          <span>${texto}</span>
        </label>`;
    })
    .join("");

  const atualizarProgresso = () => {
    const total = itens.length || 1;
    const feitos = Object.values(salvos).filter(Boolean).length;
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

  addMsg(
    "Oi! Eu sou a Lyrya 👋 Estou rodando leve, direto na raiz do seu app. Pode mandar um código com a marca (ex: 'CH05 LG' ou 'E1 Midea') ou pedir um checklist!",
    "lyrya"
  );

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const texto = input.value.trim();
    if (!texto) return;
    addMsg(texto, "user");
    input.value = "";

    const q = texto.toLowerCase();
    const erroMatch = DB.erros.find(
      (item) => q.includes(item.codigo.toLowerCase()) && (q.includes(item.marca.toLowerCase()) || !DB.erros.some((x) => x.codigo.toLowerCase() === item.codigo.toLowerCase() && x.marca !== item.marca))
    );

    if (erroMatch) {
      addMsg(
        `[${erroMatch.marca} - ${erroMatch.modelo}] Código ${erroMatch.codigo}: ${erroMatch.descricao}. Causa provável: ${erroMatch.causa}. Primeiro passo: ${erroMatch.acoes[0]}`,
        "lyrya"
      );
    } else if (q.includes("checklist")) {
      addMsg("Abri a aba Checklist pra você acompanhar item por item. É só tocar em 'Checklist' lá em cima!", "lyrya");
    } else {
      addMsg(
        "Não achei esse código exato aqui na base local. Me diz a marca e o código (ex: 'CH05 LG' ou 'E1 Midea') ou adiciona ele direto no arquivo dados.json!",
        "lyrya"
      );
    }
  });
}

document.addEventListener("DOMContentLoaded", init);
