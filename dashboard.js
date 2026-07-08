// Gow Leads — painel de leads
let allLeads = {};
let openDetail = null;

const $ = (id) => document.getElementById(id);

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

async function load() {
  const { leads = {} } = await chrome.storage.local.get("leads");
  allLeads = leads;
  fillSegments();
  render();
}

function fillSegments() {
  const sel = $("filtroSegmento");
  const current = sel.value;
  const segs = [...new Set(Object.values(allLeads).map((l) => l.segment).filter(Boolean))].sort();
  sel.textContent = "";
  sel.appendChild(el("option", null, "Todos os segmentos")).value = "";
  segs.forEach((s) => {
    const o = el("option", null, s);
    o.value = s;
    sel.appendChild(o);
  });
  sel.value = current && segs.includes(current) ? current : "";
}

function filteredSorted() {
  const q = $("busca").value.trim().toLowerCase();
  const st = $("filtroStatus").value;
  const seg = $("filtroSegmento").value;
  const ord = $("ordem").value;

  let list = Object.values(allLeads);
  if (q) {
    list = list.filter((l) =>
      [l.name, l.username, l.segment, l.address, l.bio, l.notes]
        .filter(Boolean).some((v) => v.toLowerCase().includes(q))
    );
  }
  if (st) list = list.filter((l) => l.status === st);
  if (seg) list = list.filter((l) => l.segment === seg);

  const by = {
    "alpha": (a, b) => a.name.localeCompare(b.name, "pt-BR"),
    "alpha-desc": (a, b) => b.name.localeCompare(a.name, "pt-BR"),
    "recent": (a, b) => (b.firstCapturedAt || 0) - (a.firstCapturedAt || 0),
    "oldest": (a, b) => (a.firstCapturedAt || 0) - (b.firstCapturedAt || 0),
    "score-asc": (a, b) => (a.score ?? 0) - (b.score ?? 0),
    "score-desc": (a, b) => (b.score ?? 0) - (a.score ?? 0),
    "ppm": (a, b) => (a.postsPerMonth ?? 999) - (b.postsPerMonth ?? 999),
    "followers": (a, b) => (b.followers ?? 0) - (a.followers ?? 0)
  };
  return list.sort(by[ord] || by.alpha);
}

function scoreClass(s) { return s >= 70 ? "g" : s >= 40 ? "y" : "r"; }

function render() {
  const list = filteredSorted();
  const total = Object.keys(allLeads).length;
  $("count").textContent = total
    ? `${list.length} de ${total} lead(s)` : "";

  const box = $("lista");
  box.textContent = "";

  if (!total) {
    box.appendChild(el("div", "empty",
      "Nenhum lead capturado ainda. Abra um perfil no Instagram e clique no botão “Capturar lead”."));
    return;
  }
  if (!list.length) {
    box.appendChild(el("div", "empty", "Nenhum lead corresponde aos filtros."));
    return;
  }

  const table = el("table");
  const thead = el("thead");
  const trh = el("tr");
  ["Loja / Perfil", "Segmento", "WhatsApp", "E-mail", "Cidade / Endereço", "Posts/mês", "Nota", "Serviços sugeridos", "Anotações", "Status", ""]
    .forEach((h) => trh.appendChild(el("th", null, h)));
  thead.appendChild(trh);
  table.appendChild(thead);
  const tbody = el("tbody");

  list.forEach((lead) => {
    const tr = el("tr", "lead");
    tr.dataset.username = lead.username;

    // quem
    const tdWho = el("td");
    const who = el("div", "who");
    if (lead.profilePic) {
      const img = el("img", "avatar");
      img.src = lead.profilePic;
      img.onerror = () => img.replaceWith(el("div", "avatar", (lead.name[0] || "?").toUpperCase()));
      who.appendChild(img);
    } else {
      who.appendChild(el("div", "avatar", (lead.name[0] || "?").toUpperCase()));
    }
    const wInfo = el("div");
    wInfo.appendChild(el("div", "n", lead.name));
    const u = el("div", "u");
    const a = el("a", null, `@${lead.username}`);
    a.href = lead.profileUrl; a.target = "_blank"; a.rel = "noopener";
    a.addEventListener("click", (e) => e.stopPropagation());
    u.appendChild(a);
    wInfo.appendChild(u);
    who.appendChild(wInfo);
    tdWho.appendChild(who);
    tr.appendChild(tdWho);

    // segmento
    const tdSeg = el("td");
    tdSeg.appendChild(lead.segment ? el("span", "seg", lead.segment) : el("span", "muted", "—"));
    tr.appendChild(tdSeg);

    // whatsapp
    const tdWa = el("td");
    if (lead.whatsapp) {
      const wa = el("a", "contact", lead.whatsapp);
      wa.href = `https://wa.me/${lead.whatsapp.replace(/\D/g, "")}`;
      wa.target = "_blank"; wa.rel = "noopener";
      wa.addEventListener("click", (e) => e.stopPropagation());
      tdWa.appendChild(wa);
    } else tdWa.appendChild(el("span", "muted", "—"));
    tr.appendChild(tdWa);

    // email
    const tdEm = el("td");
    if (lead.email) {
      const em = el("a", "contact", lead.email);
      em.href = `mailto:${lead.email}`;
      em.addEventListener("click", (e) => e.stopPropagation());
      tdEm.appendChild(em);
    } else tdEm.appendChild(el("span", "muted", "—"));
    tr.appendChild(tdEm);

    tr.appendChild(el("td", lead.address ? null : "muted", lead.address || "—"));
    tr.appendChild(el("td", lead.postsPerMonth != null ? null : "muted",
      lead.postsPerMonth != null ? String(lead.postsPerMonth) : "—"));

    const tdScore = el("td");
    tdScore.appendChild(el("span", `score ${scoreClass(lead.score ?? 0)}`, String(lead.score ?? "—")));
    tr.appendChild(tdScore);

    const svcTxt = (lead.services || []).slice(0, 2).join(" + ") || "—";
    tr.appendChild(el("td", null, svcTxt));

    // anotações (resumo — clique na linha para editar)
    const noteTxt = (lead.notes || "").trim();
    const tdNote = el("td", noteTxt ? "note-prev" : "muted",
      noteTxt ? (noteTxt.length > 48 ? noteTxt.slice(0, 48) + "…" : noteTxt) : "—");
    tdNote.title = noteTxt || "Clique na linha para anotar";
    tr.appendChild(tdNote);

    // status
    const tdSt = el("td");
    const sel = document.createElement("select");
    sel.className = "status";
    ["novo", "contatado", "negociando", "fechado", "descartado"].forEach((s) => {
      const o = el("option", null, s.charAt(0).toUpperCase() + s.slice(1));
      o.value = s;
      sel.appendChild(o);
    });
    sel.value = lead.status || "novo";
    sel.addEventListener("click", (e) => e.stopPropagation());
    sel.addEventListener("change", async () => {
      allLeads[lead.username].status = sel.value;
      allLeads[lead.username].updatedAt = Date.now();
      await chrome.storage.local.set({ leads: allLeads });
    });
    tdSt.appendChild(sel);
    tr.appendChild(tdSt);

    // excluir
    const tdDel = el("td");
    const del = el("button", "del", "✕");
    del.title = "Excluir lead";
    del.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (!confirm(`Excluir o lead @${lead.username}?`)) return;
      delete allLeads[lead.username];
      await chrome.storage.local.set({ leads: allLeads });
      fillSegments();
      render();
    });
    tdDel.appendChild(del);
    tr.appendChild(tdDel);

    tr.addEventListener("click", () => toggleDetail(lead.username));
    tbody.appendChild(tr);

    if (openDetail === lead.username) tbody.appendChild(detailRow(lead));
  });

  table.appendChild(tbody);
  box.appendChild(table);
}

function toggleDetail(username) {
  openDetail = openDetail === username ? null : username;
  render();
}

function detailRow(lead) {
  const tr = el("tr", "detail");
  const td = el("td");
  td.colSpan = 11;

  const grid = el("div");

  if (lead.bio) {
    grid.appendChild(el("h4", null, "Bio"));
    grid.appendChild(el("div", "bio", lead.bio));
  }

  grid.appendChild(el("h4", null, "Diagnóstico"));
  const ul = el("ul");
  (lead.diagnosis || []).forEach((d) => ul.appendChild(el("li", null, d)));
  grid.appendChild(ul);

  grid.appendChild(el("h4", null, "Serviços recomendados"));
  const chips = el("div", "chips");
  (lead.services || []).forEach((s, i) => chips.appendChild(el("span", i === 0 ? "chip hl" : "chip", s)));
  grid.appendChild(chips);

  const meta = [];
  meta.push(`${(lead.followers ?? 0).toLocaleString("pt-BR")} seguidores`);
  if (lead.engagement != null) meta.push(`${lead.engagement}% engajamento`);
  if (lead.mediaCount != null) meta.push(`${lead.mediaCount} posts no total`);
  if (lead.site) meta.push(lead.site);
  if (lead.firstCapturedAt) meta.push(`capturado em ${new Date(lead.firstCapturedAt).toLocaleDateString("pt-BR")}`);
  grid.appendChild(el("h4", null, "Dados"));
  grid.appendChild(el("div", "bio", meta.join(" · ")));

  grid.appendChild(el("h4", null, "Anotações"));
  const notes = document.createElement("textarea");
  notes.className = "notes";
  notes.placeholder = "Suas anotações sobre este lead…";
  notes.value = lead.notes || "";
  notes.addEventListener("click", (e) => e.stopPropagation());
  let t;
  notes.addEventListener("input", () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      allLeads[lead.username].notes = notes.value;
      allLeads[lead.username].updatedAt = Date.now();
      await chrome.storage.local.set({ leads: allLeads });
      const prev = document.querySelector(`tr.lead[data-username="${CSS.escape(lead.username)}"] .note-prev`);
      if (prev) prev.textContent = notes.value.length > 48 ? notes.value.slice(0, 48) + "…" : notes.value;
    }, 500);
  });
  grid.appendChild(notes);

  td.appendChild(grid);
  tr.appendChild(td);
  return tr;
}

// ---------------------------------------------------------------- exportação
function exportCsv() {
  const list = filteredSorted();
  const cols = [
    ["Nome", (l) => l.name],
    ["Usuário", (l) => "@" + l.username],
    ["Link do perfil", (l) => l.profileUrl],
    ["Segmento", (l) => l.segment || ""],
    ["WhatsApp", (l) => l.whatsapp || ""],
    ["E-mail", (l) => l.email || ""],
    ["Site", (l) => l.site || ""],
    ["Endereço", (l) => l.address || ""],
    ["Seguidores", (l) => l.followers ?? ""],
    ["Posts/mês", (l) => l.postsPerMonth ?? ""],
    ["Engajamento %", (l) => l.engagement ?? ""],
    ["Nota presença", (l) => l.score ?? ""],
    ["Serviço sugerido", (l) => (l.services || []).join(" | ")],
    ["Diagnóstico", (l) => (l.diagnosis || []).join(" | ")],
    ["Status", (l) => l.status || "novo"],
    ["Anotações", (l) => l.notes || ""],
    ["Capturado em", (l) => l.firstCapturedAt ? new Date(l.firstCapturedAt).toLocaleDateString("pt-BR") : ""]
  ];
  const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const rows = [cols.map(([h]) => esc(h)).join(";")];
  list.forEach((l) => rows.push(cols.map(([, f]) => esc(f(l))).join(";")));
  const blob = new Blob(["﻿" + rows.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `gow-leads-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ---------------------------------------------------------------- eventos
["busca", "filtroStatus", "filtroSegmento", "ordem"].forEach((id) =>
  $(id).addEventListener("input", render)
);
$("exportar").addEventListener("click", exportCsv);

load();
