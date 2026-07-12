(() => {
  "use strict";

  /* ---------------------------------- Theme ---------------------------------- */

  const root = document.documentElement;
  const storedTheme = localStorage.getItem("ra-theme");
  if (storedTheme) root.dataset.theme = storedTheme;

  document.getElementById("theme-toggle").addEventListener("click", () => {
    const current = root.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const next = current === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    localStorage.setItem("ra-theme", next);
  });

  /* ---------------------------------- Helpers ---------------------------------- */

  const escapeHtml = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const first = (obj, keys, fallback = "") => {
    for (const k of keys) {
      if (obj && obj[k] !== undefined && obj[k] !== null && obj[k] !== "") return obj[k];
    }
    return fallback;
  };

  const priorityBadgeClass = (value) => {
    const v = String(value || "").toLowerCase();
    if (v.includes("critical")) return "badge-critical";
    if (v.includes("high") || v.includes("blocker") || v.includes("major")) return "badge-high";
    if (v.includes("medium") || v.includes("moderate")) return "badge-medium";
    if (v.includes("low") || v.includes("minor") || v.includes("trivial")) return "badge-low";
    return "badge-neutral";
  };

  const badge = (label, cls) =>
    label ? `<span class="badge ${cls}"><span class="badge-dot"></span>${escapeHtml(label)}</span>` : "";

  const asList = (value) => {
    if (Array.isArray(value)) return value;
    if (value === undefined || value === null || value === "") return [];
    return [value];
  };

  /* ---------------------------------- Form submission ---------------------------------- */

  const form = document.getElementById("generate-form");
  const generateBtn = document.getElementById("generate-btn");
  const btnLabel = generateBtn.querySelector(".btn-label");
  const btnSpinner = generateBtn.querySelector(".btn-spinner");
  const progressLog = document.getElementById("progress-log");
  const errorBanner = document.getElementById("error-banner");
  const emptyState = document.getElementById("empty-state");
  const resultsEl = document.getElementById("results");

  let lastPayload = null;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorBanner.hidden = true;
    progressLog.hidden = false;
    progressLog.textContent = "Sending request...";
    generateBtn.disabled = true;
    btnLabel.textContent = "Generating...";
    btnSpinner.hidden = false;

    const payload = {
      project: document.getElementById("project").value.trim(),
      module: document.getElementById("module").value.trim(),
      feature_name: document.getElementById("feature_name").value.trim(),
      domain: document.getElementById("domain").value.trim(),
      feature_description: document.getElementById("feature_description").value.trim(),
    };

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json();

      if (body.progress && body.progress.length) {
        progressLog.textContent = body.progress.join("\n");
      }

      if (!res.ok) {
        throw new Error(body.error || `Request failed with status ${res.status}`);
      }

      lastPayload = body;
      renderResults(body, payload);
      emptyState.hidden = true;
      resultsEl.hidden = false;
      resultsEl.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      errorBanner.hidden = false;
      errorBanner.textContent = err.message || "Something went wrong.";
    } finally {
      generateBtn.disabled = false;
      btnLabel.textContent = "Generate Artifacts";
      btnSpinner.hidden = true;
    }
  });

  document.getElementById("download-json").addEventListener("click", () => {
    if (!lastPayload) return;
    const blob = new Blob([JSON.stringify(lastPayload.data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = lastPayload.saved_as || "requirement-analysis.json";
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById("expand-all").addEventListener("click", () => {
    document.querySelectorAll("#requirement-tree details").forEach((d) => (d.open = true));
  });
  document.getElementById("collapse-all").addEventListener("click", () => {
    document.querySelectorAll("#requirement-tree details").forEach((d) => (d.open = false));
  });

  /* ---------------------------------- Rendering ---------------------------------- */

  function renderResults(body, inputPayload) {
    const data = body.data || {};

    document.getElementById("results-panel-title").textContent = data.feature || inputPayload.feature_name;
    document.getElementById("result-meta").textContent =
      `${data.project || inputPayload.project} • ${data.module || inputPayload.module} • ${data.domain || inputPayload.domain || ""}`;

    renderStatTiles(data, body);
    renderText("business-summary", data.business_summary);
    renderChipList("assumptions-list", asList(data.assumptions));
    renderChipList("clarifications-list", asList(data.clarifications_needed));
    renderChipList("nfr-list", asList(data.non_functional_requirements).map(formatNfr));

    const graph = buildGraph(data);
    renderRequirementTree(graph);
    renderMatrix(graph);
  }

  function formatNfr(item) {
    if (typeof item === "string") return item;
    if (item && typeof item === "object") {
      const id = first(item, ["id"], "");
      const text = first(item, ["description", "title", "requirement", "text"], JSON.stringify(item));
      return id ? `${id}: ${text}` : text;
    }
    return String(item);
  }

  function renderText(elId, value) {
    const el = document.getElementById(elId);
    el.textContent = value || "Not provided.";
  }

  function renderChipList(elId, items) {
    const el = document.getElementById(elId);
    el.innerHTML = items
      .map((item) => `<li>${escapeHtml(typeof item === "string" ? item : JSON.stringify(item))}</li>`)
      .join("");
  }

  function renderStatTiles(data, body) {
    const el = document.getElementById("stat-tiles");
    const summary = data.validation_summary || {};
    const stories = data.user_stories || [];

    const confidenceValues = stories
      .map((s) => Number(first(s, ["confidence_score"], null)))
      .filter((v) => !Number.isNaN(v) && v !== null);
    const avgConfidence =
      summary.overall_confidence ??
      (confidenceValues.length ? confidenceValues.reduce((a, b) => a + b, 0) / confidenceValues.length : null);

    const tiles = [
      { label: "Functional requirements", value: (data.functional_requirements || []).length },
      { label: "User stories", value: stories.length },
      { label: "Acceptance criteria", value: (data.acceptance_criteria || []).length },
      { label: "Test cases", value: (data.test_cases || []).length },
      {
        label: "Overall confidence",
        value: avgConfidence !== null ? `${Math.round(avgConfidence * 100)}%` : "—",
        meter: avgConfidence,
      },
      {
        label: "Duplicate test cases",
        value: (body.duplicate_test_case_ids || []).length,
        tone: (body.duplicate_test_case_ids || []).length ? "critical" : "good",
      },
      {
        label: "Missing traceability",
        value: body.missing_traceability_count || 0,
        tone: body.missing_traceability_count ? "warning" : "good",
      },
      {
        label: "Needs clarification",
        value: (body.low_confidence_story_ids || []).length,
        tone: (body.low_confidence_story_ids || []).length ? "warning" : "good",
      },
    ];

    const tpl = document.getElementById("tpl-stat-tile");
    el.innerHTML = "";
    tiles.forEach((tile) => {
      const node = tpl.content.cloneNode(true);
      node.querySelector(".stat-label").textContent = tile.label;
      const valueEl = node.querySelector(".stat-value");
      valueEl.textContent = tile.value;
      if (tile.tone) valueEl.classList.add(`stat-${tile.tone}`);

      if (typeof tile.meter === "number") {
        const meterEl = node.querySelector(".stat-meter");
        const fillEl = node.querySelector(".stat-meter-fill");
        meterEl.hidden = false;
        fillEl.style.width = `${Math.round(tile.meter * 100)}%`;
        if (tile.meter < 0.5) fillEl.classList.add("stat-critical");
        else if (tile.meter < 0.75) fillEl.classList.add("stat-warning");
      }
      el.appendChild(node);
    });
  }

  /* ---------------------------------- Traceability graph ---------------------------------- */

  function buildGraph(data) {
    const fr = data.functional_requirements || [];
    const us = data.user_stories || [];
    const ac = data.acceptance_criteria || [];
    const tc = data.test_cases || [];
    const rawMatrix = data.traceability_matrix || [];

    const matrix = rawMatrix.map((m) => ({
      requirement_id: first(m, ["requirement_id", "req_id", "functional_requirement_id", "fr_id"]),
      user_story_id: first(m, ["user_story_id", "us_id", "story_id"]),
      acceptance_criteria_id: first(m, ["acceptance_criteria_id", "ac_id"]),
      test_case_id: first(m, ["test_case_id", "tc_id", "testcase_id"]),
    }));

    const frIds = new Set(fr.map((r) => r.id));
    const usIds = new Set(us.map((r) => r.id));
    const acIds = new Set(ac.map((r) => r.id));

    const resolveParentId = (child, directKeys, matrixChildField, matrixParentField, validIds) => {
      const direct = first(child, directKeys);
      if (direct && (!validIds || validIds.has(direct))) return direct;
      const viaMatrix = matrix.find((m) => m[matrixChildField] === child.id && m[matrixParentField]);
      if (viaMatrix) return viaMatrix[matrixParentField];
      return direct || null;
    };

    us.forEach((s) => {
      s._requirementId = resolveParentId(s, ["requirement_id", "req_id"], "user_story_id", "requirement_id", frIds);
    });
    ac.forEach((a) => {
      a._userStoryId = resolveParentId(a, ["user_story_id", "us_id"], "acceptance_criteria_id", "user_story_id", usIds);
      a._requirementId = a.requirement_id || resolveParentId(a, ["requirement_id"], "acceptance_criteria_id", "requirement_id", frIds);
    });
    tc.forEach((t) => {
      t._acceptanceCriteriaId = resolveParentId(t, ["acceptance_criteria_id", "ac_id"], "test_case_id", "acceptance_criteria_id", acIds);
    });

    const storiesByReq = new Map();
    us.forEach((s) => {
      const key = s._requirementId || "__unlinked__";
      if (!storiesByReq.has(key)) storiesByReq.set(key, []);
      storiesByReq.get(key).push(s);
    });

    const acByStory = new Map();
    ac.forEach((a) => {
      const key = a._userStoryId || "__unlinked__";
      if (!acByStory.has(key)) acByStory.set(key, []);
      acByStory.get(key).push(a);
    });

    const tcByAc = new Map();
    tc.forEach((t) => {
      const key = t._acceptanceCriteriaId || "__unlinked__";
      if (!tcByAc.has(key)) tcByAc.set(key, []);
      tcByAc.get(key).push(t);
    });

    return { fr, us, ac, tc, matrix, storiesByReq, acByStory, tcByAc };
  }

  /* ---------------------------------- Requirement tree ---------------------------------- */

  function renderRequirementTree(graph) {
    const container = document.getElementById("requirement-tree");
    const { fr, storiesByReq, acByStory, tcByAc } = graph;

    if (!fr.length) {
      container.innerHTML = `<p class="body-text">No functional requirements were returned.</p>`;
      return;
    }

    container.innerHTML = fr.map((req) => renderRequirementCard(req, storiesByReq, acByStory, tcByAc)).join("");
  }

  function renderRequirementCard(req, storiesByReq, acByStory, tcByAc) {
    const explicitTitle = first(req, ["title", "name", "requirement"], "");
    const desc = first(req, ["description", "details"], "");
    const justification = first(req, ["justification", "rationale"], "");
    const title = explicitTitle || desc || "Untitled requirement";
    const priority = first(req, ["priority"], "");
    const stories = storiesByReq.get(req.id) || [];

    return `
      <details class="req-card" open>
        <summary>
          <svg class="chevron" viewBox="0 0 24 24" fill="none"><path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <div class="req-summary-text">
            <span class="req-id">${escapeHtml(req.id || "")}</span>
            <span class="req-title">${escapeHtml(title)}</span>
          </div>
          ${badge(priority, priorityBadgeClass(priority))}
          ${badge(`${stories.length} ${stories.length === 1 ? "story" : "stories"}`, "badge-neutral")}
        </summary>
        <div class="req-body">
          ${explicitTitle && desc ? `<p class="req-desc">${escapeHtml(desc)}</p>` : ""}
          ${justification ? `<p class="req-desc"><b>Why:</b> ${escapeHtml(justification)}</p>` : ""}
          <div class="story-list">
            ${stories.length ? stories.map((s) => renderStoryCard(s, acByStory, tcByAc)).join("") : `<p class="body-text">No linked user stories.</p>`}
          </div>
        </div>
      </details>`;
  }

  function renderStoryCard(story, acByStory, tcByAc) {
    const title = first(story, ["title", "name"], "Untitled story");
    const desc = first(story, ["description"], "");
    const persona = first(story, ["persona"], "—");
    const businessValue = first(story, ["business_value"], "—");
    const priority = first(story, ["priority"], "");
    const points = first(story, ["story_points"], "—");
    const confidence = story.confidence_score;
    const needsClarification = story.needs_clarification === true || (typeof confidence === "number" && confidence < 0.75);
    const criteria = acByStory.get(story.id) || [];

    return `
      <details class="story-card">
        <summary>
          <svg class="chevron" viewBox="0 0 24 24" fill="none"><path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <div class="story-summary-text">
            <span class="story-id">${escapeHtml(story.id || "")}</span>
            <span class="story-title">${escapeHtml(title)}</span>
          </div>
          ${badge(priority, priorityBadgeClass(priority))}
          ${typeof confidence === "number" ? badge(`${Math.round(confidence * 100)}% confidence`, confidence < 0.75 ? "badge-high" : "badge-good") : ""}
          ${needsClarification ? badge("Needs clarification", "badge-critical") : ""}
        </summary>
        <div class="story-body">
          ${desc ? `<p class="req-desc">${escapeHtml(desc)}</p>` : ""}
          <div class="story-meta-row">
            <div><span>Persona</span>${escapeHtml(persona)}</div>
            <div><span>Business value</span>${escapeHtml(businessValue)}</div>
            <div><span>Story points</span>${escapeHtml(points)}</div>
          </div>
          ${criteria.length ? criteria.map((ac) => renderAcceptanceCriterion(ac, tcByAc)).join("") : `<p class="body-text">No linked acceptance criteria.</p>`}
        </div>
      </details>`;
  }

  function renderAcceptanceCriterion(ac, tcByAc) {
    const given = first(ac, ["given"], "");
    const when = first(ac, ["when"], "");
    const then = first(ac, ["then"], "");
    const cases = tcByAc.get(ac.id) || [];

    return `
      <div class="ac-block">
        <div class="ac-block-header">
          <span class="ac-id">${escapeHtml(ac.id || "")}</span>
          ${badge(`${cases.length} test ${cases.length === 1 ? "case" : "cases"}`, "badge-neutral")}
        </div>
        <p class="ac-gwt"><b>Given</b> ${escapeHtml(given)}<br><b>When</b> ${escapeHtml(when)}<br><b>Then</b> ${escapeHtml(then)}</p>
        ${cases.length ? renderTestCaseTable(cases, ac.id) : ""}
      </div>`;
  }

  function renderTestCaseTable(cases, acId) {
    const categories = [...new Set(cases.map((c) => first(c, ["category"], "General")))];
    const tableId = `tc-table-${acId}`;

    const rows = cases
      .map((tc) => {
        const category = first(tc, ["category"], "General");
        const priority = first(tc, ["priority"], "");
        const severity = first(tc, ["severity"], "");
        const steps = asList(first(tc, ["steps", "execution_steps"], []));
        const tags = asList(tc.tags);
        const automation = String(first(tc, ["automation_candidate"], "")).toLowerCase();
        const isAutomatable = automation === "yes" || automation === "true";

        return `
        <tr data-category="${escapeHtml(category)}">
          <td class="tc-title-cell">
            <div>${escapeHtml(tc.id || "")}</div>
            <div>${escapeHtml(first(tc, ["title"], "Untitled"))}</div>
          </td>
          <td>${badge(category, "badge-neutral")}</td>
          <td>${badge(priority, priorityBadgeClass(priority))}</td>
          <td>${badge(severity, priorityBadgeClass(severity))}</td>
          <td class="tc-steps-cell">${steps.length ? escapeHtml(steps.map((s, i) => `${i + 1}. ${typeof s === "string" ? s : JSON.stringify(s)}`).join("\n")) : escapeHtml(first(tc, ["description"], ""))}</td>
          <td class="tc-steps-cell">${escapeHtml(first(tc, ["expected_result"], ""))}</td>
          <td><span class="${isAutomatable ? "automation-yes" : "automation-no"}">${isAutomatable ? "Yes" : "No"}</span></td>
          <td><div class="tc-tags">${tags.map((t) => `<span class="tc-tag">${escapeHtml(t)}</span>`).join("")}</div></td>
        </tr>`;
      })
      .join("");

    return `
      <div class="tc-toolbar" data-target="${tableId}">
        <button type="button" class="tc-filter-chip active" data-filter="all">All (${cases.length})</button>
        ${categories.map((cat) => `<button type="button" class="tc-filter-chip" data-filter="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`).join("")}
      </div>
      <div class="table-scroll">
        <table class="data-table" id="${tableId}">
          <thead>
            <tr>
              <th>Test Case</th><th>Category</th><th>Priority</th><th>Severity</th>
              <th>Steps</th><th>Expected Result</th><th>Automatable</th><th>Tags</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  // Delegate filter-chip clicks (content is rendered dynamically).
  document.getElementById("requirement-tree").addEventListener("click", (e) => {
    const chip = e.target.closest(".tc-filter-chip");
    if (!chip) return;
    const toolbar = chip.closest(".tc-toolbar");
    const table = document.getElementById(toolbar.dataset.target);
    toolbar.querySelectorAll(".tc-filter-chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    const filter = chip.dataset.filter;
    table.querySelectorAll("tbody tr").forEach((row) => {
      row.hidden = filter !== "all" && row.dataset.category !== filter;
    });
  });

  /* ---------------------------------- Traceability matrix table ---------------------------------- */

  function renderMatrix(graph) {
    const tbody = document.querySelector("#matrix-table tbody");
    const rows = [];

    graph.fr.forEach((req) => {
      const stories = graph.storiesByReq.get(req.id) || [];
      if (!stories.length) {
        rows.push([req.id, "—", "—", "—"]);
        return;
      }
      stories.forEach((story) => {
        const criteria = graph.acByStory.get(story.id) || [];
        if (!criteria.length) {
          rows.push([req.id, story.id, "—", "—"]);
          return;
        }
        criteria.forEach((ac) => {
          const cases = graph.tcByAc.get(ac.id) || [];
          if (!cases.length) {
            rows.push([req.id, story.id, ac.id, "—"]);
            return;
          }
          cases.forEach((tc) => rows.push([req.id, story.id, ac.id, tc.id]));
        });
      });
    });

    tbody.innerHTML = rows
      .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`)
      .join("");
  }
})();
