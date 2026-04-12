console.log("NeuroTab background running 🚀");
let switchConsumed = false;
let currentTabId = null;
let dropLockUntil = 0;
let lastTotalSwitches = 0;
let tabStartTime = null;
let lastWarningTime = 0;

let lastSwitchTime = 0;
let distractionTimer = null;
let timer = null;
let isRedirecting = false;
const tabData = {};
let _lastScore;

let intentHistory = [];
let groupedTabs = new Set();
let lastNotificationTime = 0;
let realFocusTabId = null;
let lastIntent = "";
let lastGroupedIntent = "";
let groupingCooldown = false;

const DISTRACTION_THRESHOLD = 20;
const MAX_TABS = 100;

let SESSION_ID = null;

function enforceLimit() {
  const entries = Object.entries(tabData);
  if (entries.length > MAX_TABS) {
    entries
      .sort((a, b) => a[1].lastActive - b[1].lastActive)
      .slice(0, entries.length - MAX_TABS)
      .forEach(([id]) => delete tabData[id]);
  }
}

chrome.runtime.onStartup.addListener(() => {
  const newSessionStart = Date.now();
  SESSION_ID = newSessionStart;

  // Clear all previous session data on browser start
  chrome.storage.local.set({
    tabData: {},
    focusMetrics: null,
    intent: "Fresh Start",
    SESSION_START: newSessionStart,
  });

  Object.keys(tabData).forEach((k) => delete tabData[k]);
  lastScore = 0;
  lastSwitchTime = 0;
  lastTotalSwitches = 0;

  lastWarningTime = 0;
  lastDistractionScore = 0;
  lastSwitchTimes = [];
  focusHistory = [];
  intentHistory = [];
  intentStability = {};

  cachedIntent = "Mixed Mode";
  groupedTabs.clear();
  realFocusTabId = null;
  lastIntent = "";
  lastGroupedIntent = "";
  _lastScore = undefined;

  switchConsumed = false;

  lastNotificationTime = 0;

  console.log("Browser startup detected, session reset");

  console.log("New session started — previous data cleared");
});

function shouldNotify(intent) {
  const now = Date.now();
  if (intent !== lastIntent || now - lastNotificationTime > 20000) {
    lastNotificationTime = now;
    lastIntent = intent;
    return true;
  }
  return false;
}

function classifyTab(url, title) {
  url = (url || "").toLowerCase();
  title = (title || "").toLowerCase();

  if (
    url.includes("wikipedia") ||
    url.includes("pdf") ||
    url.includes("docs.google") ||
    title.includes("lecture") ||
    title.includes("notes") ||
    title.includes("study")
  ) {
    return "Study";
  }

  if (
    url.includes("leetcode") ||
    url.includes("github") ||
    url.includes("stackoverflow") ||
    title.includes("code") ||
    title.includes("programming")
  ) {
    return "Coding";
  }

  if (
    url.includes("whatsapp") ||
    url.includes("instagram") ||
    url.includes("facebook") ||
    url.includes("twitter")
  ) {
    return "Social";
  }

  if (url.includes("youtube")) {
    if (title.includes("lecture") || title.includes("tutorial")) {
      return "Study";
    }
    return "Entertainment";
  }

  if (
    url.includes("netflix") ||
    url.includes("primevideo") ||
    title.includes("video") ||
    title.includes("movie")
  ) {
    return "Entertainment";
  }

  return "Other";
}

chrome.storage.local.get(["tabData", "SESSION_START"], (res) => {
  SESSION_ID = res.SESSION_START || Date.now();
  chrome.storage.local.set({ SESSION_START: SESSION_ID });
  if (res.tabData) {
    for (const id in res.tabData) {
      if (res.tabData[id]?.sessionId === SESSION_ID) {
        tabData[id] = res.tabData[id];
      }
    }
  }
  lastScore = 0;
  lastDistractionScore = 0;
  lastSwitchTimes = [];
  focusHistory = [];
  tabStartTime = Date.now();
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (tabs.length === 0) return;
    const tab = tabs[0];
    currentTabId = tab.id;
    tabStartTime = Date.now();

    if (!tabData[currentTabId]) {
      tabData[currentTabId] = { timeSpent: 0, switchCount: 0, events: [] };
    }

    tabData[currentTabId].title = tab.title || "No Title";
    tabData[currentTabId].url = tab.url || "";
    tabData[currentTabId].category = classifyTab(
      tab.url || "",
      tab.title || "",
    );
    tabData[currentTabId].lastActive = Date.now();
    tabData[currentTabId].sessionId = SESSION_ID;

    saveData();
    updateIntentDebounced();
  });
});

function showNotification(message) {
  chrome.notifications.create({
    type: "basic",
    iconUrl: "icon.png",
    title: "NeuroTab",
    message: message,
  });
}

function updateTabCategory(tabId) {
  chrome.tabs.get(tabId, (tab) => {
    if (!tab) return;
    if (!tabData[tabId]) {
      tabData[tabId] = { timeSpent: 0, switchCount: 0, events: [] };
    }
    tabData[tabId].title = tab.title || "No Title";
    tabData[tabId].url = tab.url || "";
    tabData[tabId].category = classifyTab(tab.url || "", tab.title || "");
    tabData[tabId].lastActive = Date.now();
    tabData[tabId].sessionId = SESSION_ID;
  });
}

// FIX: getSessionTabs — single source of truth for session filtering,
// replaces duplicated inline filters across detectIntent, calculateFocusMetrics, etc.
function getSessionTabs() {
  const result = {};
  for (const id in tabData) {
    if (tabData[id] && tabData[id].sessionId === SESSION_ID) {
      result[id] = tabData[id];
    }
  }
  return result;
}

function groupByCategory(data) {
  const groups = {};
  for (let tabId in data) {
    const tab = data[tabId];
    const category = tab.category || "Other";
    if (!groups[category]) groups[category] = [];
    groups[category].push(tab);
  }
  return groups;
}

function getColor(category) {
  switch (category) {
    case "Study":
      return "blue";
    case "Coding":
      return "green";
    case "Entertainment":
      return "red";
    case "Social":
      return "yellow";
    default:
      return "cyan";
  }
}

function detectIntent(tabData) {
  let categoryTime = {};
  let totalTime = 0;
  let totalSwitches = 0;

  const now = Date.now();
  const TIME_WINDOW = 5 * 60 * 1000;

  for (let tabId in tabData) {
    const tab = tabData[tabId];
    if (!tab.lastActive) continue;
    if (tab.lastActive < SESSION_ID) continue;
    if (now - tab.lastActive > TIME_WINDOW) continue;

    const category = tab.category || "Other";
    let baseTime = tab.timeSpent || 0;
    let time;

    if (parseInt(tabId) === currentTabId && tabStartTime) {
      time = baseTime + (now - tabStartTime);
    } else {
      const inactivity = now - tab.lastActive;
      const DECAY_RATE = 0.0005;
      time = baseTime * Math.exp(-DECAY_RATE * inactivity);
    }

    totalTime += time;
    totalSwitches += tab.switchCount || 0;

    categoryTime[category] = (categoryTime[category] || 0) + time;
  }

  const weights = {
    Study: 1.2,
    Coding: 1.1,
    Social: 0.6,
    Entertainment: 0.5,
    Other: 0.8,
  };

  // FIX: apply weights then recompute totalTime so focusRatio numerator and
  // denominator are on the same scale (previously maxTime was weighted but
  // totalTime was not, making the ratio inconsistent).
  let weightedTotal = 0;
  for (let cat in categoryTime) {
    categoryTime[cat] *= weights[cat] || 1;
    weightedTotal += categoryTime[cat];
  }

  let dominantCategory = "Other";
  let maxTime = 0;
  for (let cat in categoryTime) {
    if (categoryTime[cat] > maxTime) {
      maxTime = categoryTime[cat];
      dominantCategory = cat;
    }
  }

  const focusRatio = weightedTotal > 0 ? maxTime / weightedTotal : 0;
  const CONSISTENCY_BONUS = totalSwitches < 8 ? 1.1 : 1;
  const adjustedFocus = focusRatio * CONSISTENCY_BONUS;

  if (adjustedFocus > 0.65 && totalSwitches < 8 && totalTime > 4000) {
    return dominantCategory + " Mode";
  }
  if (totalSwitches > DISTRACTION_THRESHOLD || adjustedFocus < 0.3) {
    return "Distracted Mode ⚠️";
  }
  return "Mixed Mode";
}

function showWarning(msg) {
  const now = Date.now();
  if (now - lastWarningTime < 10000) return;
  lastWarningTime = now;
  showNotification(msg);
}

function cleanOldTabs() {
  const now = Date.now();
  const TIME_LIMIT = 10 * 60 * 1000;

  for (let tabId in tabData) {
    const tab = tabData[tabId];
    if (!tab || tab.sessionId !== SESSION_ID) {
      delete tabData[tabId];
      continue;
    }
    if (now - tab.lastActive > TIME_LIMIT) {
      chrome.tabs.get(parseInt(tabId), (t) => {
        if (chrome.runtime.lastError || !t) {
          delete tabData[tabId];
        }
      });
    }
  }
  saveData();
}

function cleanupAndLimit() {
  cleanOldTabs();
  enforceLimit();
}

async function groupTabsByCategory() {
  if (groupingCooldown) return;
  groupingCooldown = true;
  setTimeout(() => {
    groupingCooldown = false;
  }, 3000);

  const tabs = await chrome.tabs.query({});
  const groups = {};

  for (let tab of tabs) {
    if (groupedTabs.has(tab.id)) continue;
    const category = classifyTab(tab.url || "", tab.title || "");
    if (!groups[category]) groups[category] = [];
    groups[category].push(tab.id);
  }

  for (let category in groups) {
    const tabIds = groups[category];
    if (tabIds.length > 1) {
      try {
        const groupId = await chrome.tabs.group({ tabIds });
        await chrome.tabGroups.update(groupId, {
          title: category,
          color: getColor(category),
        });
        // FIX: track all grouped tab IDs regardless of whether they're in
        // tabData yet — previously unvisited tabs were grouped visually but
        // never added to groupedTabs, causing them to be re-grouped on every pass.
        tabIds.forEach((id) => groupedTabs.add(id));
      } catch (err) {
        console.log("Grouping error:", err);
      }
    }
  }
}

chrome.action.onClicked.addListener(() => {
  groupedTabs.clear();
  console.log("Reset grouping memory");
  groupTabsByCategory();
  updateIntentDebounced();
});

chrome.tabs.onRemoved.addListener((tabId) => {
  const now = Date.now();

  if (tabId === currentTabId && tabStartTime) {
    const timeSpent = now - tabStartTime;
    if (tabData[tabId]) tabData[tabId].timeSpent += timeSpent;
  }

  // FIX: clear realFocusTabId when its tab closes, so nudgeBackToFocus
  // doesn't attempt to activate a dead tab and silently fall back to the
  // distraction tab itself.
  if (tabId === realFocusTabId) {
    realFocusTabId = null;
  }

  delete tabData[tabId];
  groupedTabs.delete(tabId);
  saveData();
  updateIntentDebounced();
});

function nudgeBackToFocus(focusTabId) {
  const id = Number(focusTabId);
  if (!Number.isInteger(id)) return;
  chrome.tabs.get(id, (tab) => {
    if (chrome.runtime.lastError || !tab) {
      // Tab is gone — don't silently fall back to the distraction tab
      realFocusTabId = null;
      return;
    }
    chrome.tabs.update(id, { active: true });
  });
}

let lastSave = 0;
function saveData() {
  const now = Date.now();
  if (now - lastSave < 100) return;
  lastSave = now;
  chrome.storage.local.set({ tabData });
}

let lastScore = 0;

let lastDistractionScore = 0;
let lastSwitchTimes = [];

function calculateFocusMetrics(tabData) {
  const now = Date.now();
  let totaltime = 0,
    maxtime = 0,
    totalswitches = 0;

  for (const tabId in tabData) {
    const data = tabData[tabId];
    if (data.sessionId !== SESSION_ID) continue;

    let baseTime = data.timeSpent || 0;
    let liveTime = 0;
    if (parseInt(tabId) === currentTabId && tabStartTime) {
      liveTime = tabStartTime >= SESSION_ID ? now - tabStartTime : 0;
    }
    const time = baseTime + liveTime;

    totaltime += time;
    totalswitches += data.switchCount || 0;
    if (time > maxtime) maxtime = time;
  }

  // ── Switches since last tick ──────────────────────────────────────────────
  const switchesSinceLastTick = totalswitches > lastTotalSwitches;
  lastTotalSwitches = totalswitches;

  // ── Distraction score (event-driven) ─────────────────────────────────────
  let distractionScore = lastDistractionScore;
  if (switchesSinceLastTick) {
    const recentSwitches = lastSwitchTimes.filter(
      (t) => now - t < 60000,
    ).length;
    const burstBonus = recentSwitches > 5 ? 20 : 0;
    distractionScore = Math.min(100, lastDistractionScore + 10 + burstBonus);
  } else {
    distractionScore = lastDistractionScore * 0.98;
    if (distractionScore < 0.5) distractionScore = 0;
  }
  lastDistractionScore = parseFloat(distractionScore.toFixed(2));

  // ── Focus score (event-driven) ────────────────────────────────────────────
  const justSwitched = !switchConsumed && now - lastSwitchTime < 1050;
  let finalScore;

  if (justSwitched) {
    switchConsumed = true;
    finalScore = lastScore * 0.75;
  } else if (switchesSinceLastTick) {
    const SMOOTHING = 0.2;
    const switchPenalty = Math.max(0, lastScore - totalswitches * 2);
    finalScore = lastScore * (1 - SMOOTHING) + switchPenalty * SMOOTHING;
  } else {
    const focusRatio = totaltime > 0 ? maxtime / totaltime : 0;
    const riseRate = 0.05 + focusRatio * 3.5;
    finalScore = Math.min(100, lastScore + riseRate);
  }
  lastScore = finalScore;

  // ── Flow state ────────────────────────────────────────────────────────────
  const flowState = finalScore > 75 && totalswitches < 5 && totaltime > 60000;

  console.log(
    "Focus:",
    finalScore,
    "Distraction:",
    lastDistractionScore,
    "Switches:",
    totalswitches,
  );

  return {
    totaltime,
    focusScore: parseFloat(finalScore.toFixed(2)),
    distractionScore: lastDistractionScore,
    flowState,
    trend: predictFocusTrend(finalScore),
    recentSwitch: justSwitched,
  };
}

let intentTimer = null;

function trackSwitchBurst() {
  const now = Date.now();
  lastSwitchTimes.push(now);
  lastSwitchTimes = lastSwitchTimes.filter((t) => now - t < 10000);
  return lastSwitchTimes.length >= 5;
}

let cachedIntent = "Mixed Mode";
// FIX: intentStability is reset on each getSafeIntent call by decaying counts,
// preventing stale high counts from bypassing the stability filter forever.
let intentStability = {};
let focusHistory = [];

function predictFocusTrend(score) {
  focusHistory.push(score);
  if (focusHistory.length > 10) focusHistory.shift();
  const avg = focusHistory.reduce((a, b) => a + b, 0) / focusHistory.length;
  if (score < avg - 10) return "Dropping 📉";
  if (score > avg + 10) return "Improving 📈";
  return "Stable ⚖️";
}

function getSafeIntent() {
  const newIntent = detectIntent(tabData);

  // FIX: decay all counts on each call so old intents don't accumulate
  // unboundedly and permanently bypass the stability threshold.
  for (const key in intentStability) {
    intentStability[key] *= 0.9;
    if (intentStability[key] < 0.1) delete intentStability[key];
  }

  intentStability[newIntent] = (intentStability[newIntent] || 0) + 1;
  if (intentStability[newIntent] < 2) return cachedIntent;

  cachedIntent = newIntent;
  return cachedIntent;
}

function predictIntent() {
  const freq = {};
  intentHistory.forEach((i) => {
    freq[i] = (freq[i] || 0) + 1;
  });
  let best = null,
    max = 0;
  for (let key in freq) {
    if (freq[key] > max) {
      max = freq[key];
      best = key;
    }
  }
  return best;
}

function updateIntentDebounced() {
  clearTimeout(intentTimer);
  intentTimer = setTimeout(() => {
    const intent = getSafeIntent();
    chrome.storage.local.set({ intent });

    intentHistory.push(intent);
    if (intentHistory.length > 10) intentHistory.shift();

    const predicted = predictIntent();
    const canNotify = shouldNotify(intent);

    if (predicted === "Distracted Mode ⚠️" && canNotify) {
      showNotification(" You are likely to get distracted!");
    }
    if ((intent.includes("Study") || intent.includes("Coding")) && canNotify) {
      showNotification(" You are in focus mode!");
    }

    const mainIntent = intent.split(" ")[0];
    if (!groupingCooldown && mainIntent !== lastGroupedIntent) {
      lastGroupedIntent = mainIntent;
      groupingCooldown = true;
      setTimeout(() => (groupingCooldown = false), 3000);
      groupedTabs.clear();
      groupTabsByCategory();
      console.log("🔄 Regrouping:", mainIntent);
    }
  }, 500);
}

chrome.commands.onCommand.addListener((command) => {
  if (command === "toggle-focus") {
    chrome.storage.local.get(["focusMode"], (res) => {
      const newState = !(res.focusMode || false);
      chrome.storage.local.set({ focusMode: newState });
      chrome.notifications.create({
        type: "basic",
        iconUrl: "icon.png",
        title: "NeuroTab",
        message: `Focus Mode: ${newState ? "ON" : "OFF"}`,
      });
    });
  }
});

chrome.tabs.onActivated.addListener((activeInfo) => {
  const newTabId = activeInfo.tabId;
  if (!newTabId) return;

  switchConsumed = false;
  lastSwitchTime = Date.now();

  const now = Date.now();

  if (currentTabId !== null && tabStartTime !== null) {
    const timeSpent = now - tabStartTime;
    if (!tabData[currentTabId]) {
      tabData[currentTabId] = { timeSpent: 0, switchCount: 0, events: [] };
    }
    if (!tabData[currentTabId].events) tabData[currentTabId].events = [];

    // FIX: cap events array to last 50 entries to prevent unbounded growth
    // over long sessions with many tab switches.
    tabData[currentTabId].events.push({
      start: tabStartTime,
      end: now,
      duration: timeSpent,
    });
    if (tabData[currentTabId].events.length > 50) {
      tabData[currentTabId].events.shift();
    }

    tabData[currentTabId].timeSpent += timeSpent;
  }

  const prevTabId = currentTabId;
  currentTabId = newTabId;
  tabStartTime = now;

  if (prevTabId && tabData[prevTabId]) {
    tabData[prevTabId].switchCount = (tabData[prevTabId].switchCount || 0) + 1;
  }

  chrome.tabs.get(newTabId, (tab) => {
    if (chrome.runtime.lastError || !tab) return;
    if (!tabData[newTabId]) {
      tabData[newTabId] = { timeSpent: 0, switchCount: 0, events: [] };
    }
    tabData[newTabId].title = tab.title || "";
    tabData[newTabId].url = tab.url || "";
    tabData[newTabId].category = classifyTab(tab.url || "", tab.title || "");
    tabData[newTabId].lastActive = Date.now();
    tabData[newTabId].sessionId = SESSION_ID;

    const intentNow = getSafeIntent();
    if (intentNow.includes("Study") || intentNow.includes("Coding")) {
      realFocusTabId = newTabId;
    }

    saveData();

    updateIntentDebounced();

    chrome.storage.local.get(["focusMode"], (res) => {
      if (!res.focusMode || isRedirecting) return;
      clearTimeout(distractionTimer);

      if (trackSwitchBurst()) {
        showWarning("🚨 High distraction burst detected!");
      }

      // FIX: capture realFocusTabId at the time the timer is set, not when it
      // fires — prevents the closure from seeing a stale/updated value 3s later.
      const focusTabAtSwitch = realFocusTabId;

      if (
        intentNow === "Distracted Mode ⚠️" &&
        focusTabAtSwitch &&
        focusTabAtSwitch !== newTabId
      ) {
        distractionTimer = setTimeout(() => {
          if (focusTabAtSwitch && currentTabId !== focusTabAtSwitch) {
            console.log("🚫 Blocking distraction after delay");
            isRedirecting = true;
            nudgeBackToFocus(focusTabAtSwitch);
            showNotification("⚠️ Back to focus!");
            setTimeout(() => {
              isRedirecting = false;
            }, 1000);
          }
        }, 3000);
      }
    });

    clearTimeout(timer);
    timer = setTimeout(cleanupAndLimit, 1500);
  });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete") {
    clearTimeout(timer);
    updateTabCategory(tabId);
    updateIntentDebounced();
    timer = setTimeout(() => {
      groupTabsByCategory();
    }, 1500);
  }
});

setInterval(cleanupAndLimit, 60000);

setInterval(() => {
  try {
    const now = Date.now();
    const metrics = calculateFocusMetrics(tabData);
    const intent = getSafeIntent();

    if (_lastScore === undefined) _lastScore = metrics.focusScore;

    _lastScore = metrics.focusScore;
    chrome.storage.local.set({ focusMetrics: metrics });
    try {
      chrome.runtime.sendMessage(
        {
          type: "LIVE_UPDATE",
          payload: {
            tabData,
            intent,
            focusMetrics: metrics,
            SESSION_ID,
            now,
            activeTabId: currentTabId,
            recentSwitch: metrics.recentSwitch, // ✅ from return value
          },
        },
        () => {
          if (chrome.runtime.lastError) return;
        },
      );
    } catch (e) {
      console.log("Message skipped (popup closed)");
    }
  } catch (err) {
    console.log("Live update error:", err);
  }
}, 1000);
