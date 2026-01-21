/**
 * Modal Guias • Remessas • Status • Totais
 * Vite vanilla entry
 */

/** =========================
 *  Utilidades
 *  ========================= */
const LS_KEY = "guia_modal_app_v1";
const $ = (sel) => document.querySelector(sel);

function nowISO(){
  const d = new Date();
  return d.toISOString();
}
function fmtDateBR(isoOrDate){
  try{
    const d = new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleString("pt-BR");
  }catch{ return "—"; }
}
function onlyDigits(s){
  return String(s ?? "").replace(/\D+/g, "");
}
function normalizeStr(s){
  return String(s ?? "").trim().toLowerCase();
}
function detectDelimiter(line){
  if (line.includes("\t")) return "\t";
  if (line.includes(";")) return ";";
  if (line.includes(",")) return ",";
  return null;
}
function splitLine(line, delim){
  if (!line) return [];
  if (delim === "\t") return line.split("\t");
  if (delim === ";") return line.split(";");
  if (delim === ",") return line.split(",");
  return line.trim().split(/\s{2,}/g);
}
function parseCurrencyBR(v){
  let s = String(v ?? "").trim();
  if (!s) return 0;
  s = s.replace(/[^\d,.\-]/g, "");
  if (s.includes(",") && s.includes(".")){
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (s.includes(",") && !s.includes(".")){
    s = s.replace(",", ".");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}
function fmtMoneyBR(n){
  const v = Number(n) || 0;
  return v.toLocaleString("pt-BR", {style:"currency", currency:"BRL"});
}
function dominantStatus(statuses){
  const norm = statuses.map(normalizeStr);
  if (norm.some(s => s.includes("pago"))) return "Pago";
  if (norm.some(s => s.includes("auditoria"))) return "Em Auditoria";
  if (norm.some(s => s.includes("devol") || s.includes("cancel"))) return "Devolvida/Cancelada";
  const first = statuses.find(Boolean);
  return first ? first : "—";
}
function statusTagClass(status){
  const s = normalizeStr(status);
  if (s.includes("pago")) return "good";
  if (s.includes("auditoria")) return "warn";
  if (s.includes("devol") || s.includes("cancel")) return "bad";
  return "muted";
}

/** =========================
 *  Estado
 *  ========================= */
let state = {
  rows: [],
  sadt: [],
  remessaFilter: null,
  q: "",
  lastSavedISO: null
};

/** =========================
 *  Parsing - GUIAS (principal)
 *  ========================= */
function parseMainText(text){
  const lines = String(text||"")
    .split(/\r?\n/g)
    .map(l => l.trim())
    .filter(l => l.length);

  if (!lines.length) return [];

  const delim = detectDelimiter(lines[0]);
  const first = splitLine(lines[0], delim);
  const hasHeader = first.some(h => normalizeStr(h).includes("nº guia") || normalizeStr(h).includes("nome") || normalizeStr(h).includes("remessa"));

  let headers = null;
  let startIdx = 0;

  if (hasHeader){
    headers = first.map(h => normalizeStr(h));
    startIdx = 1;
  } else {
    headers = null;
    startIdx = 0;
  }

  const rows = [];

  for (let i=startIdx; i<lines.length; i++){
    const parts = splitLine(lines[i], delim);
    if (!parts.length) continue;

    const joined = parts.join(" ").trim();
    if (!joined) continue;

    let obj = {};
    if (headers){
      headers.forEach((h, idx) => obj[h] = (parts[idx] ?? "").trim());
    } else {
      obj = {
        "nº guia operadora": (parts[0] ?? "").trim(),
        "situação da guia": (parts[1] ?? "").trim(),
        "remessa": (parts[2] ?? "").trim(),
        "lote": (parts[3] ?? "").trim(),
        "documento": (parts[4] ?? "").trim(),
        "nome": (parts[10] ?? parts[9] ?? "").trim(),
        "descrição": (parts[17] ?? "").trim(),
        "qtd": (parts[18] ?? "").trim(),
        "valor (r$)": (parts[19] ?? "").trim(),
        "fonte valor": (parts[20] ?? "").trim(),
        "nomenclatura correta": (parts[21] ?? "").trim(),
        "exame": (parts[22] ?? "").trim(),
        "data atendimento": (parts[16] ?? "").trim(),
      };
    }

    const guia = onlyDigits(obj["nº guia operadora"] ?? obj["nº guia"] ?? obj["guia"] ?? obj["numero guia"] ?? obj["nº guia do prestador"] ?? obj["documento"] ?? "");
    const documento = onlyDigits(obj["documento"] ?? obj["nº guia do prestador"] ?? obj["nº guia prestador"] ?? "");
    const remessa = onlyDigits(obj["remessa"] ?? obj["remessa: lote: documento:"] ?? "") || (obj["remessa"] ?? "").trim();
    const nome = (obj["nome"] ?? obj["beneficiário"] ?? obj["beneficiario"] ?? "").trim();
    const descricao = (obj["descrição"] ?? obj["descricao"] ?? "").trim();
    const exame = (obj["nomenclatura correta"] ?? obj["exame"] ?? obj["procedimento"] ?? "").trim();
    const qtd = Number(String(obj["qtd"] ?? obj["quantidade"] ?? "1").replace(/[^\d]/g,"")) || 1;
    const valor = parseCurrencyBR(obj["valor (r$)"] ?? obj["valor"] ?? obj["valor r$"] ?? "");
    const fonte = (obj["fonte valor"] ?? obj["fonte"] ?? "").trim();
    const data = (obj["data atendimento"] ?? obj["data de emissão da guia"] ?? obj["data"] ?? "").trim();

    const guiaFinal = guia || documento;
    if (!guiaFinal && !nome && !valor) continue;

    rows.push({
      id: crypto.randomUUID(),
      remessa: remessa || "",
      guia: guiaFinal || "",
      documento: documento || "",
      nome,
      exame,
      descricao,
      qtd,
      valor,
      status: "",
      situacaoSadt: (obj["situação da guia"] ?? obj["situacao da guia"] ?? "").trim(),
      data,
      fonte,
      raw: obj
    });
  }
  return rows;
}

/** =========================
 *  Parsing - SADT / STATUS
 *  ========================= */
function parseSadtText(text){
  const lines = String(text||"")
    .split(/\r?\n/g)
    .map(l => l.trim())
    .filter(l => l.length);

  if (!lines.length) return [];

  const delim = detectDelimiter(lines[0]);
  const out = [];

  for (const line of lines){
    const parts = splitLine(line, delim);

    const guia = onlyDigits(parts[1] ?? parts[0] ?? "");
    const guiaFallback = guia || onlyDigits(line.match(/\b\d{8,}\b/)?.[0] ?? "");
    const status = (parts[parts.length-1] ?? "").trim();
    const situacao = (parts[parts.length-2] ?? "").trim();

    if (!guiaFallback) continue;

    out.push({
      id: crypto.randomUUID(),
      guia: guiaFallback,
      status,
      situacao,
      nome: (parts[3] ?? "").trim(),
      remessa: onlyDigits(parts[6] ?? "") || "",
      raw: parts
    });
  }
  return out;
}

/** =========================
 *  Aplicar SADT nas GUIAS
 *  ========================= */
function applySadt(){
  const idx = new Map();
  for (const s of state.sadt){
    const g = onlyDigits(s.guia);
    if (!g) continue;
    if (!idx.has(g)) idx.set(g, []);
    idx.get(g).push(s);
  }

  for (const r of state.rows){
    const g = onlyDigits(r.guia);
    if (!g) continue;
    const hits = idx.get(g);
    if (!hits || !hits.length) continue;

    const domStatus = dominantStatus(hits.map(h => h.status));
    r.status = domStatus;

    const sit = [...hits].reverse().find(h => (h.situacao||"").trim())?.situacao || "";
    r.situacaoSadt = sit || r.situacaoSadt;
  }
}

/** =========================
 *  Filtros
 *  ========================= */
function getFilteredRows(){
  let rows = [...state.rows];

  if (state.remessaFilter){
    rows = rows.filter(r => String(r.remessa||"") === String(state.remessaFilter));
  }

  const q = normalizeStr(state.q);
  if (q){
    rows = rows.filter(r => {
      const hay = [
        r.remessa, r.guia, r.documento, r.nome, r.exame, r.descricao,
        r.status, r.situacaoSadt, r.data, r.fonte
      ].map(x => String(x ?? "")).join(" | ").toLowerCase();
      return hay.includes(q);
    });
  }
  return rows;
}

/** =========================
 *  Cálculos
 *  ========================= */
function compute(){
  const rows = getFilteredRows();

  let bruto = 0, pago = 0;
  let cPago=0, cAud=0, cDev=0, cOut=0;

  const byRemessa = new Map();

  for (const r of rows){
    const v = Number(r.valor) || 0;
    bruto += v;

    const st = normalizeStr(r.status);
    const isPago = st.includes("pago");
    if (isPago) pago += v;

    if (st.includes("pago")) cPago++;
    else if (st.includes("auditoria")) cAud++;
    else if (st.includes("devol") || st.includes("cancel")) cDev++;
    else if (r.status && r.status.trim()) cOut++;
    else cOut++;

    const key = r.remessa || "—";
    if (!byRemessa.has(key)){
      byRemessa.set(key, { remessa:key, bruto:0, pago:0, rows:0, statuses:[] });
    }
    const agg = byRemessa.get(key);
    agg.bruto += v;
    if (isPago) agg.pago += v;
    agg.rows++;
    if (r.status) agg.statuses.push(r.status);
  }

  const saldo = bruto - pago;
  const remessas = [...byRemessa.values()]
    .sort((a,b) => (a.remessa||"").localeCompare(b.remessa||"", "pt-BR", {numeric:true}));

  return { bruto, pago, saldo, remessas, counts:{cPago,cAud,cDev,cOut}, shownRows: rows.length };
}

/** =========================
 *  Render
 *  ========================= */
function escapeHtml(s){
  return String(s ?? "")
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;")
    .replaceAll("'","&#039;");
}

function render(){
  const { bruto, pago, saldo, remessas, counts, shownRows } = compute();

  $("#kpiBruto").textContent = fmtMoneyBR(bruto);
  $("#kpiPago").textContent = fmtMoneyBR(pago);
  $("#kpiSaldo").textContent = fmtMoneyBR(saldo);

  $("#tagPago").textContent = `Pago: ${counts.cPago}`;
  $("#tagAuditoria").textContent = `Em Auditoria: ${counts.cAud}`;
  $("#tagDevolvida").textContent = `Devolvida/Cancelada: ${counts.cDev}`;
  $("#tagOutros").textContent = `Outros: ${counts.cOut}`;

  $("#countRows").textContent = String(shownRows);
  $("#countRemessas").textContent = String(new Set(state.rows.map(r => r.remessa || "—")).size);

  $("#remessaFilterLabel").textContent = state.remessaFilter ? String(state.remessaFilter) : "—";

  // Remessas
  const tbR = $("#tblRemessas tbody");
  tbR.innerHTML = "";
  for (const r of remessas){
    const saldoR = r.bruto - r.pago;
    const dom = dominantStatus(r.statuses);
    const cls = statusTagClass(dom);
    const dotCls = cls === "good" ? "good" : cls === "warn" ? "warn" : cls === "bad" ? "bad" : "";

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>
        <span class="remessa-pill clickable" data-remessa="${escapeHtml(r.remessa)}" title="Filtrar por esta remessa">
          <span class="dot ${dotCls}"></span>
          <span class="mono">${escapeHtml(r.remessa)}</span>
        </span>
      </td>
      <td class="right mono">${fmtMoneyBR(r.bruto)}</td>
      <td class="right mono">${fmtMoneyBR(r.pago)}</td>
      <td class="right mono">${fmtMoneyBR(saldoR)}</td>
      <td><span class="tag ${cls}">${escapeHtml(dom)}</span></td>
      <td class="right mono">${r.rows}</td>
    `;
    tbR.appendChild(tr);
  }

  tbR.querySelectorAll("[data-remessa]").forEach(el => {
    el.addEventListener("click", () => {
      state.remessaFilter = el.getAttribute("data-remessa");
      render();
      save();
    });
  });

  // Rows
  const tb = $("#tblRows tbody");
  tb.innerHTML = "";
  const rows = getFilteredRows();

  for (const r of rows){
    const stCls = statusTagClass(r.status);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><div class="editable mono" contenteditable="true" data-id="${r.id}" data-k="remessa">${escapeHtml(r.remessa)}</div></td>
      <td><div class="editable mono" contenteditable="true" data-id="${r.id}" data-k="guia">${escapeHtml(r.guia)}</div></td>
      <td><div class="editable mono" contenteditable="true" data-id="${r.id}" data-k="documento">${escapeHtml(r.documento)}</div></td>
      <td><div class="editable" contenteditable="true" data-id="${r.id}" data-k="nome">${escapeHtml(r.nome)}</div></td>
      <td><div class="editable" contenteditable="true" data-id="${r.id}" data-k="exame">${escapeHtml(r.exame)}</div></td>
      <td><div class="editable" contenteditable="true" data-id="${r.id}" data-k="descricao">${escapeHtml(r.descricao)}</div></td>
      <td class="right"><div class="editable mono right" contenteditable="true" data-id="${r.id}" data-k="qtd">${escapeHtml(String(r.qtd ?? ""))}</div></td>
      <td class="right"><div class="editable mono right" contenteditable="true" data-id="${r.id}" data-k="valor">${escapeHtml(fmtMoneyBR(r.valor))}</div></td>
      <td><div class="editable" contenteditable="true" data-id="${r.id}" data-k="status"><span class="tag ${stCls}">${escapeHtml(r.status || "—")}</span></div></td>
      <td><div class="editable" contenteditable="true" data-id="${r.id}" data-k="situacaoSadt">${escapeHtml(r.situacaoSadt)}</div></td>
      <td><div class="editable mono" contenteditable="true" data-id="${r.id}" data-k="data">${escapeHtml(r.data)}</div></td>
      <td><div class="editable" contenteditable="true" data-id="${r.id}" data-k="fonte">${escapeHtml(r.fonte)}</div></td>
    `;
    tb.appendChild(tr);
  }

  tb.querySelectorAll(".editable[contenteditable='true']").forEach(el => {
    el.addEventListener("blur", () => {
      const id = el.getAttribute("data-id");
      const k = el.getAttribute("data-k");
      const row = state.rows.find(x => x.id === id);
      if (!row) return;

      let val = el.textContent ?? "";
      val = val.replace(/\u00A0/g, " ").trim();

      if (k === "valor"){
        row.valor = parseCurrencyBR(val);
        el.textContent = fmtMoneyBR(row.valor);
      } else if (k === "qtd"){
        row.qtd = Number(val.replace(/[^\d]/g,"")) || 0;
        el.textContent = String(row.qtd);
      } else if (k === "status"){
        const txt = val;
        row.status = txt === "—" ? "" : txt;
      } else {
        row[k] = val;
      }

      save();
      render();
    });
  });

  $("#lastSaved").textContent = state.lastSavedISO ? fmtDateBR(state.lastSavedISO) : "—";
}

/** =========================
 *  Modal
 *  ========================= */
let modalMode = "main";

function openModal(mode){
  modalMode = mode;
  const title = mode === "main" ? "Colar GUIAS (tabela principal)" : "Colar SADT / Status (Pago, Auditoria, Devolvida...)";
  const sub = mode === "main"
    ? "Cole aqui a tabela com colunas (ex.: Nº Guia, Remessa, Nome, Exame/Nomenclatura, Valor...)."
    : "Cole aqui a lista no formato SADT (ex.: 12 - SP / SADT ... Situação ... Status).";

  $("#modalTitle").textContent = title;
  $("#modalSub").textContent = sub;

  $("#modalText").value = "";
  $("#modalHint").innerHTML = mode === "main"
    ? `<strong>Importação GUIAS:</strong> aceita TAB do Excel, CSV e colagem direta do portal. O sistema tenta identificar campos-chave (Guia/Documento, Remessa, Nome, Exame, Valor).`
    : `<strong>Importação SADT:</strong> faz match por <strong>Nº Guia</strong>. Se o status for <strong>Pago</strong>, o valor correspondente entra em Total Pago e reduz o saldo.`;

  $("#modalBackdrop").style.display = "flex";
  setTimeout(() => $("#modalText").focus(), 30);
}
function closeModal(){
  $("#modalBackdrop").style.display = "none";
}

$("#modalClose").addEventListener("click", closeModal);
$("#modalClear").addEventListener("click", () => $("#modalText").value = "");
$("#modalBackdrop").addEventListener("click", (e) => {
  if (e.target === $("#modalBackdrop")) closeModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("#modalBackdrop").style.display === "flex") closeModal();
});

$("#modalImport").addEventListener("click", () => {
  const text = $("#modalText").value || "";
  if (!text.trim()){
    closeModal();
    return;
  }

  if (modalMode === "main"){
    const imported = parseMainText(text);
    state.rows = state.rows.concat(imported);
    if (state.sadt.length) applySadt();
  } else {
    const imported = parseSadtText(text);
    state.sadt = state.sadt.concat(imported);
    applySadt();
  }

  save();
  render();
  closeModal();
});

/** =========================
 *  Storage / JSON
 *  ========================= */
function save(){
  state.lastSavedISO = nowISO();
  const payload = {
    rows: state.rows,
    sadt: state.sadt,
    remessaFilter: state.remessaFilter,
    q: state.q,
    lastSavedISO: state.lastSavedISO
  };
  localStorage.setItem(LS_KEY, JSON.stringify(payload));
}
function load(){
  const raw = localStorage.getItem(LS_KEY);
  if (!raw) return;
  try{
    const obj = JSON.parse(raw);
    state.rows = Array.isArray(obj.rows) ? obj.rows : [];
    state.sadt = Array.isArray(obj.sadt) ? obj.sadt : [];
    state.remessaFilter = obj.remessaFilter ?? null;
    state.q = obj.q ?? "";
    state.lastSavedISO = obj.lastSavedISO ?? null;
    $("#q").value = state.q || "";
  }catch{
    // ignore
  }
}

$("#btnExport").addEventListener("click", () => {
  const payload = {
    exportedAt: nowISO(),
    rows: state.rows,
    sadt: state.sadt
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {type:"application/json"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `guias_remessas_${new Date().toISOString().slice(0,10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(a.href);
});

$("#fileImport").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try{
    const text = await file.text();
    const obj = JSON.parse(text);
    if (Array.isArray(obj.rows)) state.rows = obj.rows;
    if (Array.isArray(obj.sadt)) state.sadt = obj.sadt;
    state.remessaFilter = null;
    state.q = "";
    $("#q").value = "";
    applySadt();
    save();
    render();
  }catch{
    alert("JSON inválido ou arquivo não suportado.");
  } finally {
    e.target.value = "";
  }
});

$("#btnClear").addEventListener("click", () => {
  if (!confirm("Limpar tudo? Isso apagará os dados do navegador (LocalStorage).")) return;
  state.rows = [];
  state.sadt = [];
  state.remessaFilter = null;
  state.q = "";
  state.lastSavedISO = null;
  localStorage.removeItem(LS_KEY);
  $("#q").value = "";
  render();
});

$("#btnPasteMain").addEventListener("click", () => openModal("main"));
$("#btnPasteSadt").addEventListener("click", () => openModal("sadt"));

$("#filterAll").addEventListener("click", () => {
  state.remessaFilter = null;
  save();
  render();
});

let tSearch = null;
$("#q").addEventListener("input", (e) => {
  clearTimeout(tSearch);
  tSearch = setTimeout(() => {
    state.q = e.target.value || "";
    save();
    render();
  }, 120);
});

/** Boot */
load();
render();
