console.log("NeuroTab background running 🚀");

let currentTabId = null;
let tabStartTime = null;
let distractionTimer = null;
let timer = null;
let isRedirecting = false;
const tabData = {};
let saveTimer = null;
let intentHistory = [];
let groupedTabs = new Set();
let lastNotificationTime = 0;
let realFocusTabId = null;
let lastIntent = "";
let lastGroupedIntent = "";
let groupingCooldown = false;
const SESSION_ID = Date.now();
const SESSION_START = SESSION_ID;
const DISTRACTION_THRESHOLD = 20;
const MAX_TABS = 100;
chrome.storage.local.set({
  SESSION_START: SESSION_START,
});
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
  console.log("New session started");
});
chrome.storage.local.get(["tabData"], (result) => {
  if (result.tabData) {
    for (let id in result.tabData) {
      const tab = result.tabData[id];
      if (!tab.lastActive || tab.lastActive < SESSION_START) continue;
      if (!tab.sessionId) {
        tab.sessionId = SESSION_ID;
      }
      if (tab.sessionId === SESSION_ID) {
        tabData[id] = tab;
      }
    }

    console.log("Loaded tabData from storage:", tabData);
  }
});
function shouldNotify(intent) {
  const now = Date.now();
  if (intent !== lastIntent || now - lastNotificationTime > 15000) {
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
chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  if (tabs.length === 0) return;

  const tab = tabs[0];

  currentTabId = tab.id;
  tabStartTime = Date.now();

  if (!tabData[currentTabId]) {
    tabData[currentTabId] = {
      timeSpent: 0,
      switchCount: 0,
    };
  }

  tabData[currentTabId].title = tab.title || "No Title";
  tabData[currentTabId].url = tab.url || "";
  tabData[currentTabId].category = classifyTab(tab.url || "", tab.title || "");
  tabData[currentTabId].lastActive = Date.now();
  tabData[currentTabId].sessionId = SESSION_ID;

  saveData();
  updateIntentDebounced();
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
      tabData[tabId] = {
        timeSpent: 0,
        switchCount: 0,
      };
    }

    tabData[tabId].title = tab.title || "No Title";
    tabData[tabId].url = tab.url || "";
    tabData[tabId].category = classifyTab(tab.url || "", tab.title || "");

    tabData[tabId].lastActive = Date.now();
    tabData[tabId].sessionId = SESSION_ID;
  });
}
function groupByCategory(tabData) {
  const groups = {};

  for (let tabId in tabData) {
    const tab = tabData[tabId];
    if (tab.sessionId !== SESSION_ID) continue;
    const category = tab.category || "Other";

    if (!groups[category]) {
      groups[category] = [];
    }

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
      return "grey";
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
    if (tab.lastActive < SESSION_START) continue;
    if (now - tab.lastActive > TIME_WINDOW) continue;

    const category = tab.category || "Other";
    let time = tab.timeSpent || 0;

    // 🔥 ACTIVE TAB LOGIC
    if (parseInt(tabId) === currentTabId && tabStartTime) {
      const GRACE_PERIOD = 3000;
      const activeTime = now - tabStartTime;

      time +=
        activeTime + (GRACE_PERIOD - Math.min(activeTime, GRACE_PERIOD)) * 0.5;
    } else {
      // 🧠 SMART DECAY
      const inactivity = now - tab.lastActive;
      const DECAY_RATE = 0.0005;

      time *= Math.exp(-DECAY_RATE * inactivity);
    }

    totalTime += time;

    if (now - tab.lastActive <= TIME_WINDOW) {
      totalSwitches += tab.switchCount || 0;
    }

    if (!categoryTime[category]) {
      categoryTime[category] = 0;
    }

    categoryTime[category] += time;
  }

  let dominantCategory = "Other";
  let maxTime = 0;

  for (let cat in categoryTime) {
    if (categoryTime[cat] > maxTime) {
      maxTime = categoryTime[cat];
      dominantCategory = cat;
    }
  }

  let focusRatio = totalTime > 0 ? maxTime / totalTime : 0;

  const CONSISTENCY_BONUS = totalSwitches < 8 ? 1.1 : 1;
  focusRatio *= CONSISTENCY_BONUS;

  if (focusRatio > 0.7 && totalSwitches < 10 && totalTime > 5000) {
    return dominantCategory + " Mode";
  }

  if (totalSwitches > DISTRACTION_THRESHOLD || focusRatio < 0.3) {
    return "Distracted Mode ⚠️";
  }

  return "Mixed Mode";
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
    const category = classifyTab(tab.url || "", tab.title || "");
    if (groupedTabs.has(tab.id)) {
      continue;
    }

    if (!groups[category]) {
      groups[category] = [];
    }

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
        tabIds.forEach((id) => {
          if (tabData[id]) {
            groupedTabs.add(id);
          }
        });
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

    if (tabData[tabId]) {
      tabData[tabId].timeSpent += timeSpent;
    }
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
      realFocusTabId = currentTabId;
      return;
    }

    chrome.tabs.update(id, { active: true });
  });
}
function updateIntent() {
  const intent = detectIntent(tabData);
  chrome.storage.local.set({ intent: intent });
}
let lastSave = 0;
function saveData() {
  const now = Date.now();

  if (now - lastSave < 1000) return;
  lastSave = now;
  chrome.storage.local.set({ tabData: tabData });
  chrome.storage.local.set({ focusMetrics: calculateFocusMetrics(tabData) });
}
let lastScore = 0;
let lastUpdateTime = Date.now();
let justSwitched = false;

function calculateFocusMetrics(tabData) {
  const now = Date.now();
  let totaltime = 0,
    maxtime = 0,
    totalswitches = 0,
    tabcount = 0;

  for (const tabId in tabData) {
    const data = tabData[tabId];
    if (data.sessionId !== SESSION_ID) continue;

    let time = data.timeSpent || 0;

    if (parseInt(tabId) === currentTabId && tabStartTime) {
      time += now - tabStartTime;
    }

    totaltime += time;
    totalswitches += data.switchCount || 0;
    tabcount++;

    if (time > maxtime) maxtime = time;
  }

  let focusScore = 0;
  let distractionScore = 0;

  // ✅ distraction
  if (tabcount > 0) {
    const minutes = totaltime / 60000 || 1;
    const switchRate = totalswitches / minutes;

    distractionScore = Math.min(100, switchRate * 12);
  }

  if (totaltime > 0) {
    const depth = maxtime / totaltime; // how focused on 1 tab
    const consistency = Math.exp(-totalswitches / 30);
    const timeFactor = Math.min(1, totaltime / 20000);

    // 🎯 REAL score (no fake growth)
    focusScore = depth * consistency * timeFactor * 100;
  }

  let finalScore = focusScore;

  // 🔥 SWITCH = LOCKED SNAPSHOT
  finalScore = lastScore + (focusScore - lastScore) * 0.12;

  // clamp
  finalScore = Math.min(100, Math.max(0, finalScore));

  lastScore = finalScore;
  focusScore = finalScore;

  console.log(totaltime, focusScore, distractionScore);

  return {
    totaltime,
    focusScore: parseFloat(focusScore.toFixed(2)),
    distractionScore: parseFloat(distractionScore.toFixed(2)),
  };
}
function getFocusTab(tabData) {
  let maxTime = 0;
  let focusTabId = null;

  for (let tabId in tabData) {
    if (tabData[tabId].sessionId !== SESSION_ID) continue;
    const time = tabData[tabId].timeSpent || 0;
    if (time > maxTime) {
      maxTime = time;
      focusTabId = tabId;
    }
  }

  return focusTabId;
}
let intentTimer = null;
function predictIntent() {
  const freq = {};

  intentHistory.forEach((i) => {
    freq[i] = (freq[i] || 0) + 1;
  });

  let best = null;
  let max = 0;

  for (let key in freq) {
    if (freq[key] > max) {
      max = freq[key];
      best = key;
    }
  }

  return best;
}
let rawFocusScore = 0;

function updateIntentDebounced() {
  clearTimeout(intentTimer);

  intentTimer = setTimeout(() => {
    const intent = detectIntent(tabData);

    chrome.storage.local.set({ intent });

    intentHistory.push(intent);
    if (intentHistory.length > 10) {
      intentHistory.shift();
    }

    const predicted = predictIntent();
    const canNotify = shouldNotify(intent);

    if (predicted === "Distracted Mode ⚠️" && canNotify) {
      showNotification("⚠️ You are likely to get distracted!");
    }

    if ((intent.includes("Study") || intent.includes("Coding")) && canNotify) {
      showNotification("🔥 You are in focus mode!");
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

chrome.tabs.onActivated.addListener((activeInfo) => {
  const newTabId = activeInfo.tabId;
  if (!newTabId) return;
  lastScore = newTabId.focusScore || 0;
  const now = Date.now();

  // Save previous tab time
  if (currentTabId !== null && tabStartTime !== null) {
    const timeSpent = now - tabStartTime;

    if (!tabData[currentTabId]) {
      tabData[currentTabId] = { timeSpent: 0, switchCount: 0 };
    }

    tabData[currentTabId].timeSpent += timeSpent;
  }

  currentTabId = newTabId;
  tabStartTime = now;

  if (!tabData[newTabId]) {
    tabData[newTabId] = { timeSpent: 0, switchCount: 0 };
  }

  if (tabData[newTabId].sessionId === SESSION_ID) {
    tabData[newTabId].switchCount = (tabData[newTabId].switchCount || 0) + 1;
  }

  chrome.tabs.get(newTabId, (tab) => {
    if (chrome.runtime.lastError || !tab) return;

    tabData[newTabId].title = tab.title || "";
    tabData[newTabId].url = tab.url || "";
    tabData[newTabId].category = classifyTab(tab.url || "", tab.title || "");
    tabData[newTabId].lastActive = Date.now();
    tabData[newTabId].sessionId = SESSION_ID;
    const intentNow = detectIntent(tabData);

    if (intentNow.includes("Study") || intentNow.includes("Coding")) {
      realFocusTabId = newTabId;
    }
    saveData();

    updateIntentDebounced();

    chrome.storage.local.get(["focusMode"], (res) => {
      if (!res.focusMode || isRedirecting) return;

      clearTimeout(distractionTimer);

      if (
        intentNow === "Distracted Mode ⚠️" &&
        realFocusTabId &&
        realFocusTabId !== newTabId
      ) {
        // ⏳ Wait 3 seconds before blocking
        distractionTimer = setTimeout(() => {
          if (realFocusTabId && realFocusTabId !== newTabId) {
            console.log("🚫 Blocking distraction after delay");

            isRedirecting = true;

            nudgeBackToFocus(realFocusTabId);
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

    if (!globalThis._lastScore) globalThis._lastScore = metrics.focusScore;

    // 🔥 detect real drop
    if (metrics.focusScore < globalThis._lastScore - 3) {
      chrome.runtime.sendMessage({
        type: "FOCUS_DROP",
        score: metrics.focusScore,
      });
    }

    globalThis._lastScore = metrics.focusScore;
    const intent = detectIntent(tabData);

    chrome.runtime.sendMessage(
      {
        type: "LIVE_UPDATE",
        payload: {
          tabData,
          intent,
          focusMetrics: metrics,
          SESSION_START,
          now: now,
          activeTabId: currentTabId,
        },
      },
      () => {
        if (chrome.runtime.lastError) {
        }
      },
    );
  } catch (err) {
    console.log("Live update error:", err);
    chrome.runtime.sendMessage(
      {
        type: "LIVE_UPDATE",
        payload: {
          tabData: {},
          intent: "Error",
          focusMetrics: {
            totaltime: 0,
            focusScore: 0,
            distractionScore: 0,
          },
          SESSION_START,
          now: Date.now(),
        },
      },
      () => {
        if (chrome.runtime.lastError) {
          console.log("Message send error:", chrome.runtime.lastError);
        }
      },
    );
  }
}, 800);
