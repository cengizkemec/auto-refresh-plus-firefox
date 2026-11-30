"use strict";

const $ = (id) => document.getElementById(id);

const RULES_KEY = "autoStartRules";
const UI_LOCALE = browser.i18n.getUILanguage() || "en-US";

function t(key, substitutions) {
  const message = browser.i18n.getMessage(key, substitutions);
  return message || key;
}

const els = {
  tabTitle: $("tab-title"),
  statePill: $("state-pill"),
  statusCard: $("status-card"),
  ring: $("ring"),
  countdown: $("countdown"),
  ringLabel: $("ring-label"),
  statusTitle: $("status-title"),
  statusSub: $("status-sub"),
  statusRule: $("status-rule"),
  reloads: $("reloads"),
  form: $("settings-form"),
  fields: $("settings-fields"),
  intervalBlock: $("interval-block"),
  presets: $("presets"),
  interval: $("interval"),
  random: $("random"),
  randomRow: $("random-row"),
  min: $("min"),
  max: $("max"),
  bypassCache: $("bypass-cache"),
  error: $("error"),
  toggle: $("toggle"),
  refreshNow: $("refresh-now"),
  rulesCard: $("rules-card"),
  rulesToggle: $("rules-toggle"),
  rulesBody: $("rules-body"),
  rulesSummary: $("rules-summary"),
  rulesList: $("rules-list"),
  rulesEmpty: $("rules-empty"),
  ruleForm: $("rule-form"),
  ruleUrl: $("rule-url"),
  ruleSeconds: $("rule-seconds"),
  ruleUseCurrent: $("rule-use-current"),
  ruleAdd: $("rule-add"),
  ruleError: $("rule-error"),
  ruleStatus: $("rule-status")
};

let tabId = null;
let tabUrl = "";
let currentState = null;
let pollTimer = null;
let pollInFlight = false;
let actionError = "";
let rules = [];
let rulesExpanded = false;
let ruleStatusTimer = null;

/* ------------------------------------------------------------------ */
/* Yerelleştirme                                                       */
/* ------------------------------------------------------------------ */

function localizeStaticUi() {
  const language = browser.i18n.getUILanguage() || "en";
  document.documentElement.lang = language.split(/[-_]/)[0];
  document.title = t("extensionName");

  for (const node of document.querySelectorAll("[data-i18n]")) {
    const key = node.dataset.i18n;
    const message = t(key);
    if (message && message !== key) node.textContent = message;
  }

  for (const node of document.querySelectorAll("[data-i18n-placeholder]")) {
    const key = node.dataset.i18nPlaceholder;
    const message = t(key);
    if (message && message !== key) node.setAttribute("placeholder", message);
  }

  for (const node of document.querySelectorAll("[data-i18n-title]")) {
    const key = node.dataset.i18nTitle;
    const message = t(key);
    if (message && message !== key) node.setAttribute("title", message);
  }

  for (const node of document.querySelectorAll("[data-i18n-aria-label]")) {
    const key = node.dataset.i18nAriaLabel;
    const message = t(key);
    if (message && message !== key) node.setAttribute("aria-label", message);
  }

  for (const button of els.presets.querySelectorAll("button[data-seconds]")) {
    button.textContent = formatShort(Number(button.dataset.seconds));
  }
}

/* ------------------------------------------------------------------ */
/* Yardımcılar                                                         */
/* ------------------------------------------------------------------ */

function send(message) {
  return browser.runtime.sendMessage(message).catch((error) => {
    console.warn("Auto Refresh Plus: mesaj gönderilemedi", error);
    return null;
  });
}

function truncate(text, maxLength) {
  if (!text) return "";
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

function isRestrictedUrl(url) {
  return /^(about|moz-extension|chrome|resource|view-source|data):/i.test(url || "");
}

function toInt(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function formatClock(seconds) {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

function formatShort(seconds) {
  const value = Math.max(1, Math.round(Number(seconds) || 1));

  if (value < 60) {
    return t("durationSeconds", [String(value)]);
  }

  if (value < 3600) {
    const minutes = Math.floor(value / 60);
    const rest = value % 60;
    return rest === 0
      ? t("durationMinutes", [String(minutes)])
      : t("durationMinutesSeconds", [String(minutes), String(rest)]);
  }

  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  return minutes === 0
    ? t("durationHours", [String(hours)])
    : t("durationHoursMinutes", [String(hours), String(minutes)]);
}

/* ------------------------------------------------------------------ */
/* Otomatik başlatma kuralları                                         */
/* ------------------------------------------------------------------ */

function uid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeRulePattern(value) {
  return String(value || "").trim().slice(0, 2048);
}

function ruleKey(pattern) {
  return normalizeRulePattern(pattern)
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "");
}

function normalizeRule(item, seen) {
  if (!item || typeof item !== "object") return null;

  const pattern = normalizeRulePattern(item.pattern);
  if (!pattern) return null;

  let id = typeof item.id === "string" && item.id.length > 0 ? item.id : null;
  if (!id || seen.has(id)) id = uid();
  seen.add(id);

  const seconds = toInt(item.seconds);

  return {
    id,
    pattern,
    seconds: Number.isFinite(seconds)
      ? Math.min(86400, Math.max(1, seconds))
      : 30,
    enabled: item.enabled !== false,
    createdAt:
      typeof item.createdAt === "number" && Number.isFinite(item.createdAt)
        ? item.createdAt
        : Date.now()
  };
}

function normalizeRules(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const next = [];

  for (const item of list) {
    const rule = normalizeRule(item, seen);
    if (rule) next.push(rule);
  }

  return next;
}

async function loadRules() {
  try {
    const data = await browser.storage.local.get({ [RULES_KEY]: [] });
    rules = normalizeRules(data[RULES_KEY]);
  } catch (error) {
    console.warn("Auto Refresh Plus: kurallar okunamadı", error);
    rules = [];
  }

  renderRules();
  if (currentState) render(currentState);
}

async function persistRules(next) {
  const previous = rules;
  rules = next;

  try {
    await browser.storage.local.set({ [RULES_KEY]: rules });
    renderRules();
    return true;
  } catch (error) {
    console.warn("Auto Refresh Plus: kurallar kaydedilemedi", error);
    rules = previous;
    renderRules();
    showRuleError(t("errorRuleSave"));
    return false;
  }
}

function buildRuleItem(rule) {
  const item = document.createElement("li");
  item.className = `rule-item${rule.enabled ? "" : " is-paused"}`;
  item.dataset.id = rule.id;

  const main = document.createElement("div");
  main.className = "rule-item-main";

  const pattern = document.createElement("p");
  pattern.className = "rule-pattern";
  pattern.textContent = rule.pattern;
  pattern.title = rule.pattern;

  const meta = document.createElement("p");
  meta.className = "rule-meta";
  meta.textContent = rule.enabled
    ? t("ruleEvery", [formatShort(rule.seconds)])
    : t("rulePausedMeta", [formatShort(rule.seconds)]);

  main.append(pattern, meta);

  const actions = document.createElement("div");
  actions.className = "rule-actions";

  const toggleLabel = document.createElement("label");
  toggleLabel.className = "rule-switch";
  toggleLabel.title = rule.enabled ? t("rulePauseTitle") : t("ruleResumeTitle");
  toggleLabel.setAttribute("aria-label", toggleLabel.title);

  const toggle = document.createElement("input");
  toggle.type = "checkbox";
  toggle.checked = rule.enabled;
  toggle.dataset.action = "toggle";

  const switchSpan = document.createElement("span");
  switchSpan.className = "switch";
  switchSpan.setAttribute("aria-hidden", "true");

  toggleLabel.append(toggle, switchSpan);

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "rule-delete";
  remove.dataset.action = "delete";
  remove.textContent = "×";
  remove.title = t("ruleDeleteTitle");
  remove.setAttribute("aria-label", t("ruleDeleteTitle"));

  actions.append(toggleLabel, remove);
  item.append(main, actions);

  return item;
}

function renderRules() {
  if (rules.length === 0) {
    els.rulesSummary.textContent = t("rulesSummaryEmpty");
  } else if (rules.length === 1) {
    els.rulesSummary.textContent = t("rulesSummaryOne");
  } else {
    els.rulesSummary.textContent = t("rulesSummaryCount", [
      String(rules.length)
    ]);
  }

  els.rulesEmpty.hidden = rules.length > 0;
  els.rulesList.replaceChildren();

  for (const rule of rules) {
    els.rulesList.appendChild(buildRuleItem(rule));
  }
}

function setRulesExpanded(expanded) {
  rulesExpanded = expanded;
  els.rulesToggle.setAttribute("aria-expanded", String(expanded));
  els.rulesBody.hidden = !expanded;

  if (expanded) {
    window.setTimeout(() => {
      els.rulesCard.scrollIntoView({ block: "nearest" });
    }, 0);
  }
}

function clearRuleError() {
  els.ruleError.textContent = "";
  els.ruleError.hidden = true;
}

function showRuleError(message) {
  window.clearTimeout(ruleStatusTimer);
  els.ruleStatus.hidden = true;
  els.ruleError.textContent = message || t("errorUnexpected");
  els.ruleError.hidden = false;
}

function showRuleStatus(message) {
  window.clearTimeout(ruleStatusTimer);
  els.ruleStatus.textContent = message;
  els.ruleStatus.hidden = false;

  ruleStatusTimer = window.setTimeout(() => {
    els.ruleStatus.hidden = true;
  }, 2600);
}

async function addRule() {
  clearRuleError();

  const pattern = normalizeRulePattern(els.ruleUrl.value);
  const seconds = toInt(els.ruleSeconds.value);

  if (!pattern) {
    showRuleError(t("errorRulePattern"));
    els.ruleUrl.focus();
    return;
  }

  if (!Number.isFinite(seconds) || seconds < 1 || seconds > 86400) {
    showRuleError(t("errorRuleInterval"));
    els.ruleSeconds.focus();
    return;
  }

  const key = ruleKey(pattern);
  const existing = rules.find((rule) => ruleKey(rule.pattern) === key);
  let next = [];
  let status = "";

  if (existing) {
    next = rules.map((rule) =>
      rule.id === existing.id
        ? { ...rule, pattern, seconds, enabled: true }
        : rule
    );
    status = t("ruleStatusUpdated");
  } else {
    next = [
      ...rules,
      { id: uid(), pattern, seconds, enabled: true, createdAt: Date.now() }
    ];
    status = t("ruleStatusAdded");
  }

  els.ruleAdd.disabled = true;
  const saved = await persistRules(next);
  els.ruleAdd.disabled = false;
  if (!saved) return;

  els.ruleUrl.value = "";
  els.ruleUrl.focus();
  showRuleStatus(status);
}

async function deleteRule(id) {
  clearRuleError();

  const next = rules.filter((rule) => rule.id !== id);
  if (next.length === rules.length) return;

  const saved = await persistRules(next);
  if (saved) showRuleStatus(t("ruleStatusDeleted"));
}

async function toggleRule(id, enabled) {
  clearRuleError();

  const next = rules.map((rule) =>
    rule.id === id ? { ...rule, enabled } : rule
  );
  const saved = await persistRules(next);
  if (!saved) return;

  showRuleStatus(enabled ? t("ruleStatusEnabled") : t("ruleStatusPaused"));
}

function nextRefreshText(state) {
  const remaining = Number(state.remaining) || 0;
  if (remaining <= 0) return t("refreshingNow");
  if (!state.nextAt) return t("statusSubOff");

  const time = new Intl.DateTimeFormat(UI_LOCALE, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).format(new Date(state.nextAt));

  return t("nextRefresh", [time]);
}

/* ------------------------------------------------------------------ */
/* Hata gösterimi                                                      */
/* ------------------------------------------------------------------ */

function showActionError(message) {
  actionError = message || t("errorUnexpected");
  els.error.textContent = actionError;
  els.error.hidden = false;
}

function clearErrors() {
  actionError = "";
  els.error.textContent = "";
  els.error.hidden = true;
}

function syncStateError(state) {
  if (actionError) return;
  if (state && state.error) {
    els.error.textContent = state.error;
    els.error.hidden = false;
  } else {
    els.error.textContent = "";
    els.error.hidden = true;
  }
}

/* ------------------------------------------------------------------ */
/* Form                                                                */
/* ------------------------------------------------------------------ */

function updateRandomVisibility() {
  const random = els.random.checked;
  els.intervalBlock.hidden = random;
  els.randomRow.hidden = !random;
}

function updatePresetHighlight() {
  const interval = toInt(els.interval.value);
  const random = els.random.checked;

  for (const button of els.presets.querySelectorAll("button[data-seconds]")) {
    const seconds = Number(button.dataset.seconds);
    button.classList.toggle("is-active", !random && seconds === interval);
  }
}

function applyStateToForm(state) {
  const settings = state && state.active ? state : state && state.lastSettings;
  if (!settings) return;

  els.interval.value = String(settings.interval ?? 30);
  els.min.value = String(settings.min ?? 15);
  els.max.value = String(settings.max ?? 45);
  els.random.checked = settings.mode === "random";
  els.bypassCache.checked = Boolean(settings.bypassCache);

  updateRandomVisibility();
  updatePresetHighlight();
}

function readSettings() {
  return {
    mode: els.random.checked ? "random" : "fixed",
    interval: toInt(els.interval.value),
    min: toInt(els.min.value),
    max: toInt(els.max.value),
    bypassCache: els.bypassCache.checked
  };
}

function validateSettings(settings) {
  if (!Number.isFinite(settings.interval) || settings.interval < 1 || settings.interval > 86400) {
    return t("errorInvalidInterval");
  }

  if (settings.mode === "random") {
    if (
      !Number.isFinite(settings.min) ||
      !Number.isFinite(settings.max) ||
      settings.min < 1 ||
      settings.max > 86400
    ) {
      return t("errorInvalidRandomRange");
    }
    if (settings.min > settings.max) {
      return t("errorMinGreater");
    }
  }

  return null;
}

/* ------------------------------------------------------------------ */
/* Görünüm                                                             */
/* ------------------------------------------------------------------ */

function render(state) {
  if (!state) return;
  currentState = state;

  const active = Boolean(state.active);
  const restricted = isRestrictedUrl(tabUrl);

  els.statePill.textContent = active ? t("statusOn") : t("statusOff");
  els.statePill.classList.toggle("on", active);
  els.statusCard.classList.toggle("active", active);

  if (active) {
    const remaining = Math.max(0, Number(state.remaining) || 0);
    const duration = Math.max(0, Number(state.cycleDuration) || 0);
    const ratio = duration > 0 ? Math.min(1, remaining / duration) : 0;

    els.countdown.textContent = formatClock(remaining);
    els.ringLabel.textContent = t("ringRemaining");
    els.ring.style.setProperty("--progress", `${(ratio * 360).toFixed(1)}deg`);

    els.statusTitle.textContent =
      state.mode === "random"
        ? t("statusRandom", [String(state.min), String(state.max)])
        : t("statusEvery", [formatShort(state.interval)]);
    els.statusSub.textContent = nextRefreshText(state);
    const reloadCount = Number(state.reloads) || 0;
    els.reloads.textContent =
      reloadCount > 0
        ? reloadCount === 1
          ? t("reloadsCountOne")
          : t("reloadsCount", [String(reloadCount)])
        : t("neverRefreshed");

    els.toggle.textContent = t("stopButton");
    els.toggle.classList.add("is-stop");
    els.toggle.disabled = false;
  } else {
    els.countdown.textContent = "—";
    els.ringLabel.textContent = t("ringReady");
    els.ring.style.setProperty("--progress", "0deg");
    els.statusTitle.textContent = t("statusTitleOff");
    els.statusSub.textContent = restricted ? t("statusSubRestricted") : t("statusSubOff");
    els.reloads.textContent = "";
    els.toggle.textContent = t("startButton");
    els.toggle.classList.remove("is-stop");
    els.toggle.disabled = restricted;
  }

  els.fields.disabled = active || restricted;
  els.refreshNow.disabled = restricted;
  els.ruleUseCurrent.disabled = restricted || !tabUrl;

  const activeRule =
    active && state.source === "rule" && state.ruleId
      ? rules.find((rule) => rule.id === state.ruleId)
      : null;

  if (activeRule) {
    els.statusRule.textContent = t("statusRule", [
      truncate(activeRule.pattern, 52)
    ]);
    els.statusRule.hidden = false;
  } else {
    els.statusRule.textContent = "";
    els.statusRule.hidden = true;
  }

  syncStateError(state);
}

function renderUnavailable(message) {
  els.statePill.textContent = "—";
  els.statePill.classList.remove("on");
  els.statusCard.classList.remove("active");
  els.ring.style.setProperty("--progress", "0deg");
  els.countdown.textContent = "—";
  els.ringLabel.textContent = t("ringReady");
  els.statusTitle.textContent = t("unavailableTitle");
  els.statusSub.textContent = t("unavailableSub");
  els.statusRule.textContent = "";
  els.statusRule.hidden = true;
  els.reloads.textContent = "";
  els.fields.disabled = true;
  els.toggle.disabled = true;
  els.refreshNow.disabled = true;
  els.ruleUseCurrent.disabled = true;
  if (message) showActionError(message);
}

/* ------------------------------------------------------------------ */
/* Durum yenileme                                                      */
/* ------------------------------------------------------------------ */

async function refreshState() {
  if (tabId === null || pollInFlight) return;
  pollInFlight = true;

  try {
    const state = await send({ type: "arp:get-state", tabId });
    if (!state) return;

    const wasActive = Boolean(currentState && currentState.active);
    const isActive = Boolean(state.active);

    if (wasActive !== isActive) {
      applyStateToForm(state);
    }

    render(state);
  } finally {
    pollInFlight = false;
  }
}

function startPolling() {
  stopPolling();
  pollTimer = window.setInterval(() => {
    void refreshState();
  }, 500);
}

function stopPolling() {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

/* ------------------------------------------------------------------ */
/* Olaylar                                                             */
/* ------------------------------------------------------------------ */

function bindEvents() {
  els.form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (tabId === null) return;

    clearErrors();

    if (currentState && currentState.active) {
      els.toggle.disabled = true;
      const result = await send({ type: "arp:stop", tabId });

      if (result && result.ok && result.state) {
        currentState = result.state;
        applyStateToForm(result.state);
        render(result.state);
      } else {
        els.toggle.disabled = false;
        await refreshState();
        showActionError(result && result.error ? result.error : t("errorCannotStop"));
      }
      return;
    }

    const settings = readSettings();
    const problem = validateSettings(settings);
    if (problem) {
      showActionError(problem);
      return;
    }

    els.toggle.disabled = true;
    const result = await send({ type: "arp:start", tabId, settings });

    if (result && result.ok && result.state) {
      currentState = result.state;
      applyStateToForm(result.state);
      render(result.state);
    } else {
      els.toggle.disabled = false;
      await refreshState();
      showActionError(result && result.error ? result.error : t("errorCannotStart"));
    }
  });

  els.random.addEventListener("change", () => {
    updateRandomVisibility();
    updatePresetHighlight();
  });

  els.interval.addEventListener("input", updatePresetHighlight);

  els.presets.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-seconds]");
    if (!button || els.fields.disabled) return;

    els.interval.value = button.dataset.seconds;
    updatePresetHighlight();
  });

  els.refreshNow.addEventListener("click", async () => {
    if (tabId === null) return;

    clearErrors();
    els.refreshNow.disabled = true;

    const result = await send({ type: "arp:refresh-now", tabId });

    if (!result || result.ok !== true) {
      els.refreshNow.disabled = false;
      showActionError(result && result.error ? result.error : t("errorRefreshRequest"));
      return;
    }

    window.setTimeout(() => {
      els.refreshNow.disabled = false;
    }, 1200);
  });

  els.rulesToggle.addEventListener("click", () => {
    setRulesExpanded(!rulesExpanded);
  });

  els.ruleUseCurrent.addEventListener("click", () => {
    if (!tabUrl || isRestrictedUrl(tabUrl)) return;
    els.ruleUrl.value = tabUrl;
    els.ruleUrl.focus();
  });

  els.ruleForm.addEventListener("submit", (event) => {
    event.preventDefault();
    void addRule();
  });

  els.rulesList.addEventListener("click", (event) => {
    const button =
      event.target instanceof Element
        ? event.target.closest("button[data-action='delete']")
        : null;
    if (!button) return;

    const item = button.closest(".rule-item");
    if (item) void deleteRule(item.dataset.id);
  });

  els.rulesList.addEventListener("change", (event) => {
    const input =
      event.target instanceof Element
        ? event.target.closest("input[data-action='toggle']")
        : null;
    if (!input) return;

    const item = input.closest(".rule-item");
    if (item) void toggleRule(item.dataset.id, input.checked);
  });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[RULES_KEY]) {
      void loadRules();
    }
  });

  window.addEventListener("unload", stopPolling);
}

/* ------------------------------------------------------------------ */
/* Başlangıç                                                           */
/* ------------------------------------------------------------------ */

async function init() {
  localizeStaticUi();
  bindEvents();
  await loadRules();

  let tab = null;
  try {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    tab = tabs[0] || null;
  } catch (error) {
    console.warn("Auto Refresh Plus: sekme bilgisi alınamadı", error);
  }

  if (!tab || !Number.isInteger(tab.id)) {
    renderUnavailable();
    return;
  }

  tabId = tab.id;
  tabUrl = tab.url || tab.pendingUrl || "";
  els.tabTitle.textContent = tab.title ? truncate(tab.title, 44) : t("tabFallback");
  els.tabTitle.title = tab.title || tabUrl || "";
  els.ruleUseCurrent.disabled = !tabUrl || isRestrictedUrl(tabUrl);

  const state = await send({ type: "arp:get-state", tabId });

  if (!state) {
    renderUnavailable(t("errorNoBackground"));
    return;
  }

  applyStateToForm(state);
  render(state);
  startPolling();
}

void init();
