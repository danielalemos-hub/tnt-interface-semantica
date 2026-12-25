const state = {
  data: null,
  graph: null,
  graphMode: "simplified",
  graphContext: "narrative",
  provenanceFocus: null,
  detailKind: null,
  detailIri: null,
  selectedObjects: [],
  selectedArticulation: null,
  activeTypeFilters: new Set(),
  showInterpretations: false,
  searchObjects: "",
  searchArticulations: "",
  objectOrder: "seq",
  focusedObjectIri: null,
  nodePositions: {},
  narrativeSnapshot: null,
};

const q = (sel, root = document) => root.querySelector(sel);
const qa = (sel, root = document) => [...root.querySelectorAll(sel)];

function escapeHtml(input) {
  return String(input ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function textOrDash(v) {
  return v ? escapeHtml(stringValue(v)) : "—";
}

function stringValue(value) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (typeof value === "object") {
    return value.value ?? value.label ?? value.qname ?? value.iri ?? value.titulo ?? value.rotulo ?? value.title ?? "";
  }
  return String(value);
}

async function loadJson(name) {
  const response = await fetch(`./data/${name}`);
  if (!response.ok) throw new Error(`Falha ao carregar ${name}`);
  return response.json();
}

function compactLabel(item) {
  return stringValue(item?.label || item?.title || item?.titulo || item?.rotulo || item?.qname || item?.iri || item?.value || item);
}

function resourceLabel(resource) {
  const iri = stringValue(resource?.iri || resource);
  const label = stringValue(resource?.label || resource?.title || resource?.altLabel || resource?.qname);
  if (label && label !== iri) return label;
  try {
    const url = new URL(iri);
    const tail = url.pathname.split("/").filter(Boolean).pop() || url.hostname;
    return `${url.hostname}/${tail}`;
  } catch {
    return iri;
  }
}

function resourceHtml(resource, { blank = true } = {}) {
  const iri = stringValue(resource?.iri || resource);
  const label = resourceLabel(resource);
  const safeLabel = escapeHtml(label);
  const safeIri = escapeHtml(iri);
  if (!iri) return "—";
  if (/^https?:\/\//i.test(iri) && !iri.startsWith("https://example.org/tnt/")) {
    const target = blank ? ' target="_blank" rel="noreferrer"' : "";
    return `<a href="${safeIri}"${target}>${safeLabel}</a><br><span class="tiny">${safeIri}</span>`;
  }
  return `<span class="clip">${safeLabel}</span><br><span class="tiny">${safeIri}</span>`;
}

function preferredArticulationTypeLabel(typeInfo) {
  return stringValue(typeInfo?.altLabel || typeInfo?.label || typeInfo?.qname || typeInfo?.iri);
}

function shortText(value, limit = 42) {
  const text = stringValue(value);
  if (!text) return "";
  return text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text;
}

function countLabel(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function paragraphHtml(text) {
  const value = String(text ?? "").trim();
  if (!value) return "<p>—</p>";
  return value
    .split(/\n\s*\n+/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function domId(value) {
  return String(value ?? "").replace(/[^A-Za-z0-9_-]+/g, "_");
}

function queryControlGroups() {
  return [
    {
      object1: q("#query-object-1"),
      object2: q("#query-object-2"),
      type: q("#query-type-filter"),
      apply: q("#apply-query"),
      clearQuery: q("#clear-query"),
      clearFilters: q("#clear-filters"),
      fit: q("#graph-fit-graph"),
    },
    {
      object1: q("#graph-query-object-1"),
      object2: q("#graph-query-object-2"),
      type: q("#graph-query-type-filter"),
      apply: q("#graph-apply-query"),
      clearQuery: q("#graph-clear-query"),
      clearFilters: q("#graph-clear-filters"),
      fit: q("#graph-fit-graph"),
    },
  ].filter((group) => group.object1 && group.object2 && group.type);
}

function fitGraph() {
  if (!state.graph) return;
  state.graph.fit(state.graph.elements(), 24);
}

function setGraphMode(mode) {
  if (!mode) return;
  state.graphMode = mode;
  refreshGraph();
}

function setDetail(kind, iri) {
  state.detailKind = kind || null;
  state.detailIri = iri || null;
}

function currentVisibleObjects() {
  return getVisibleObjects(getFilteredArticulations());
}

function currentGraphHasNode(iri, kind) {
  if (!state.graph) return false;
  return !!state.graph.getElementById(iri).length && state.graph.getElementById(iri).data("kind") === kind;
}

function currentArticulationInScope(iri) {
  const art = state.data?.articulations?.find((a) => a.iri === iri);
  if (!art) return false;
  const filtered = getFilteredArticulations();
  return filtered.some((a) => a.iri === iri) || state.graphContext === "provenance" && state.provenanceFocus === iri;
}

function isCurrentDetailPertinent() {
  if (!state.detailKind || !state.detailIri || !state.data) return false;
  if (state.graphContext === "provenance") {
    return state.provenanceFocus === state.detailIri;
  }
  if (state.detailKind === "object") {
    return currentVisibleObjects().some((o) => o.iri === state.detailIri);
  }
  if (state.detailKind === "articulation") {
    return currentArticulationInScope(state.detailIri);
  }
  if (state.detailKind === "concept") {
    return state.graphMode === "expanded" && currentGraphHasNode(state.detailIri, "articulationType");
  }
  if (state.detailKind === "interpretation") {
    const interp = state.data.interpretations.find((i) => i.iri === state.detailIri);
    if (!interp) return false;
    return state.showInterpretations && currentVisibleObjects().some((o) => interp.interpretsObject?.some((x) => x.iri === o.iri));
  }
  return false;
}

function renderGraphContextSummary(reason = "") {
  const selectedObjects = state.selectedObjects.map((iri) => state.data.objects.find((o) => o.iri === iri)).filter(Boolean);
  const filtered = getFilteredArticulations();
  const involvedObjectIris = new Set();
  filtered.forEach((a) => {
    if (a.sourceObject?.[0]?.iri) involvedObjectIris.add(a.sourceObject[0].iri);
    if (a.targetObject?.[0]?.iri) involvedObjectIris.add(a.targetObject[0].iri);
  });
  const details = [
    `<p><strong>Modo atual:</strong> ${state.graphContext === "provenance" ? "exploração de proveniência" : "consulta narrativo-curatorial"}</p>`,
    `<p><strong>Objetos selecionados:</strong> ${selectedObjects.length ? selectedObjects.map((o) => escapeHtml(o.sequenceLabel || o.title || o.qname)).join(" + ") : "nenhum"}</p>`,
    `<p><strong>Tipo ativo:</strong> ${escapeHtml(state.activeTypeFilters.size ? preferredArticulationTypeLabel(state.data.articulations.find((a) => a.type?.[0]?.qname === [...state.activeTypeFilters][0])?.type?.[0]) : "Todos os tipos")}</p>`,
    `<p><strong>Articulações recuperadas:</strong> ${countLabel(filtered.length, "articulação", "articulações")} de 39</p>`,
    `<p><strong>Objetos envolvidos:</strong> ${involvedObjectIris.size ? [...involvedObjectIris].map((iri) => escapeHtml(state.data.objects.find((o) => o.iri === iri)?.sequenceLabel || state.data.objects.find((o) => o.iri === iri)?.title || iri)).join(", ") : "nenhum"}</p>`,
    `<p><strong>Resultados:</strong> ${filtered.length ? filtered.map((a) => escapeHtml(a.qname)).join(", ") : "nenhum"}</p>`,
    `<p class="small">${reason || "Selecione um nó ou uma aresta para explorar metadados."}</p>`,
  ].join("");
  renderGraphDetails(details);
}

function syncDetailWithContext(reason = "") {
  if (!isCurrentDetailPertinent()) {
    setDetail(null, null);
    state.focusedObjectIri = null;
    state.selectedArticulation = null;
    renderGraphContextSummary(reason);
    return;
  }
}

function objectSearchIncludes(iri) {
  const obj = state.data.objects.find((o) => o.iri === iri);
  if (!obj) return false;
  const text = `${obj.title || ""} ${obj.qname || ""} ${obj.iri || ""}`.toLowerCase();
  return text.includes((state.searchObjects || "").toLowerCase());
}

function revealObjectInListIfNeeded(iri) {
  if (!objectSearchIncludes(iri) && state.searchObjects) {
    state.searchObjects = "";
    q("#object-search").value = "";
    renderObjectList();
  }
}

function currentSelectionKey(iris) {
  return [...iris].slice(0, 2).sort().join(" | ");
}

function typeKeyFromUri(iri) {
  const value = stringValue(iri);
  if (!value) return "";
  const fragment = value.split(/[\/#]/).filter(Boolean).pop() || value;
  return fragment.replace(/^.*:/, "");
}

function objectLabel(object) {
  if (!object) return "—";
  return object.sequenceLabel || `${String(object.narrativeOrder || "").padStart(2, "0")} · ${object.shortTitle || object.title || object.qname}`;
}

function objectOptionLabel(object) {
  return `${String(object.narrativeOrder).padStart(2, "0")} · ${object.shortTitle || object.title || object.qname}`;
}

function getSelectedObjectIris() {
  return [...state.selectedObjects].slice(0, 2);
}

function getFilteredArticulations() {
  if (!state.data) return [];
  let arts = [...state.data.articulations];
  const selected = getSelectedObjectIris();
  const selectionIndex = state.data.selectionIndex || {};
  if (selected.length === 1) {
    const iri = selected[0];
    const ids = new Set(selectionIndex.incidentArticulationsByObject?.[iri] || []);
    arts = ids.size
      ? arts.filter((a) => ids.has(a.iri))
      : arts.filter((a) => a.sourceObject?.[0]?.iri === iri || a.targetObject?.[0]?.iri === iri);
  } else if (selected.length === 2) {
    const [a, b] = selected;
    const key = currentSelectionKey(selected);
    const ids = new Set(selectionIndex.pairArticulationsByObjects?.[key] || []);
    arts = ids.size
      ? arts.filter((art) => ids.has(art.iri))
      : arts.filter((art) => {
          const s = art.sourceObject?.[0]?.iri;
          const t = art.targetObject?.[0]?.iri;
          return (s === a && t === b) || (s === b && t === a);
        });
  }
  if (state.activeTypeFilters.size) {
    arts = arts.filter((a) => state.activeTypeFilters.has(a.type?.[0]?.qname));
  }
  return arts;
}

function getVisibleObjects(filteredArts = getFilteredArticulations()) {
  if (!state.data) return [];
  const selected = getSelectedObjectIris();
  if (!selected.length && !state.activeTypeFilters.size) {
    return [...state.data.objects];
  }
  const iris = new Set(selected);
  for (const art of filteredArts) {
    if (art.sourceObject?.[0]?.iri) iris.add(art.sourceObject[0].iri);
    if (art.targetObject?.[0]?.iri) iris.add(art.targetObject[0].iri);
  }
  return state.data.objects.filter((o) => iris.has(o.iri));
}

function totalArticulationCountForObject(iri) {
  return state.data.articulations.filter((a) => a.sourceObject?.[0]?.iri === iri || a.targetObject?.[0]?.iri === iri).length;
}

function currentArticulationCountForObject(iri) {
  return getFilteredArticulations().filter((a) => a.sourceObject?.[0]?.iri === iri || a.targetObject?.[0]?.iri === iri).length;
}

function renderNarrative(narrative) {
  const themeLabels = narrative.themeConcepts.map((x) => compactLabel(x)).join(", ");
  const agents = narrative.agents.map((x) => compactLabel(x.agent)).join(", ");
  const places = narrative.places.map((x) => compactLabel(x.place)).join(", ");
  const events = narrative.events.map((x) => compactLabel(x.event)).join(", ");
  const times = narrative.timeSpans.map((x) => compactLabel(x.timeSpan)).join(", ");  q("#narrative-card").innerHTML = `
    <h3>${escapeHtml(narrative.title)}</h3>
    <p><strong>Pergunta curatorial:</strong> ${textOrDash(narrative.question)}</p>
    <p><strong>Justificativa:</strong> ${textOrDash(narrative.rationale)}</p>
    <p><strong>Critérios de inclusão:</strong> ${textOrDash(narrative.inclusionCriteria)}</p>
    <p><strong>Introdução:</strong></p>
    <p class="clip">${textOrDash(narrative.introduction)}</p>
    <p><strong>Conclusão:</strong></p>
    <p class="clip">${textOrDash(narrative.conclusion)}</p>
    <table class="details-table">
      <tr><td>Objetos</td><td>${narrative.objects.length}</td></tr>
      <tr><td>Interpretações</td><td>${state.data.interpretations.length}</td></tr>
      <tr><td>Articulações</td><td>${state.data.articulations.length}</td></tr>
      <tr><td>Temas narrativos</td><td>${themeLabels || "—"}</td></tr>
      <tr><td>Agentes</td><td>${agents || "—"}</td></tr>
      <tr><td>Lugares</td><td>${places || "—"}</td></tr>
      <tr><td>Eventos</td><td>${events || "—"}</td></tr>
      <tr><td>Períodos</td><td>${times || "—"}</td></tr>
    </table>
  `;
}

function renderObjectCard(object, index) {
  const interpretation = state.data.interpretations.find((i) => i.iri === object.interpretationIri);
  const totalCount = totalArticulationCountForObject(object.iri);
  const currentCount = currentArticulationCountForObject(object.iri);
  const media = object.mediaRealization;
  const isSelected = state.selectedObjects.includes(object.iri) || state.focusedObjectIri === object.iri;
  return `
    <article class="object-card ${isSelected ? "is-active" : ""}" data-iri="${escapeHtml(object.iri)}">
      <h3>${escapeHtml(object.sequenceLabel || object.title || object.qname)}</h3>
      <p class="small">Posição narrativa: ${escapeHtml(object.narrativeOrder || "—")} · IRI: <span class="clip">${escapeHtml(object.iri)}</span></p>
      <p class="small">Interpretação: ${escapeHtml(object.interpretationQname || "—")}</p>
      <p class="small">Articulações no TNT: ${totalCount} · na consulta atual: ${currentCount}</p>
      <p class="small">Direitos: ${escapeHtml(object.rightsStatus?.label || object.rightsStatus?.qname || "—")}</p>
      <p class="small">Mídia: <a href="${escapeHtml(media?.mediaURL || "#")}" target="_blank" rel="noreferrer">${escapeHtml(media?.mediaURL || "—")}</a></p>
    </article>
  `;
}

function renderObjectList() {
  const input = state.searchObjects.toLowerCase();
  let objects = [...state.data.objects];
  if (state.objectOrder === "title") {
    objects.sort((a, b) => (a.title || "").localeCompare(b.title || ""));
  }
  const filtered = objects.filter((o) => {
    const text = `${o.title || ""} ${o.qname} ${o.iri}`.toLowerCase();
    return text.includes(input);
  });
  q("#object-list").innerHTML = filtered.map((object) => renderObjectCard(object, state.data.objects.findIndex((o) => o.iri === object.iri))).join("");
  qa(".object-card").forEach((card) => {
    card.addEventListener("click", () => selectObject(card.dataset.iri));
  });
  renderSequenceControls();
}

function renderSequenceControls() {
  const focusIri = state.focusedObjectIri || state.selectedObjects[0] || state.data.objects[0]?.iri;
  const current = Math.max(0, state.data.objects.findIndex((o) => o.iri === focusIri));
  q("#sequence-controls").innerHTML = `
    <button class="button" id="prev-object" ${current <= 0 ? "disabled" : ""}>Anterior</button>
    <span class="badge">Objeto ${current + 1} de ${state.data.objects.length}</span>
    <button class="button" id="next-object" ${current >= state.data.objects.length - 1 ? "disabled" : ""}>Próximo</button>
  `;
  const prev = q("#prev-object");
  const next = q("#next-object");
  if (prev) prev.onclick = current > 0 ? () => selectObject(state.data.objects[current - 1].iri) : null;
  if (next) next.onclick = current < state.data.objects.length - 1 ? () => selectObject(state.data.objects[current + 1].iri) : null;
}

function renderObjectDetail(object) {
  if (!object) {
    q("#object-detail").innerHTML = "<p>Selecione um objeto.</p>";
    return;
  }
  const interpretation = state.data.interpretations.find((i) => i.interpretsObject.some((x) => x.iri === object.iri));
  const incoming = state.data.articulations.filter((a) => a.targetObject?.[0]?.iri === object.iri);
  const outgoing = state.data.articulations.filter((a) => a.sourceObject?.[0]?.iri === object.iri);
  const totalCount = totalArticulationCountForObject(object.iri);
  const currentCount = currentArticulationCountForObject(object.iri);
  const themes = object.themes.map((x) => x.label || x.qname).filter(Boolean).join(", ") || "—";
  q("#object-detail").innerHTML = `
    <h3>${escapeHtml(object.sequenceLabel || object.title || object.qname)}</h3>
    <p class="meta">${escapeHtml(object.qname)}</p>
    <table class="details-table">
      <tr><td>IRI</td><td class="clip">${escapeHtml(object.iri)}</td></tr>
      <tr><td>Posição narrativa</td><td>${escapeHtml(object.narrativeOrder || "—")}</td></tr>
      <tr><td>Identificador</td><td>${textOrDash(object.sourceIdentifier)}</td></tr>
      <tr><td>URI de origem</td><td class="clip">${resourceHtml({ iri: object.sourceURI, label: object.sourceURI })}</td></tr>
      <tr><td>Descrição</td><td>${textOrDash(object.description)}</td></tr>
      <tr><td>Temas</td><td>${escapeHtml(themes)}</td></tr>
      <tr><td>Direitos</td><td>${escapeHtml(object.rightsStatus?.label || object.rightsStatus?.qname || "—")}</td></tr>
      <tr><td>Interpretação</td><td>${escapeHtml(interpretation?.qname || "—")}</td></tr>
      <tr><td>Articulações no TNT</td><td>${totalCount}</td></tr>
      <tr><td>Articulações na consulta</td><td>${currentCount}</td></tr>
      <tr><td>Entradas</td><td>${incoming.length}</td></tr>
      <tr><td>Saídas</td><td>${outgoing.length}</td></tr>
    </table>
    <p class="small"><a href="#grafo" data-focus-object="${escapeHtml(object.iri)}">Ver no grafo</a></p>
    ${interpretation ? `<p class="small"><a href="#objetos" data-open-interpretation-text="${escapeHtml(interpretation.iri)}">Ler interpretação curatorial integral</a></p>` : ""}
    <h4>Realização de mídia</h4>
    <p class="clip">${resourceHtml({ iri: object.mediaRealization?.mediaURL, label: object.mediaRealization?.mediaURL })}</p>
    <p class="small">IRI da mídia: <span class="clip">${escapeHtml(object.mediaRealization?.iri || "—")}</span></p>
    <p class="small">Direitos da mídia: ${escapeHtml(object.mediaRealization?.rightsStatus?.label || object.mediaRealization?.rightsStatus?.qname || "—")}</p>
    <h4>Interpretação curatorial integral</h4>
    <div id="interpretation-${domId(object.iri)}" class="prose small scroll-target">${interpretation ? paragraphHtml(interpretation.text) : "<p>—</p>"}</div>
    <h4>Fontes da interpretação</h4>
    <ul>${(interpretation?.derivedFrom || []).map((src) => `<li class="clip">${resourceHtml(src)}${src.mediaURL ? `<br><a href="${escapeHtml(src.mediaURL)}" target="_blank" rel="noreferrer">${escapeHtml(src.mediaURL)}</a>` : ""}</li>`).join("") || "<li>—</li>"}</ul>
    <h4>Articulações conectadas</h4>
    <ul>${incoming.concat(outgoing).map((a) => `<li><strong>${escapeHtml(preferredArticulationTypeLabel(a.type?.[0]) || a.qname)}</strong> — ${escapeHtml(a.sourceObject?.[0]?.sequenceLabel || a.sourceObject?.[0]?.title || a.sourceObject?.[0]?.qname || "")} → ${escapeHtml(a.targetObject?.[0]?.sequenceLabel || a.targetObject?.[0]?.title || a.targetObject?.[0]?.qname || "")}<br><span class="tiny">${escapeHtml(a.iri)}</span></li>`).join("") || "<li>—</li>"}</ul>
  `;
}

function renderArticulationSummary() {
  const filtered = getFilteredArticulations();
  const types = typeOptions();
  const selectOptions = [
    `<option value="all">Todos os tipos</option>`,
    `<option value="multi">Filtros múltiplos</option>`,
    ...types.map(([qname, label]) => `<option value="${escapeHtml(qname)}">${escapeHtml(label)}</option>`),
  ].join("");
  q("#articulation-type-filter").innerHTML = selectOptions;
  const selectedLabel = state.activeTypeFilters.size === 0
    ? "Todos os tipos"
    : state.activeTypeFilters.size === 1
      ? preferredArticulationTypeLabel(state.data.articulations.find((a) => a.type?.[0]?.qname === [...state.activeTypeFilters][0])?.type?.[0])
      : "Filtros múltiplos";
  q("#articulation-type-filter").value = state.activeTypeFilters.size === 0 ? "all" : state.activeTypeFilters.size === 1 ? [...state.activeTypeFilters][0] : "multi";
  const involvedObjectIris = new Set();
  filtered.forEach((a) => {
    if (a.sourceObject?.[0]?.iri) involvedObjectIris.add(a.sourceObject[0].iri);
    if (a.targetObject?.[0]?.iri) involvedObjectIris.add(a.targetObject[0].iri);
  });
  const selectedObjects = state.selectedObjects.map((iri) => state.data.objects.find((o) => o.iri === iri)).filter(Boolean);
  q("#articulation-summary").innerHTML = `
    <p><strong>${countLabel(filtered.length, "articulação recuperada", "articulações recuperadas")}</strong> de <strong>39</strong> no total.</p>
    <p><strong>Tipos ativos:</strong> ${selectedLabel}</p>
    <p><strong>Objetos selecionados:</strong> ${selectedObjects.length ? selectedObjects.map((o) => escapeHtml(o.sequenceLabel || o.title || o.qname)).join(" + ") : "nenhum"}</p>
    <p><strong>Objetos envolvidos nos resultados:</strong> ${involvedObjectIris.size ? [...involvedObjectIris].map((iri) => escapeHtml(state.data.objects.find((o) => o.iri === iri)?.sequenceLabel || state.data.objects.find((o) => o.iri === iri)?.title || iri)).join(", ") : "nenhum"}</p>
  `;
  q("#graph-selection").innerHTML = `
    <p><strong>Selecionados:</strong> ${selectedObjects.length ? selectedObjects.map((o) => escapeHtml(o.sequenceLabel || o.title || o.qname)).join(" + ") : "nenhum"}</p>
    <p><strong>Resultados:</strong> ${filtered.length ? filtered.map((a) => escapeHtml(a.qname)).join(", ") : "nenhum"}</p>
  `;
}

function renderArticulationList() {
  const input = state.searchArticulations.toLowerCase();
  const filtered = getFilteredArticulations().filter((a) => {
    const typeQ = a.type?.[0]?.qname || "";
    const text = `${a.qname} ${a.rationale || ""} ${typeQ} ${a.sourceObject?.[0]?.title || ""} ${a.targetObject?.[0]?.title || ""}`.toLowerCase();
    return text.includes(input);
  });
  q("#articulation-list").innerHTML = filtered.map((a) => `
    <article class="articulation-card ${state.selectedArticulation?.iri === a.iri ? "is-active" : ""}" data-iri="${escapeHtml(a.iri)}">
      <h3>${escapeHtml(preferredArticulationTypeLabel(a.type?.[0]) || a.qname)}</h3>
      <p class="meta">${escapeHtml(a.sourceObject?.[0]?.sequenceLabel || a.sourceObject?.[0]?.title || a.sourceObject?.[0]?.qname || "—")} → ${escapeHtml(a.targetObject?.[0]?.sequenceLabel || a.targetObject?.[0]?.title || a.targetObject?.[0]?.qname || "—")}</p>
      <p class="small">${textOrDash(a.rationale)}</p>
      <p class="small">Proveniência: ${a.derivedFrom.map((x) => x.qname || x.iri).join(", ")}</p>
      <p class="small">IRI: <span class="clip">${escapeHtml(a.iri)}</span></p>
    </article>
  `).join("");
  qa(".articulation-card").forEach((card) => card.addEventListener("click", () => selectArticulation(card.dataset.iri)));
}

function typeOptions() {
  return [...new Map(state.data.articulations.map((a) => [a.type?.[0]?.qname, preferredArticulationTypeLabel(a.type?.[0])])).entries()].filter(([qname]) => qname);
}

function renderQueryControls() {
  const objects = [...state.data.objects].sort((a, b) => a.narrativeOrder - b.narrativeOrder);
  const opts = [`<option value="">— selecione —</option>`, ...objects.map((object) => `<option value="${escapeHtml(object.iri)}">${escapeHtml(objectOptionLabel(object))}</option>`)].join("");
  const typeOpts = [`<option value="all">Todos os tipos</option>`, ...typeOptions().map(([qname, label]) => `<option value="${escapeHtml(qname)}">${escapeHtml(label)}</option>`)].join("");
  const groups = queryControlGroups();
  for (const group of groups) {
    group.object1.innerHTML = opts;
    group.object2.innerHTML = opts;
    group.type.innerHTML = typeOpts;
    group.object1.value = state.selectedObjects[0] || "";
    group.object2.value = state.selectedObjects[1] || "";
    group.type.value = state.activeTypeFilters.size === 1 ? [...state.activeTypeFilters][0] : "all";
  }
  const first = state.selectedObjects[0] || "";
  const second = state.selectedObjects[1] || "";
  for (const group of groups) {
    [...group.object1.options].forEach((opt) => {
      opt.disabled = !!second && opt.value === second;
    });
    [...group.object2.options].forEach((opt) => {
      opt.disabled = !!first && opt.value === first;
    });
  }
  renderQuerySummary();
}

function renderQuerySummary() {
  const objects = state.selectedObjects.map((iri) => state.data.objects.find((o) => o.iri === iri)).filter(Boolean);
  const filterLabel = state.activeTypeFilters.size === 0 ? "Todos os tipos" : preferredArticulationTypeLabel(state.data.articulations.find((a) => a.type?.[0]?.qname === [...state.activeTypeFilters][0])?.type?.[0]);
  const filtered = getFilteredArticulations();
  q("#query-summary").innerHTML = `
    <p><strong>Consulta atual:</strong> ${objects.length ? objects.map((o) => escapeHtml(objectLabel(o))).join(" + ") : "nenhum objeto selecionado"}</p>
    <p><strong>Tipo:</strong> ${escapeHtml(filterLabel)}</p>
    <p><strong>Articulações recuperadas:</strong> ${countLabel(filtered.length, "articulação", "articulações")} de 39</p>
    <p><strong>Escopo:</strong> ${objects.length <= 1 ? "todas as articulações incidentes no objeto" : "apenas articulações entre os dois objetos selecionados"}</p>
  `;
  q("#graph-query-summary").innerHTML = `
    <p><strong>Objetos selecionados:</strong> ${objects.length ? objects.map((o) => escapeHtml(objectLabel(o))).join(" + ") : "nenhum"}</p>
    <p><strong>Tipo ativo:</strong> ${escapeHtml(filterLabel)}</p>
    <p><strong>Resultados:</strong> ${countLabel(filtered.length, "articulação", "articulações")}</p>
  `;
}

function setQueryObjects(values) {
  const unique = values.filter(Boolean);
  const deduped = [];
  for (const value of unique) {
    if (!deduped.includes(value)) deduped.push(value);
    if (deduped.length === 2) break;
  }
  state.selectedObjects = deduped;
  state.selectedArticulation = null;
  renderObjectList();
  renderArticulationSummary();
  renderArticulationList();
  renderQueryControls();
  renderGraphTypeFilters();
  refreshGraph();
  syncDetailWithContext("A consulta foi atualizada. Selecione um nó ou uma aresta para explorar metadados.");
}

function setTypeFilter(value) {
  state.activeTypeFilters = value && value !== "all" ? new Set([value]) : new Set();
  renderArticulationSummary();
  renderArticulationList();
  renderQueryControls();
  renderGraphTypeFilters();
  refreshGraph();
  syncDetailWithContext("O tipo de articulação foi atualizado. Selecione um nó ou uma aresta para explorar metadados.");
}

function clearQuerySelection() {
  setQueryObjects([]);
}

function clearAllFilters() {
  state.activeTypeFilters = new Set();
  state.showInterpretations = false;
  q("#graph-show-interpretations").checked = false;
  setQueryObjects([]);
  renderQueryControls();
  renderGraphTypeFilters();
  refreshGraph();
  syncDetailWithContext("Todos os filtros foram limpos. Selecione um nó ou uma aresta para explorar metadados.");
}

function snapshotNarrativeContext() {
  state.narrativeSnapshot = {
    selectedObjects: [...state.selectedObjects],
    activeTypeFilters: [...state.activeTypeFilters],
    graphMode: state.graphMode,
    showInterpretations: state.showInterpretations,
    focusedObjectIri: state.focusedObjectIri,
  };
}

function restoreNarrativeContext() {
  const snap = state.narrativeSnapshot;
  if (!snap) return;
  state.graphContext = "narrative";
  state.provenanceFocus = null;
  state.selectedObjects = [...snap.selectedObjects];
  state.activeTypeFilters = new Set(snap.activeTypeFilters);
  state.graphMode = snap.graphMode;
  state.showInterpretations = snap.showInterpretations;
  state.focusedObjectIri = snap.focusedObjectIri;
  q("#graph-show-interpretations").checked = state.showInterpretations;
  q("#graph-return-narrative").hidden = true;
  qa("input[name='graph-mode']").forEach((input) => { input.checked = input.value === state.graphMode; });
  renderObjectList();
  renderArticulationSummary();
  renderArticulationList();
  renderQueryControls();
  renderGraphTypeFilters();
  refreshGraph();
  if (state.focusedObjectIri) focusObject(state.focusedObjectIri);
  syncDetailWithContext("A consulta original foi restaurada.");
}

function openProvenance(iri) {
  if (!iri) return;
  snapshotNarrativeContext();
  state.graphContext = "provenance";
  state.provenanceFocus = iri;
  q("#graph-return-narrative").hidden = false;
  refreshGraph();
  const central = state.data.articulations.find((a) => a.iri === iri) || state.data.interpretations.find((i) => i.iri === iri);
  if (central) {
    if (state.data.articulations.some((a) => a.iri === iri)) selectArticulation(iri);
    else selectInterpretation(iri);
  }
  syncDetailWithContext("Exploração de proveniência localizada ativa.");
}

function renderGraphTypeFilters() {
  const types = typeOptions();
  q("#graph-type-filters").innerHTML = types.map((type) => `
    <button class="chip ${state.activeTypeFilters.has(type[0]) ? "is-active" : ""}" data-type="${escapeHtml(type[0])}">${escapeHtml(type[1])}</button>
  `).join("");
  qa(".chip").forEach((chip) => chip.addEventListener("click", () => {
    const type = chip.dataset.type;
    if (state.activeTypeFilters.has(type)) state.activeTypeFilters.delete(type); else state.activeTypeFilters.add(type);
    renderArticulationSummary();
    renderArticulationList();
    renderQueryControls();
    refreshGraph();
    renderGraphTypeFilters();
  }));
}

function buildGraphElements() {
  const makeObjectNode = (o) => ({
    data: {
      id: o.iri,
      label: o.sequenceLabel || o.shortTitle || o.title || o.qname,
      kind: "object",
      qname: o.qname,
      title: o.title,
      shortTitle: o.shortTitle,
      order: o.narrativeOrder,
    },
    position: state.nodePositions[o.iri] || undefined,
  });
  const makeArtNode = (a) => ({
    data: {
      id: a.iri,
      label: a.qname ? a.qname.replace(/^rec:/, "") : a.iri.split("/").pop(),
      kind: "articulation",
      qname: a.qname,
      type: a.type?.[0]?.qname || null,
      typeLabel: preferredArticulationTypeLabel(a.type?.[0]),
      rationale: a.rationale,
      sourceObjectIri: a.sourceObject?.[0]?.iri || null,
      targetObjectIri: a.targetObject?.[0]?.iri || null,
    },
    position: state.nodePositions[a.iri] || undefined,
  });
  const makeTypeNode = (type) => ({
    data: {
      id: type.iri,
      label: preferredArticulationTypeLabel(type),
      kind: "articulationType",
      qname: type.qname,
      labelPt: type.altLabel || null,
      labelEn: type.label || null,
      definition: type.definition || null,
      broader: type.broader || [],
    },
    position: state.nodePositions[type.iri] || undefined,
  });
  const makeInterpNode = (i) => ({
    data: {
      id: i.iri,
      label: i.qname ? i.qname.replace(/^rec:/, "") : i.iri.split("/").pop(),
      kind: "interpretation",
      qname: i.qname,
      order: i.order,
      text: i.text,
      interpretsObjectIri: i.interpretsObject?.[0]?.iri || null,
    },
    position: state.nodePositions[i.iri] || undefined,
  });
  const makeSourceNode = (src) => {
    if ((src.type || []).some((t) => String(t).includes("MediaRealization"))) {
      return {
        data: {
          id: src.iri,
          label: src.qname ? src.qname.replace(/^rec:/, "") : src.iri.split("/").pop(),
          kind: "mediaRealization",
          qname: src.qname,
          mediaURL: src.mediaURL || null,
        },
        position: state.nodePositions[src.iri] || undefined,
      };
    }
    if ((src.type || []).some((t) => String(t).includes("CuratorialNarrativeInterpretation"))) {
      return makeInterpNode({
        iri: src.iri,
        qname: src.qname,
        order: null,
        text: null,
        interpretsObject: [],
      });
    }
    return null;
  };

  const filteredArts = getFilteredArticulations();
  const visibleObjects = getVisibleObjects(filteredArts);

  if (state.graphMode === "simplified") {
    const nodes = visibleObjects.map(makeObjectNode);
    const edges = filteredArts.map((art) => ({
      data: {
        id: `${art.iri}__simplified`,
        source: art.sourceObject?.[0]?.iri,
        target: art.targetObject?.[0]?.iri,
        label: preferredArticulationTypeLabel(art.type?.[0]) || art.qname,
        kind: "articulation",
        articulationIri: art.iri,
        qname: art.qname,
        type: art.type?.[0]?.qname || null,
      },
    }));
    return { nodes, edges };
  }

  if (state.graphContext === "provenance") {
    const focusIri = state.provenanceFocus;
    const focusArt = state.data.articulations.find((a) => a.iri === focusIri);
    const focusInterp = state.data.interpretations.find((i) => i.iri === focusIri);
    const focusObject = state.data.objects.find((o) => o.iri === focusIri);
    const central = focusArt ? makeArtNode(focusArt) : focusInterp ? makeInterpNode(focusInterp) : focusObject ? makeObjectNode(focusObject) : null;
    const nodes = central ? [central] : [];
    const edges = [];
    const seen = new Set(central ? [central.data.id] : []);
    const addNode = (node) => {
      if (!node || seen.has(node.data.id)) return;
      seen.add(node.data.id);
      nodes.push(node);
    };
    const focusEntity = focusArt || focusInterp || focusObject;
    const sources = focusEntity?.derivedFrom || [];
    for (const src of sources) {
      const node = makeSourceNode(src);
      if (node) {
        addNode(node);
        edges.push({ data: { id: `${focusIri}__derivedFrom__${src.iri}`, source: focusIri, target: src.iri, label: "wasDerivedFrom", kind: "wasDerivedFrom" } });
      }
    }
    for (const agent of focusEntity?.attributedTo || []) {
      addNode({
        data: {
          id: agent.iri,
          label: agent.qname ? agent.qname.replace(/^rec:/, "") : agent.iri.split("/").pop(),
          kind: "agent",
          qname: agent.qname,
        },
        position: state.nodePositions[agent.iri] || undefined,
      });
      edges.push({ data: { id: `${focusIri}__attributedTo__${agent.iri}`, source: focusIri, target: agent.iri, label: "wasAttributedTo", kind: "wasAttributedTo" } });
    }
    return { nodes, edges };
  }

  const visibleObjectsSet = new Set(visibleObjects.map((o) => o.iri));
  const nodes = [];
  const edges = [];
  const narrativeNode = {
    data: {
      id: state.data.narrative.iri,
      label: state.data.narrative.title,
      kind: "narrative",
      qname: state.data.narrative.qname,
    },
    position: state.nodePositions[state.data.narrative.iri] || undefined,
  };
  nodes.push(narrativeNode, ...visibleObjects.map(makeObjectNode), ...filteredArts.map(makeArtNode));
  const typeMap = new Map();
  const typeSource = filteredArts.length ? filteredArts : state.data.articulations;
  for (const art of typeSource) {
    const type = art.type?.[0];
    if (!type || typeMap.has(type.iri)) continue;
    typeMap.set(type.iri, true);
    nodes.push(makeTypeNode(type));
  }
  for (const art of filteredArts) {
    edges.push({ data: { id: `${art.iri}__sourceObject`, source: art.iri, target: art.sourceObject?.[0]?.iri, label: "sourceObject", kind: "sourceObject", articulationIri: art.iri } });
    edges.push({ data: { id: `${art.iri}__targetObject`, source: art.iri, target: art.targetObject?.[0]?.iri, label: "targetObject", kind: "targetObject", articulationIri: art.iri } });
    edges.push({ data: { id: `${art.iri}__occursInNarrative`, source: art.iri, target: state.data.narrative.iri, label: "occursInNarrative", kind: "occursInNarrative", articulationIri: art.iri } });
    if (art.type?.[0]?.iri) {
      edges.push({ data: { id: `${art.iri}__hasArticulationType`, source: art.iri, target: art.type[0].iri, label: "hasArticulationType", kind: "hasArticulationType", articulationIri: art.iri } });
    }
  }
  if (state.showInterpretations) {
    const visibleInterpretations = state.data.interpretations.filter((i) =>
      !visibleObjects.length ? true : i.interpretsObject.some((o) => visibleObjectsSet.has(o.iri))
    );
    nodes.push(...visibleInterpretations.map((i) => ({
      data: {
        id: i.iri,
        label: i.qname ? i.qname.replace(/^rec:/, "") : i.iri.split("/").pop(),
        kind: "interpretation",
        qname: i.qname,
        order: i.order,
        text: i.text,
        interpretsObjectIri: i.interpretsObject?.[0]?.iri || null,
      },
      position: state.nodePositions[i.iri] || undefined,
    })));
    for (const i of visibleInterpretations) {
      for (const obj of i.interpretsObject || []) {
        edges.push({ data: { id: `${i.iri}__interpretsObject__${obj.iri}`, source: i.iri, target: obj.iri, label: "interpretsObject", kind: "interpretsObject" } });
      }
    }
  }
  return { nodes, edges };
}

function initGraph() {
  const elements = buildGraphElements();
  state.graph = cytoscape({
    container: q("#graph"),
    elements,
    layout: { name: "cose", animate: false, fit: true, padding: 24 },
    wheelSensitivity: 0.2,
    style: [
      {
        selector: "node",
        style: {
          label: "data(label)",
          "text-wrap": "wrap",
          "text-max-width": 110,
          "font-size": 10,
          "text-valign": "center",
          "text-halign": "center",
          "background-color": "#c9b7a6",
          color: "#1d1b18",
          width: 34,
          height: 34,
        },
      },
      {
        selector: "node[kind = 'narrative']",
        style: { "background-color": "#FFC542", width: 58, height: 58, color: "#1d1b18", "font-size": 11, "text-max-width": 170 },
      },
      {
        selector: "node[kind = 'object']",
        style: { "background-color": "#00B5E5", width: 54, height: 54, "font-size": 10, color: "#0d2230" },
      },
      {
        selector: "node[kind = 'interpretation']",
        style: { "background-color": "#BBA0E6", shape: "round-rectangle", width: 68, height: 30, "font-size": 9, color: "#2d2345" },
      },
      {
        selector: "node[kind = 'articulation']",
        style: { "background-color": "#F04444", width: 38, height: 38, "font-size": 9, color: "#fff", "text-max-width": 95 },
      },
      {
        selector: "node[kind = 'articulationType']",
        style: { "background-color": "#00C879", width: 50, height: 50, "font-size": 9, color: "#053d24", "text-max-width": 95 },
      },
      {
        selector: "node[kind = 'mediaRealization']",
        style: { "background-color": "#CBD5DF", shape: "round-rectangle", width: 92, height: 34, "font-size": 8, color: "#2e3f50" },
      },
      {
        selector: "node[kind = 'agent']",
        style: { "background-color": "#E8B47B", shape: "round-rectangle", width: 88, height: 32, "font-size": 8, color: "#4a2b11" },
      },
      {
        selector: "edge",
        style: {
          width: 2.2,
          "curve-style": "bezier",
          "control-point-step-size": 26,
          "line-color": "#a18467",
          "target-arrow-color": "#a18467",
          "target-arrow-shape": "triangle",
          label: "data(label)",
          "font-size": 8,
          color: "#665c54",
          "text-background-color": "#fff",
          "text-background-opacity": 1,
          "text-background-padding": 2,
          "text-rotation": "autorotate",
        },
      },
      {
        selector: "edge[kind = 'hasArticulationType']",
        style: { "line-style": "dashed", "line-color": "#7b8c7d", "target-arrow-color": "#7b8c7d" },
      },
      { selector: "edge[kind = 'articulation']", style: { "line-style": "solid", "line-color": "#F04444", "target-arrow-color": "#F04444" } },
      { selector: "edge[kind = 'interpretsObject']", style: { "line-style": "dashed", "line-color": "#BBA0E6", "target-arrow-color": "#BBA0E6" } },
      { selector: "edge[kind = 'sourceObject']", style: { "line-color": "#F04444" } },
      { selector: "edge[kind = 'targetObject']", style: { "line-color": "#F04444" } },
      { selector: "edge[kind = 'occursInNarrative']", style: { "line-style": "dotted", "line-color": "#F04444", "target-arrow-color": "#F04444" } },
      { selector: "edge[kind = 'wasDerivedFrom']", style: { "line-style": "dashed", "line-color": "#BBA0E6", "target-arrow-color": "#BBA0E6" } },
      { selector: "edge[kind = 'wasAttributedTo']", style: { "line-style": "dotted", "line-color": "#E8B47B", "target-arrow-color": "#E8B47B" } },
      {
        selector: ".hidden",
        style: { display: "none" },
      },
      {
        selector: ".selected",
        style: { "border-width": 3, "border-color": "#1d1b18" },
      },
    ],
  });

    state.graph.on("tap", "node", (evt) => {
      const id = evt.target.id();
      const kind = evt.target.data("kind");
      const object = state.data.objects.find((o) => o.iri === id);
      const interpretation = state.data.interpretations.find((i) => i.iri === id);
      const articulation = state.data.articulations.find((a) => a.iri === id);
      const concept = state.data.schemes.concepts.find((c) => c.iri === id);
      if (object) selectObject(object.iri);
      else if (interpretation) selectInterpretation(interpretation.iri);
      else if (articulation) selectArticulation(articulation.iri);
      else if (concept) selectConcept(concept.iri);
      else if (kind === "mediaRealization" || kind === "agent") {
        renderGraphDetails(`
          <h3>${escapeHtml(evt.target.data("label"))}</h3>
          <p><strong>Classe:</strong> ${kind === "mediaRealization" ? "MediaRealization" : "Agente"}</p>
          <p><strong>IRI:</strong> <span class="clip">${escapeHtml(id)}</span></p>
          ${evt.target.data("mediaURL") ? `<p><strong>URL:</strong> <a href="${escapeHtml(evt.target.data("mediaURL"))}" target="_blank" rel="noreferrer">${escapeHtml(evt.target.data("mediaURL"))}</a></p>` : ""}
          <p><strong>Ação:</strong> disponível apenas no contexto de proveniência.</p>
        `);
      } else if (kind === "narrative") {
        renderGraphDetails(`
          <h3>${escapeHtml(state.data.narrative.title)}</h3>
          <p><strong>Classe:</strong> MediaNarrative</p>
          <p><strong>IRI:</strong> <span class="clip">${escapeHtml(state.data.narrative.iri)}</span></p>
          <p><strong>Resumo:</strong> ${escapeHtml(state.data.narrative.question || state.data.narrative.rationale || "—")}</p>
        `);
      }
    });
    state.graph.on("tap", "edge", (evt) => {
      const edge = evt.target;
      const kind = edge.data("kind");
      if (kind === "connectsObject") {
        focusObject(edge.data("target"));
        return;
      }
      const artIri = edge.data("articulationIri") || edge.id().replace(/__articulation$/, "");
      const art = state.data.articulations.find((a) => a.iri === artIri);
      if (art) {
        selectArticulation(art.iri);
      }
    });
  state.graph.on("dragfree", "node", (evt) => {
    state.nodePositions[evt.target.id()] = evt.target.position();
  });
}

function refreshGraph() {
  if (!state.graph) return;
  const preservedPositions = {};
  state.graph.nodes().forEach((node) => {
    preservedPositions[node.id()] = node.position();
  });
  state.nodePositions = { ...state.nodePositions, ...preservedPositions };
  const elements = buildGraphElements();
  state.graph.json({ elements });
  const layoutName = Object.keys(state.nodePositions).length ? "preset" : "cose";
  state.graph.layout({ name: layoutName, animate: false, fit: true, padding: 24 }).run();
  state.graph.nodes().forEach((node) => {
    const pos = state.nodePositions[node.id()];
    if (pos) node.position(pos);
  });
  state.graph.fit();
  syncGraphStyles();
  renderGraphHint();
  syncDetailWithContext();
}

function syncGraphStyles() {
  if (!state.graph) return;
  const showInterpretations = state.showInterpretations;
  const simplified = state.graphMode === "simplified";
  state.graph.nodes().forEach((node) => {
    const kind = node.data("kind");
    const visible = (
      state.graphContext === "provenance" ||
      (simplified && kind === "object") ||
      (!simplified && (
        kind === "narrative" ||
        kind === "object" ||
        kind === "articulationType" ||
        kind === "articulation" ||
        (kind === "interpretation" && showInterpretations) ||
        kind === "mediaRealization" ||
        kind === "agent"
      ))
    );
    node.toggleClass("hidden", !visible);
  });
  state.graph.edges().forEach((edge) => {
    const kind = edge.data("kind");
    const visible = (
      state.graphContext === "provenance" ||
      (simplified && kind === "articulation") ||
      kind === "sourceObject" ||
      kind === "targetObject" ||
      kind === "occursInNarrative" ||
      kind === "hasArticulationType" ||
      (kind === "interpretsObject" && showInterpretations) ||
      kind === "wasDerivedFrom" ||
      kind === "wasAttributedTo"
    );
    edge.toggleClass("hidden", !visible);
  });
}

function renderGraphDetails(selection) {
  q("#graph-details").innerHTML = selection || "<p>Selecione um nó ou uma aresta do grafo.</p>";
}

function renderGraphObjectDetails(object) {
  const interpretation = state.data.interpretations.find((i) => i.iri === object.interpretationIri);
  const connected = getFilteredArticulations().filter((a) => a.sourceObject?.[0]?.iri === object.iri || a.targetObject?.[0]?.iri === object.iri);
  renderGraphDetails(`
    <h3>${escapeHtml(object.qname || object.iri)}</h3>
    <p><strong>Classe:</strong> CulturalObject</p>
    <p><strong>Título:</strong> ${escapeHtml(object.title || object.shortTitle || object.qname || "—")}</p>
    <table class="details-table">
      <tr><td>Posição narrativa</td><td>${escapeHtml(object.narrativeOrder || "—")}</td></tr>
      <tr><td>Identificador</td><td class="clip">${escapeHtml(object.qname)}</td></tr>
      <tr><td>IRI</td><td class="clip">${escapeHtml(object.iri)}</td></tr>
      <tr><td>Direitos</td><td>${escapeHtml(object.rightsStatus?.label || object.rightsStatus?.qname || "—")}</td></tr>
    </table>
    <p class="small">Interpretação: ${escapeHtml(interpretation?.qname || "—")}</p>
    <p class="small">Articulações no TNT: ${totalArticulationCountForObject(object.iri)} · na consulta atual: ${connected.length}</p>
    <p class="small">${interpretation ? `<a href="#objetos" data-open-interpretation-text="${escapeHtml(interpretation.iri)}">Ler interpretação curatorial integral</a>` : ""}</p>
    <p class="small"><a href="${escapeHtml(object.mediaRealization?.mediaURL || "#")}" target="_blank" rel="noreferrer">Abrir realização de mídia</a></p>
    <p class="small"><a href="#articulacoes">Navegar para articulações relacionadas</a></p>
    <p class="small"><a href="#grafo" data-explore-provenance="${escapeHtml(interpretation?.iri || object.iri)}">Explorar proveniência desta entidade</a></p>
  `);
}

function renderGraphLegend() {
  q("#graph-legend").innerHTML = `
    <h3>Legenda</h3>
    <ul>
      <li><strong>MediaNarrative</strong> — amarelo.</li>
      <li><strong>CulturalObject</strong> — azul.</li>
      <li><strong>CuratorialNarrativeArticulation</strong> — vermelho.</li>
      <li><strong>Conceito SKOS</strong> — verde.</li>
      <li><strong>CuratorialNarrativeInterpretation</strong> — lilás, ativada sob demanda.</li>
      <li><strong>MediaRealization</strong> e <strong>Agentes</strong> — explorações locais de proveniência.</li>
    </ul>
    <p class="small">Os nós podem ser movimentados manualmente no canvas. Use o botão de ajuste para recentrar o grafo.</p>
  `;
}

function renderGraphHint() {
  const hint = state.graphContext === "provenance"
    ? "Modo de exploração de proveniência ativo. O subgrafo exibe apenas a entidade central e suas relações diretas registradas no RDF."
    : `Modo narrativo-curatorial ativo. ${state.showInterpretations ? "As interpretações complementares estão visíveis sob demanda." : "As interpretações complementares estão ocultas."}`;
  q("#graph-hint").innerHTML = `<p><strong>Contexto atual:</strong> ${escapeHtml(hint)}</p>`;
}

function focusObject(iri) {
  revealObjectInListIfNeeded(iri);
  state.focusedObjectIri = iri;
  setDetail("object", iri);
  const object = state.data.objects.find((o) => o.iri === iri);
  if (!object) return;
  renderObjectList();
  renderObjectDetail(object);
  renderGraphObjectDetails(object);
  highlightGraph(iri);
}

function selectObject(iri) {
  const object = state.data.objects.find((o) => o.iri === iri);
  if (!object) return;
  focusObject(object.iri);
}

function selectQueryObject(index, iri) {
  const values = [...state.selectedObjects];
  if (iri && !values.includes(iri)) {
    if (index === 0) {
      values[0] = iri;
      if (values[1] === iri) values.splice(1, 1);
    } else if (index === 1) {
      values[1] = iri;
      if (values[0] === iri) values.splice(1, 1);
    } else {
      values.push(iri);
    }
  } else if (!iri) {
    values.splice(index, 1);
  }
  setQueryObjects(values.filter(Boolean).slice(0, 2));
}

function clearSelection() {
  clearQuerySelection();
}

function selectInterpretation(iri) {
  const interp = state.data.interpretations.find((i) => i.iri === iri);
  if (!interp) return;
  setDetail("interpretation", iri);
  const returnLink = state.graphContext === "provenance" ? '<p><a href="#grafo" data-return-narrative="1">Retornar ao grafo narrativo-curatorial</a></p>' : "";
  const narrative = state.data.narrative;
  renderGraphDetails(`
    <h3>${escapeHtml(interp.qname || interp.iri)}</h3>
    <p><strong>Classe:</strong> CuratorialNarrativeInterpretation</p>
    <p><strong>Objeto interpretado:</strong> ${escapeHtml(interp.interpretsObject?.[0]?.sequenceLabel || interp.interpretsObject?.[0]?.title || interp.interpretsObject?.[0]?.qname || "—")}</p>
    <p><strong>Objeto interpretado IRI:</strong> <span class="clip">${escapeHtml(interp.interpretsObject?.[0]?.iri || "—")}</span></p>
    <p><strong>Narrativa associada:</strong> ${escapeHtml(narrative.title)}<br><span class="tiny">${escapeHtml(narrative.iri)}</span></p>
    <p><strong>Ordem narrativa:</strong> ${interp.order}</p>
    <p><strong>Identificador técnico:</strong> <span class="clip">${escapeHtml(interp.qname)}</span></p>
    <p><strong>IRI:</strong> <span class="clip">${escapeHtml(interp.iri)}</span></p>
    <h4>Ações</h4>
    <p><a href="#texto-interpretação" data-open-interpretation-text="${escapeHtml(interp.iri)}">Ler interpretação curatorial integral</a></p>
    <p><a href="#grafo" data-explore-provenance="${escapeHtml(interp.iri)}">Explorar proveniência desta entidade</a></p>
    <p><a href="#objetos" data-focus-object="${escapeHtml(interp.interpretsObject?.[0]?.iri || "")}">Navegar para o objeto cultural interpretado</a></p>
    <p><strong>Data de criação:</strong> ${escapeHtml(interp.created?.map((x) => x.value || x).join(", ") || "—")}</p>
    <p><strong>Agente responsável:</strong> ${(interp.attributedTo || []).map((x) => resourceHtml(x, { blank: false })).join("<br>") || "—"}</p>
    <h4>Texto integral</h4>
    <div class="prose small">${paragraphHtml(interp.text)}</div>
    <h4>Fontes</h4>
    <ul>${interp.derivedFrom.map((src) => `<li class="clip">${resourceHtml(src)}${src.mediaURL ? `<br><a href="${escapeHtml(src.mediaURL)}" target="_blank" rel="noreferrer">${escapeHtml(src.mediaURL)}</a>` : ""}</li>`).join("")}</ul>
    ${returnLink}
  `);
  highlightGraph(iri);
}

function selectConcept(iri) {
  const concept = state.data.schemes.concepts.find((c) => c.iri === iri);
  if (!concept) return;
  setDetail("concept", iri);
  renderGraphDetails(`
    <h3>${escapeHtml(concept.altLabel || concept.label || concept.qname)}</h3>
    <p><strong>Classe:</strong> skos:Concept</p>
    <p><strong>IRI:</strong> <span class="clip">${escapeHtml(concept.iri)}</span></p>
    <p><strong>Rótulo preferencial:</strong> ${escapeHtml(concept.altLabel || concept.label || concept.qname || "—")}</p>
    <p><strong>Esquema conceitual:</strong> ${escapeHtml(state.data.schemes.label || state.data.schemes.qname)}</p>
    <p><strong>Definição:</strong> ${escapeHtml(concept.definition || "—")}</p>
    <p><strong>skos:broader:</strong> ${(concept.broader || []).map((b) => resourceHtml(b, { blank: false })).join("<br>") || "—"}</p>
    <p><strong>skos:narrower:</strong> —</p>
    <p><strong>skos:related:</strong> —</p>
    <p><strong>Alinhamentos semânticos:</strong> —</p>
    <p><a href="#grafo" data-focus-concept="${escapeHtml(concept.iri)}">Navegar para o conceito SKOS</a></p>
    <p><a href="#articulacoes" data-filter-concept-articulations="${escapeHtml(concept.qname)}">Recuperar articulações deste tipo</a></p>
  `);
  highlightGraph(iri);
}

function selectArticulation(iri) {
  const art = state.data.articulations.find((a) => a.iri === iri);
  if (!art) return;
  setDetail("articulation", iri);
  state.selectedArticulation = art;
  renderArticulationSummary();
  renderArticulationList();
  renderGraphTypeFilters();
  const returnLink = state.graphContext === "provenance" ? '<p><a href="#grafo" data-return-narrative="1">Retornar ao grafo narrativo-curatorial</a></p>' : "";
  renderGraphDetails(`
    <h3>${escapeHtml(art.qname || art.iri)}</h3>
    <p><strong>Classe:</strong> CuratorialNarrativeArticulation</p>
    <p><strong>IRI:</strong> <span class="clip">${escapeHtml(art.iri)}</span></p>
    <p><strong>Tipo:</strong> ${escapeHtml(preferredArticulationTypeLabel(art.type?.[0]) || "—")} (<span class="clip">${escapeHtml(art.type?.[0]?.qname || "—")}</span>)</p>
    <p><strong>Origem:</strong> ${escapeHtml(art.sourceObject?.[0]?.sequenceLabel || art.sourceObject?.[0]?.title || art.sourceObject?.[0]?.qname || "—")}<br><span class="tiny">${escapeHtml(art.sourceObject?.[0]?.iri || "—")}</span></p>
    <p><strong>Destino:</strong> ${escapeHtml(art.targetObject?.[0]?.sequenceLabel || art.targetObject?.[0]?.title || art.targetObject?.[0]?.qname || "—")}<br><span class="tiny">${escapeHtml(art.targetObject?.[0]?.iri || "—")}</span></p>
    <p><strong>Narrativa:</strong> ${escapeHtml(state.data.narrative.title)}<br><span class="tiny">${escapeHtml(state.data.narrative.iri)}</span></p>
    <p class="clip"><strong>Justificativa:</strong> ${textOrDash(art.rationale)}</p>
    <p><strong>Autoria:</strong> ${escapeHtml(art.attributedTo.map((x) => x.qname || x.iri).join(", ") || "—")}</p>
    <p><strong>Data:</strong> ${escapeHtml(art.created.map((x) => x.value || x.qname || x.iri).join(", ") || "—")}</p>
    <p><a href="#grafo" data-explore-provenance="${escapeHtml(art.iri)}">Explorar proveniência desta entidade</a></p>
    <p><a href="#grafo" data-focus-object="${escapeHtml(art.sourceObject?.[0]?.iri || "")}">Navegar para o objeto de origem</a></p>
    <p><a href="#grafo" data-focus-object="${escapeHtml(art.targetObject?.[0]?.iri || "")}">Navegar para o objeto de destino</a></p>
    <p><a href="#grafo" data-focus-concept="${escapeHtml(art.type?.[0]?.iri || "")}">Navegar para o conceito SKOS</a></p>
    <p><a href="#articulacoes" data-filter-concept-articulations="${escapeHtml(art.type?.[0]?.qname || "")}">Recuperar articulações deste tipo</a></p>
    <h4>Proveniência direta</h4>
    <ul>${art.derivedFrom.map((src) => `<li class="clip">${resourceHtml(src)}${src.mediaURL ? `<br><a href="${escapeHtml(src.mediaURL)}" target="_blank" rel="noreferrer">${escapeHtml(src.mediaURL)}</a>` : ""}</li>`).join("") || "<li>—</li>"}</ul>
    ${returnLink}
  `);
  highlightGraph(iri);
}

function highlightGraph(iri) {
  if (!state.graph) return;
  state.graph.elements().removeClass("selected");
  const ele = state.graph.getElementById(iri);
  if (ele && ele.length) {
    ele.addClass("selected");
    state.graph.center(ele);
  }
}

async function initialize() {
  const [narrative, objects, interpretations, articulations, schemes, graphs, manifest, selectionIndex, queries, validation] = await Promise.all([
    loadJson("narrative.json"),
    loadJson("objects.json"),
    loadJson("interpretations.json"),
    loadJson("articulations.json"),
    loadJson("skos-articulations.json"),
    Promise.all([loadJson("graph-simplified.json"), loadJson("graph-expanded.json")]),
    loadJson("manifest.json"),
    loadJson("selection-index.json"),
    loadJson("queries.json"),
    loadJson("validation-report.json").catch(() => null),
  ]);

  state.data = { narrative, objects, interpretations, articulations, schemes, graphs: { simplified: graphs[0], expanded: graphs[1] }, manifest, selectionIndex, queries, validation };
  q("#dataset-status").textContent = `Dados carregados — ${manifest.counts.objects} objetos, ${manifest.counts.interpretations} interpretações, ${manifest.counts.articulations} articulações`;
  renderNarrative(narrative);
  state.selectedObjects = [];
  state.focusedObjectIri = objects[0]?.iri || null;
  renderObjectList();
  renderObjectDetail(objects[0]);
  renderQueryControls();
  renderArticulationSummary();
  renderArticulationList();
  renderGraphTypeFilters();
  renderGraphLegend();
  initGraph();
  refreshGraph();
  renderDocumentation();
  bindEvents();
  if (validation) renderValidation(validation);
  focusObject(objects[0]?.iri);
  q("#graph-return-narrative").hidden = true;
  window.__TNT_DEBUG__ = {
    get graph() { return state.graph; },
    get state() { return state; },
    get data() { return state.data; },
  };
}

function renderDocumentation() {
  const counts = state.data?.manifest?.counts || {};
  q("#documentation").innerHTML = `
    <h3>Propósito do protótipo</h3>
    <p>Este protótipo experimental tem como propósito demonstrar o potencial das tecnologias da Web Semântica para a recuperação, exploração, visualização e disseminação de informações em Trajetos Narrativos Temáticos (TNTs), construídos a partir de objetos culturais digitais.</p>
    <p>Fundamentada em uma base de conhecimento representada em RDF, a aplicação possibilita explorar objetos culturais, interpretações e articulações narrativo-curatoriais, seus relacionamentos semânticos e a proveniência das decisões curatoriais, por meio de mecanismos interativos de busca, filtragem, navegação e visualização em grafos.</p>
    <p>Destina-se potencialmente a pesquisadores, curadores, profissionais da informação, educadores e demais interessados na exploração de acervos culturais digitais, favorecendo a compreensão das relações que estruturam uma narrativa e das evidências que fundamentam sua construção.</p>
    <p>O protótipo constitui também um experimento de aplicação de agentes de Inteligência Artificial Generativa no desenvolvimento de produtos informacionais fundamentados em tecnologias da Web Semântica, sob supervisão humana.</p>

    <h3>Dimensão do trajeto narrativo</h3>
    <div class="about-grid">
      <div class="metric"><strong>${counts.objects ?? "11"}</strong><span>objetos culturais</span></div>
      <div class="metric"><strong>${counts.interpretations ?? "11"}</strong><span>interpretações curatoriais</span></div>
      <div class="metric"><strong>${counts.articulations ?? "39"}</strong><span>articulações narrativo-curatoriais</span></div>
      <div class="metric"><strong>${counts.typesUsed ?? "9"}</strong><span>tipos de articulação utilizados</span></div>
    </div>

    <h3>Arquitetura tecnológica</h3>
    <div class="architecture-diagram">
      <div class="architecture-step"><span class="step-no">1</span><div><strong>Base de conhecimento RDF/Turtle</strong><br>TBox (ontologia OWL), ABox (instâncias) e CBox (vocabulários SKOS), com representação de proveniência em PROV-O. Turtle é a serialização dos dados RDF.</div></div>
      <div class="architecture-step"><span class="step-no">2</span><div><strong>Processamento semântico</strong><br>Python 3.14.6, RDFLib 7.1.4 e consultas SPARQL equivalentes às questões de competência aplicáveis, com operações programáticas determinísticas.</div></div>
      <div class="architecture-step"><span class="step-no">3</span><div><strong>Dados estruturados derivados</strong><br>JSON, gerado previamente a partir da base RDF.</div></div>
      <div class="architecture-step"><span class="step-no">4</span><div><strong>Interface de exploração semântica</strong><br>HTML, CSS, JavaScript e Cytoscape.js 3.30.4.</div></div>
      <div class="architecture-step"><span class="step-no">5</span><div><strong>Disseminação na Web</strong><br>GitHub e GitHub Pages — arquitetura de publicação estática.</div></div>
    </div>

    <h3>Papel da Inteligência Artificial Generativa</h3>
    <p>O protótipo foi desenvolvido com o auxílio do agente de Inteligência Artificial Generativa OpenCode, utilizando o modelo GPT-5.4 mini, sob supervisão e validação humana. A recuperação da informação ocorre por mecanismos determinísticos, fundamentados nos dados RDF, sem geração de conteúdo curatorial por modelos de linguagem durante a utilização da interface.</p>

    <h3>Materiais científicos e técnicos</h3>
    <p><a href="https://github.com/CientistaSemNome/tnt-materials" target="_blank" rel="noreferrer">Repositório da ontologia, dados RDF, vocabulários controlados e consultas SPARQL</a></p>
    <p>As questões de competência e as consultas SPARQL da pesquisa, originalmente avaliadas no GraphDB, orientaram a implementação da recuperação da informação. O pipeline utiliza consultas SPARQL equivalentes e operações determinísticas sobre os dados RDF; a interface explora os dados JSON derivados, sem depender de um servidor GraphDB ou de um modelo de linguagem em tempo de execução.</p>

    <h3>Créditos institucionais</h3>
    <div class="credits-list">
      <p><strong>Concepção e desenvolvimento:</strong> Daniela Lucas da Silva Lemos.</p>
      <p><strong>Pesquisa e fundamentação científico-conceitual:</strong> Daniela Lucas da Silva Lemos e Matheus Bono Canuto.</p>
      <p><strong>Supervisão de pós-doutorado:</strong> Renato Rocha Souza — Universidade de Viena.</p>
      <p><strong>Vinculação institucional:</strong> Universidade Federal do Espírito Santo (UFES).</p>
      <p><strong>Apoio financeiro:</strong> Fundação de Amparo à Pesquisa e Inovação do Espírito Santo (FAPES) — Termo de Outorga nº 1129/2025.</p>
    </div>
    <img src="./assets/fapes-goves.webp" alt="FAPES e Governo do Estado do Espírito Santo" style="display:block;width:100%;max-width:560px;height:auto;margin:1.25rem 0 0;">
  `;
}

function renderValidation(report) {
  const ok = report.ok ? "verificado" : "com pendências";
  q("#validation").innerHTML = `
    <h3>Avaliação do protótipo</h3>
    <p><strong>Status automatizado:</strong> ${ok}</p>
    <p>O processo de avaliação incluiu testes automatizados com pytest 8.3.4, testes funcionais no navegador, inspeção humana e auditoria de rastreabilidade entre questões de competência, base RDF, pipeline e interface. A auditoria classificou como atendidas as 13 questões aplicáveis ao protótipo (QC1–QC5 e QC7–QC14). A QC6 não foi demonstrada empiricamente, pois requer narrativas distintas e o recorte contém apenas um TNT.</p>
    <p>A avaliação humana confirmou funcionalidades centrais de navegação, filtragem, inspeção e visualização, com ressalvas quanto à legibilidade de alguns grafos e à representação gráfica parcial da proveniência. Os resultados dizem respeito ao recorte experimental e não constituem validação lógica exaustiva da ontologia.</p>
  `;
}

function bindEvents() {
  document.addEventListener("click", (evt) => {
    const returnNarrative = evt.target?.closest?.("[data-return-narrative]");
    if (returnNarrative) {
      evt.preventDefault();
      restoreNarrativeContext();
      return;
    }
    const focusObjectIri = evt.target?.closest?.("[data-focus-object]")?.dataset?.focusObject;
    if (focusObjectIri) {
      evt.preventDefault();
      if (state.data.objects.some((o) => o.iri === focusObjectIri)) {
        focusObject(focusObjectIri);
        document.querySelector("#objetos")?.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (state.data.articulations.some((a) => a.iri === focusObjectIri)) {
        selectArticulation(focusObjectIri);
        document.querySelector("#grafo")?.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (state.data.interpretations.some((i) => i.iri === focusObjectIri)) {
        selectInterpretation(focusObjectIri);
        document.querySelector("#grafo")?.scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        focusObject(focusObjectIri);
      }
      return;
    }
    const openTextIri = evt.target?.closest?.("[data-open-interpretation-text]")?.dataset?.openInterpretationText;
    if (openTextIri) {
      evt.preventDefault();
      const interp = state.data.interpretations.find((i) => i.iri === openTextIri);
      const objectIri = interp?.interpretsObject?.[0]?.iri;
      if (objectIri) {
        focusObject(objectIri);
        document.querySelector("#objetos")?.scrollIntoView({ behavior: "smooth", block: "start" });
        document.getElementById(`interpretation-${domId(objectIri)}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        selectInterpretation(openTextIri);
        document.querySelector("#grafo")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }
    const provenanceIri = evt.target?.closest?.("[data-explore-provenance]")?.dataset?.exploreProvenance;
    if (provenanceIri) {
      evt.preventDefault();
      openProvenance(provenanceIri);
      document.querySelector("#grafo")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const conceptIri = evt.target?.closest?.("[data-focus-concept]")?.dataset?.focusConcept;
    if (conceptIri) {
      evt.preventDefault();
      const concept = state.data.schemes.concepts?.find((c) => c.iri === conceptIri) || state.data.articulations.find((a) => a.type?.[0]?.iri === conceptIri)?.type?.[0];
      if (concept) {
        selectConcept(concept.iri);
        document.querySelector("#grafo")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }
    const filterConceptArticulations = evt.target?.closest?.("[data-filter-concept-articulations]")?.dataset?.filterConceptArticulations;
    if (filterConceptArticulations) {
      evt.preventDefault();
      const concept = state.data.schemes.concepts?.find((c) => c.qname === filterConceptArticulations || c.iri === filterConceptArticulations)
        || state.data.articulations.find((a) => a.type?.[0]?.qname === filterConceptArticulations || a.type?.[0]?.iri === filterConceptArticulations)?.type?.[0];
      if (concept) {
        setTypeFilter(concept.qname);
        document.querySelector("#articulacoes")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }
    const interpretationIri = evt.target?.closest?.("[data-open-interpretation]")?.dataset?.openInterpretation;
    if (interpretationIri) {
      evt.preventDefault();
      const interp = state.data.interpretations.find((i) => i.iri === interpretationIri);
      if (interp?.interpretsObject?.[0]?.iri) {
        focusObject(interp.interpretsObject[0].iri);
        document.querySelector("#objetos")?.scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        selectInterpretation(interpretationIri);
        document.querySelector("#grafo")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  });
  q("#object-search").addEventListener("input", (e) => {
    state.searchObjects = e.target.value;
    renderObjectList();
  });
  q("#object-order").addEventListener("change", (e) => {
    state.objectOrder = e.target.value;
    renderObjectList();
  });
  q("#articulation-search").addEventListener("input", (e) => {
    state.searchArticulations = e.target.value;
    renderArticulationList();
  });
  q("#articulation-type-filter").addEventListener("change", (e) => setTypeFilter(e.target.value));
  queryControlGroups().forEach((group) => {
    group.type.addEventListener("change", (e) => setTypeFilter(e.target.value));
    group.object1.addEventListener("change", (e) => {
      const value = e.target.value || "";
      const second = state.selectedObjects[1] || "";
      setQueryObjects([value, second === value ? "" : second]);
    });
    group.object2.addEventListener("change", (e) => {
      const value = e.target.value || "";
      const first = state.selectedObjects[0] || "";
      setQueryObjects([first === value ? "" : first, value]);
    });
  });
  q("#apply-query").addEventListener("click", () => {
    state.graphContext = "narrative";
    state.provenanceFocus = null;
    q("#graph-return-narrative").hidden = true;
    refreshGraph();
    document.querySelector("#grafo")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  q("#graph-apply-query").addEventListener("click", () => {
    state.graphContext = "narrative";
    state.provenanceFocus = null;
    q("#graph-return-narrative").hidden = true;
    refreshGraph();
    document.querySelector("#grafo")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  q("#clear-query").addEventListener("click", () => clearQuerySelection());
  q("#graph-clear-query").addEventListener("click", () => clearQuerySelection());
  q("#clear-filters").addEventListener("click", () => clearAllFilters());
  q("#graph-clear-filters").addEventListener("click", () => clearAllFilters());
  q("#clear-selection").addEventListener("click", () => clearQuerySelection());
  qa("input[name='graph-mode']").forEach((input) => {
    input.addEventListener("change", (e) => setGraphMode(e.target.value));
    input.addEventListener("input", (e) => setGraphMode(e.target.value));
  });
  q("#graph-show-interpretations").addEventListener("change", (e) => {
    state.showInterpretations = e.target.checked;
    refreshGraph();
  });
  q("#graph-fit-graph").addEventListener("click", () => fitGraph());
  q("#graph-return-narrative").addEventListener("click", () => restoreNarrativeContext());
}

initialize().catch((error) => {
  console.error(error);
  q("#dataset-status").textContent = "Falha ao carregar dados";
  q("#narrative-card").innerHTML = `<p>Erro: ${escapeHtml(error.message)}</p>`;
});
