"use strict";

/*
 * Auto Refresh Plus (Firefox)
 * Sekme başına otomatik yenileme zamanlayıcısı ve adres bazlı otomatik başlatma.
 */

const DEFAULT_SETTINGS = Object.freeze({
  mode: "fixed",
  interval: 30,
  min: 15,
  max: 45,
  bypassCache: false
});

const TICK_MS = 250;
const MIN_INTERVAL = 1;
const MAX_INTERVAL = 86400;
const RULES_KEY = "autoStartRules";

const SESSION_COLOR = "#2563eb";
const ERROR_COLOR = "#dc2626";

const sessions = new Map();
const lastErrors = new Map();
/* tabId -> Set<ruleId>: kullanıcı bu sekmede bu kuralları durdurdu. */
const suppressedRules = new Map();

let lastSettings = { ...DEFAULT_SETTINGS };
let rules = [];

const MENU_TOGGLE = "arp-menu-toggle";
const MENU_NOW = "arp-menu-now";
const MENU_PRESETS = "arp-menu-presets";
const MENU_START_PREFIX = "arp-menu-start:";
const MENU_INTERVALS = [5, 10, 30, 60, 300, 900];

/* ------------------------------------------------------------------ */
/* Yerelleştirme                                                       */
/* ------------------------------------------------------------------ */

function t(key, substitutions) {
  const message = browser.i18n.getMessage(key, substitutions);
  return message || key;
}

/* ------------------------------------------------------------------ */
/* Yardımcılar                                                         */
/* ------------------------------------------------------------------ */

function clampInt(value, min, max, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function toTabId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id >= 0 ? id : null;
}

function normalizeSettings(raw = {}) {
  const settings = {
    mode: raw.mode === "random" ? "random" : "fixed",
    interval: clampInt(raw.interval, MIN_INTERVAL, MAX_INTERVAL, lastSettings.interval),
    min: clampInt(raw.min, MIN_INTERVAL, MAX_INTERVAL, lastSettings.min),
    max: clampInt(raw.max, MIN_INTERVAL, MAX_INTERVAL, lastSettings.max),
    bypassCache:
      typeof raw.bypassCache === "boolean"
        ? raw.bypassCache
        : lastSettings.bypassCache
  };

  if (settings.min > settings.max) {
    const temporary = settings.min;
    settings.min = settings.max;
    settings.max = temporary;
  }

  return settings;
}

function formatDuration(seconds) {
  const value = Math.max(1, Math.round(seconds));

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

function formatBadge(seconds) {
  const value = Math.max(0, Math.ceil(seconds));
  if (value < 100) return String(value);
  if (value < 3600) return `${Math.ceil(value / 60)}m`;
  return `${Math.ceil(value / 3600)}h`;
}

function friendlyError(error) {
  if (error) console.warn("Auto Refresh Plus:", error);
  return t("errorReloadFailed");
}

function isRestrictedUrl(url) {
  return /^(about|moz-extension|chrome|resource|view-source|data):/i.test(url || "");
}

async function setBadge(tabId, text, color) {
  try {
    await Promise.all([
      browser.browserAction.setBadgeText({ tabId, text }),
      browser.browserAction.setBadgeBackgroundColor({ tabId, color })
    ]);
  } catch (error) {
    /* Sekme kapanmış olabilir. */
  }
}

async function clearBadge(tabId) {
  try {
    await browser.browserAction.setBadgeText({ tabId, text: "" });
  } catch (error) {
    /* Sekme kapanmış olabilir. */
  }
}

async function setTabTitle(tabId, title) {
  try {
    await browser.browserAction.setTitle({ tabId, title });
  } catch (error) {
    /* Sekme kapanmış olabilir. */
  }
}

function sessionTitle(session) {
  if (session.mode === "random") {
    return t("titleRandom", [String(session.min), String(session.max)]);
  }
  if (session.source === "rule") {
    return t("titleRule", [formatDuration(session.interval)]);
  }
  return t("titleRefreshingEvery", [formatDuration(session.interval)]);
}

async function ensureReloadable(tabId) {
  try {
    const tab = await browser.tabs.get(tabId);
    if (!tab) return t("errorTabNotFound");
    if (isRestrictedUrl(tab.url || tab.pendingUrl || "")) {
      return t("errorRestrictedPage");
    }
    return null;
  } catch (error) {
    return t("errorTabNotFound");
  }
}

async function getActiveTab() {
  let tabs = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tabs.length) {
    tabs = await browser.tabs.query({ active: true, currentWindow: true });
  }
  return tabs[0] || null;
}

/* ------------------------------------------------------------------ */
/* Otomatik başlatma kuralları                                         */
/* ------------------------------------------------------------------ */

function normalizeUrlForMatch(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
    .replace(/^www\./, "");
}

function wildcardToRegExp(pattern) {
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");
  return new RegExp(escaped, "i");
}

function urlMatchesRule(url, pattern) {
  const rawPattern = String(pattern || "").trim().toLowerCase();
  const rawUrl = String(url || "").trim().toLowerCase();
  if (!rawPattern || !rawUrl) return false;

  const bareUrl = normalizeUrlForMatch(rawUrl);
  const barePattern = normalizeUrlForMatch(rawPattern);

  if (rawPattern.includes("*")) {
    const regex = wildcardToRegExp(rawPattern);
    return regex.test(rawUrl) || regex.test(bareUrl);
  }

  if (barePattern && bareUrl.includes(barePattern)) return true;

  return rawUrl.includes(rawPattern);
}

function normalizeRule(item, seenIds) {
  if (!item || typeof item !== "object") return null;

  const pattern = typeof item.pattern === "string" ? item.pattern.trim() : "";
  if (!pattern) return null;

  let id = typeof item.id === "string" && item.id.length > 0 ? item.id : null;
  if (!id || seenIds.has(id)) {
    id = `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
  seenIds.add(id);

  const seconds = clampInt(item.seconds, MIN_INTERVAL, MAX_INTERVAL, 30);
  const createdAt =
    typeof item.createdAt === "number" && Number.isFinite(item.createdAt)
      ? item.createdAt
      : Date.now();

  return {
    id,
    pattern: pattern.slice(0, 2048),
    seconds,
    enabled: item.enabled !== false,
    createdAt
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

function ruleSpecificity(rule) {
  return normalizeUrlForMatch(rule.pattern).length;
}

function findMatchingRule(url) {
  if (!url) return null;

  let best = null;
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (!urlMatchesRule(url, rule.pattern)) continue;
    if (!best || ruleSpecificity(rule) > ruleSpecificity(best)) {
      best = rule;
    }
  }
  return best;
}

function matchingRuleIds(url) {
  const ids = new Set();
  if (!url) return ids;

  for (const rule of rules) {
    if (rule.enabled && urlMatchesRule(url, rule.pattern)) {
      ids.add(rule.id);
    }
  }
  return ids;
}

function pruneSuppression(tabId, url) {
  const suppressed = suppressedRules.get(tabId);
  if (!suppressed) return;

  for (const ruleId of Array.from(suppressed)) {
    const rule = rules.find((item) => item.id === ruleId);
    if (!rule || !rule.enabled || !urlMatchesRule(url, rule.pattern)) {
      suppressed.delete(ruleId);
    }
  }

  if (suppressed.size === 0) suppressedRules.delete(tabId);
}

/* ------------------------------------------------------------------ */
/* Ayarlar                                                             */
/* ------------------------------------------------------------------ */

async function loadLastSettings() {
  try {
    const data = await browser.storage.local.get("lastSettings");
    if (data && data.lastSettings && typeof data.lastSettings === "object") {
      lastSettings = normalizeSettings({
        ...DEFAULT_SETTINGS,
        ...data.lastSettings
      });
    }
  } catch (error) {
    console.warn("Auto Refresh Plus: ayarlar okunamadı", error);
  }
}

async function loadRules() {
  try {
    const data = await browser.storage.local.get({ [RULES_KEY]: [] });
    rules = normalizeRules(data[RULES_KEY]);
  } catch (error) {
    console.warn("Auto Refresh Plus: kurallar okunamadı", error);
    rules = [];
  }
}

const ready = Promise.all([loadLastSettings(), loadRules()]);

async function rememberSettings(settings) {
  lastSettings = { ...settings };
  try {
    await browser.storage.local.set({ lastSettings });
  } catch (error) {
    console.warn("Auto Refresh Plus: ayarlar kaydedilemedi", error);
  }
}

/* ------------------------------------------------------------------ */
/* Oturumlar                                                           */
/* ------------------------------------------------------------------ */

function pickDelaySeconds(session) {
  if (session.mode === "random") {
    const span = session.max - session.min + 1;
    return session.min + Math.floor(Math.random() * span);
  }
  return session.interval;
}

function scheduleNext(session, from = Date.now()) {
  const delay = pickDelaySeconds(session);
  session.currentDelay = delay;
  session.cycleStartAt = from;
  session.nextAt = from + delay * 1000;
  session.lastBadge = null;
}

function sessionState(session) {
  const remaining = Math.max(0, Math.ceil((session.nextAt - Date.now()) / 1000));
  return {
    active: true,
    mode: session.mode,
    interval: session.interval,
    min: session.min,
    max: session.max,
    bypassCache: session.bypassCache,
    remaining,
    cycleDuration: session.currentDelay,
    reloads: session.reloads,
    startedAt: session.startedAt,
    nextAt: session.nextAt,
    source: session.source,
    ruleId: session.ruleId,
    error: null,
    lastSettings: { ...lastSettings }
  };
}

function inactiveState(tabId) {
  return {
    active: false,
    ...lastSettings,
    remaining: 0,
    cycleDuration: 0,
    reloads: 0,
    startedAt: null,
    nextAt: null,
    source: "manual",
    ruleId: null,
    error: lastErrors.get(tabId) || null,
    lastSettings: { ...lastSettings }
  };
}

async function startSession(tabId, rawSettings, options = {}) {
  const id = toTabId(tabId);
  if (id === null) return { ok: false, error: t("errorInvalidTab") };

  await ready;

  const source = options.source === "rule" ? "rule" : "manual";
  const ruleId =
    source === "rule" && typeof options.ruleId === "string"
      ? options.ruleId
      : null;
  const quiet = options.quiet === true;
  const remember = options.remember !== false;

  const problem = await ensureReloadable(id);
  if (problem) {
    if (!quiet) {
      lastErrors.set(id, problem);
      await setBadge(id, "!", ERROR_COLOR);
    }
    return { ok: false, error: problem };
  }

  const settings = normalizeSettings(rawSettings);
  const previous = sessions.get(id);
  const now = Date.now();

  const session = {
    tabId: id,
    ...settings,
    source,
    ruleId,
    startedAt: previous ? previous.startedAt : now,
    reloads: previous ? previous.reloads : 0,
    active: true,
    nextAt: now,
    cycleStartAt: now,
    currentDelay: 0,
    lastBadge: null,
    reloading: false
  };

  if (source === "manual") {
    suppressedRules.delete(id);
  }

  lastErrors.delete(id);
  sessions.set(id, session);

  if (remember) await rememberSettings(settings);
  scheduleNext(session, now);

  session.lastBadge = formatBadge(session.currentDelay);
  await setBadge(id, session.lastBadge, SESSION_COLOR);
  await setTabTitle(id, sessionTitle(session));

  return { ok: true, state: sessionState(session) };
}

async function stopSession(tabId, options = {}) {
  const id = toTabId(tabId);
  if (id === null) return { ok: false, error: t("errorInvalidTab") };

  await ready;

  const session = sessions.get(id);
  const suppress = options.suppress !== false && Boolean(session);

  sessions.delete(id);
  lastErrors.delete(id);

  if (suppress) {
    let url = "";
    try {
      const tab = await browser.tabs.get(id);
      url = tab.url || tab.pendingUrl || "";
    } catch (error) {
      /* Sekme kapanmış olabilir. */
    }

    if (url) {
      const ids = matchingRuleIds(url);
      if (session && session.ruleId) ids.add(session.ruleId);
      if (ids.size > 0) suppressedRules.set(id, ids);
    }
  }

  await clearBadge(id);
  await setTabTitle(id, t("extensionName"));

  return { ok: true, state: inactiveState(id) };
}

async function handleDueSession(session) {
  if (session.reloading) return;
  session.reloading = true;

  try {
    await browser.tabs.reload(session.tabId, {
      bypassCache: session.bypassCache
    });

    if (sessions.get(session.tabId) !== session) return;

    session.reloads += 1;
    lastErrors.delete(session.tabId);
    scheduleNext(session);

    session.lastBadge = formatBadge(session.currentDelay);
    await setBadge(session.tabId, session.lastBadge, SESSION_COLOR);
  } catch (error) {
    if (sessions.get(session.tabId) !== session) return;

    console.warn("Auto Refresh Plus: yenileme başarısız", error);
    const message = friendlyError(error);
    lastErrors.set(session.tabId, message);
    sessions.delete(session.tabId);

    await setBadge(session.tabId, "!", ERROR_COLOR);
    await setTabTitle(session.tabId, t("titleFailed"));
  } finally {
    session.reloading = false;
  }
}

async function refreshNow(tabId, bypassCache) {
  const id = toTabId(tabId);
  if (id === null) return { ok: false, error: t("errorInvalidTab") };

  await ready;

  const currentSession = sessions.get(id);
  if (currentSession && currentSession.reloading) {
    return { ok: true };
  }

  const problem = await ensureReloadable(id);
  if (problem) {
    lastErrors.set(id, problem);
    await setBadge(id, "!", ERROR_COLOR);
    return { ok: false, error: problem };
  }

  try {
    await browser.tabs.reload(id, {
      bypassCache:
        typeof bypassCache === "boolean"
          ? bypassCache
          : currentSession
            ? currentSession.bypassCache
            : lastSettings.bypassCache
    });

    lastErrors.delete(id);

    if (currentSession) {
      currentSession.reloads += 1;
      scheduleNext(currentSession);
      currentSession.lastBadge = formatBadge(currentSession.currentDelay);
      await setBadge(id, currentSession.lastBadge, SESSION_COLOR);
      await setTabTitle(id, sessionTitle(currentSession));
    }

    return { ok: true };
  } catch (error) {
    const message = friendlyError(error);
    lastErrors.set(id, message);
    sessions.delete(id);
    await setBadge(id, "!", ERROR_COLOR);
    await setTabTitle(id, t("titleFailed"));
    return { ok: false, error: message };
  }
}

async function getState(tabId) {
  const id = toTabId(tabId);
  await ready;

  if (id === null) {
    return {
      active: false,
      ...lastSettings,
      remaining: 0,
      cycleDuration: 0,
      reloads: 0,
      startedAt: null,
      nextAt: null,
      source: "manual",
      ruleId: null,
      error: t("errorInvalidTab"),
      lastSettings: { ...lastSettings }
    };
  }

  const session = sessions.get(id);
  return session ? sessionState(session) : inactiveState(id);
}

async function toggleForTab(tabId) {
  await ready;

  if (sessions.has(tabId)) {
    return stopSession(tabId);
  }

  return startSession(tabId, { ...lastSettings });
}

/* ------------------------------------------------------------------ */
/* Kuralları sekmelere uygulama                                        */
/* ------------------------------------------------------------------ */

let syncQueue = Promise.resolve();

function enqueueSync(task) {
  const run = () => Promise.resolve().then(task);
  syncQueue = syncQueue.then(run, run).catch((error) => {
    console.warn("Auto Refresh Plus: kural eşitlemesi başarısız", error);
  });
  return syncQueue;
}

async function handleUrlChange(tabId, url) {
  const id = toTabId(tabId);
  if (id === null) return;

  await ready;
  pruneSuppression(id, url);

  const session = sessions.get(id);
  if (!session || session.source !== "rule") return;

  const matching = findMatchingRule(url);
  if (!matching || matching.id !== session.ruleId) {
    await stopSession(id, { suppress: false });
  }
}

async function syncTab(tabId, url) {
  const id = toTabId(tabId);
  if (id === null) return;

  await ready;
  pruneSuppression(id, url);

  const matching = findMatchingRule(url);
  const session = sessions.get(id);

  if (session && session.source !== "rule") {
    return;
  }

  if (session && session.source === "rule") {
    if (matching && matching.id === session.ruleId) {
      if (session.interval !== matching.seconds || session.mode !== "fixed") {
        await startSession(
          id,
          { ...lastSettings, mode: "fixed", interval: matching.seconds },
          {
            source: "rule",
            ruleId: matching.id,
            remember: false,
            quiet: true
          }
        );
      }
      return;
    }

    await stopSession(id, { suppress: false });
  }

  if (!matching) return;

  const suppressed = suppressedRules.get(id);
  if (suppressed && suppressed.has(matching.id)) return;

  await startSession(
    id,
    { ...lastSettings, mode: "fixed", interval: matching.seconds },
    {
      source: "rule",
      ruleId: matching.id,
      remember: false,
      quiet: true
    }
  );
}

async function syncAllTabs() {
  await ready;

  let tabs = [];
  try {
    tabs = await browser.tabs.query({});
  } catch (error) {
    console.warn("Auto Refresh Plus: sekmeler okunamadı", error);
    return;
  }

  for (const tab of tabs) {
    if (!tab || !Number.isInteger(tab.id)) continue;
    if (tab.discarded || tab.status === "loading") continue;

    const url = tab.url || tab.pendingUrl || "";
    if (!url) continue;

    enqueueSync(() => syncTab(tab.id, url));
  }
}

async function handleRulesChanged(rawRules) {
  const previousById = new Map(rules.map((rule) => [rule.id, rule]));
  rules = normalizeRules(rawRules);
  const nextById = new Map(rules.map((rule) => [rule.id, rule]));

  for (const [tabId, ids] of Array.from(suppressedRules.entries())) {
    for (const ruleId of Array.from(ids)) {
      const previous = previousById.get(ruleId);
      const next = nextById.get(ruleId);

      if (!next || (next.enabled && (!previous || !previous.enabled))) {
        ids.delete(ruleId);
      }
    }
    if (ids.size === 0) suppressedRules.delete(tabId);
  }

  await syncAllTabs();
}

/* ------------------------------------------------------------------ */
/* Zamanlayıcı                                                         */
/* ------------------------------------------------------------------ */

setInterval(() => {
  const now = Date.now();

  for (const session of Array.from(sessions.values())) {
    if (!session.active || session.reloading) continue;

    if (now >= session.nextAt) {
      void handleDueSession(session);
      continue;
    }

    const remaining = Math.max(1, Math.ceil((session.nextAt - now) / 1000));
    const text = formatBadge(remaining);

    if (text !== session.lastBadge) {
      session.lastBadge = text;
      void setBadge(session.tabId, text, SESSION_COLOR);
    }
  }
}, TICK_MS);

/* ------------------------------------------------------------------ */
/* Mesajlar                                                            */
/* ------------------------------------------------------------------ */

browser.runtime.onMessage.addListener((message) => {
  if (!message || typeof message.type !== "string") return undefined;
  if (!message.type.startsWith("arp:")) return undefined;

  switch (message.type) {
    case "arp:get-state":
      return getState(message.tabId);

    case "arp:start":
      return startSession(message.tabId, message.settings);

    case "arp:stop":
      return stopSession(message.tabId);

    case "arp:refresh-now":
      return refreshNow(message.tabId, message.bypassCache);

    default:
      return undefined;
  }
});

/* ------------------------------------------------------------------ */
/* Klavye kısayolu                                                     */
/* ------------------------------------------------------------------ */

browser.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-auto-refresh") return;

  try {
    const tab = await getActiveTab();
    if (!tab || !Number.isInteger(tab.id)) return;

    if (sessions.has(tab.id)) {
      await stopSession(tab.id);
    } else {
      await startSession(tab.id, { ...lastSettings });
    }
  } catch (error) {
    console.warn("Auto Refresh Plus: kısayol hatası", error);
  }
});

/* ------------------------------------------------------------------ */
/* Araç çubuğu simgesine sağ tık menüsü                                */
/* ------------------------------------------------------------------ */

async function buildMenus() {
  await ready;

  try {
    await browser.menus.removeAll();
  } catch (error) {
    /* Menüler zaten temiz olabilir. */
  }

  await browser.menus.create({
    id: MENU_TOGGLE,
    title: t("menuToggle"),
    contexts: ["browser_action"]
  });

  await browser.menus.create({
    id: MENU_NOW,
    title: t("menuRefreshNow"),
    contexts: ["browser_action"]
  });

  await browser.menus.create({
    id: MENU_PRESETS,
    title: t("menuStartWith"),
    contexts: ["browser_action"]
  });

  for (const seconds of MENU_INTERVALS) {
    await browser.menus.create({
      id: `${MENU_START_PREFIX}${seconds}`,
      parentId: MENU_PRESETS,
      title: formatDuration(seconds),
      contexts: ["browser_action"]
    });
  }
}

browser.menus.onClicked.addListener(async (info, tab) => {
  if (!tab || !Number.isInteger(tab.id)) return;
  const menuId = String(info.menuItemId);

  try {
    if (menuId === MENU_NOW) {
      await refreshNow(tab.id);
      return;
    }

    if (menuId === MENU_TOGGLE) {
      await toggleForTab(tab.id);
      return;
    }

    if (menuId.startsWith(MENU_START_PREFIX)) {
      const seconds = clampInt(
        menuId.slice(MENU_START_PREFIX.length),
        MIN_INTERVAL,
        MAX_INTERVAL,
        lastSettings.interval
      );
      await startSession(tab.id, {
        ...lastSettings,
        mode: "fixed",
        interval: seconds
      });
    }
  } catch (error) {
    console.warn("Auto Refresh Plus: menü hatası", error);
  }
});

/* ------------------------------------------------------------------ */
/* Olaylar / yaşam döngüsü                                             */
/* ------------------------------------------------------------------ */

browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const url =
    (changeInfo && changeInfo.url) ||
    (tab && (tab.url || tab.pendingUrl)) ||
    "";

  if (changeInfo && changeInfo.url && url) {
    enqueueSync(() => handleUrlChange(tabId, url));
  }

  if (changeInfo && changeInfo.status === "complete" && url) {
    enqueueSync(() => syncTab(tabId, url));
  }
});

browser.tabs.onRemoved.addListener((tabId) => {
  sessions.delete(tabId);
  lastErrors.delete(tabId);
  suppressedRules.delete(tabId);
});

browser.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[RULES_KEY]) {
    void handleRulesChanged(changes[RULES_KEY].newValue);
  }
});

async function initialize() {
  await ready;
  await buildMenus();
  await syncAllTabs();
}

void initialize().catch((error) => {
  console.warn("Auto Refresh Plus: başlatma başarısız", error);
});
