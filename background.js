console.log("NeuroTab background running 🚀");
let switchConsumed = false;
let currentTabId = null;
let focusModeStats = { blockedCount: 0, sessionStart: null };
let lastTotalSwitches = 0;
let focusWhitelist = new Set();
let tabStartTime = null;
let flowStreak = 0;
let focusModeAutoOffered = false;
let regroupTimeout = null;
let lastWarningTime = 0;
let focusModeActive = false;
let cachedIntent = "Mixed Mode";

let intentStability = {};
let focusHistory = [];

let intentTimer = null;

let lastScore = 0;

let lastSave = 0;
let lastDistractionScore = 0;
let lastSwitchTimes = [];
let lastSwitchTime = 0;
let distractionTimer = null;
let timer = null;
let isRedirecting = false;
const tabData = {};

let intentHistory = [];
let groupedTabs = new Set();
let lastNotificationTime = 0;
let realFocusTabId = null;
let lastIntent = "";
let lastGroupedIntent = "";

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
chrome.storage.onChanged.addListener((changes) => {
  if (!changes.focusMode) return;
  if (changes.focusMode.newValue === true) {
    focusModeActive = true;
    focusModeStats.sessionStart = Date.now();
    focusModeStats.blockedCount = 0;
    chrome.alarms.create("focusModeEnd", { delayInMinutes: 25 });

    // Use the tab the user explicitly picked
    chrome.storage.local.get(["focusTabIds"], (res) => {
      if (res.focusTabIds?.length > 0) {
        focusWhitelist = new Set(res.focusTabIds);
        realFocusTabId = res.focusTabIds[0];
      } else {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          if (tabs.length > 0) {
            focusWhitelist = new Set([tabs[0].id]);
            realFocusTabId = tabs[0].id;
          }
        });
      }
    });

    showNotification("🎯 Focus Mode enabled! Stay on your focus tab.");
  } else {
    focusModeActive = false;
    realFocusTabId = null;
    focusWhitelist = new Set();
    chrome.storage.local.remove("focusTabId");
    chrome.alarms.clear("focusModeEnd");
    showNotification("⏹️ Focus Mode disabled. Great job on your session!");
  }
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "focusModeEnd") {
    chrome.storage.local.set({ focusMode: false });
    showNotification("⏰ Focus session complete. Take a break!");
  }
});
chrome.runtime.onStartup.addListener(() => {
  const newSessionStart = Date.now();
  focusModeStats = { blockedCount: 0, sessionStart: null };
  SESSION_ID = newSessionStart;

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
  flowStreak = 0;
  focusModeAutoOffered = false;
  focusModeStats = { blockedCount: 0, sessionStart: null };
  cachedIntent = "Mixed Mode";
  groupedTabs.clear();
  realFocusTabId = null;
  lastIntent = "";
  lastGroupedIntent = "";

  switchConsumed = false;

  lastNotificationTime = 0;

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
    url.includes("notion.so") ||
    url.includes("obsidian") ||
    url.includes("roamresearch") ||
    url.includes("evernote") ||
    url.includes("quizlet") ||
    url.includes("khanacademy") ||
    url.includes("coursera") ||
    url.includes("udemy") ||
    url.includes("edx.org") ||
    url.includes("scholar.google") ||
    url.includes("researchgate") ||
    url.includes("arxiv") ||
    url.includes("jstor") ||
    url.includes("slides.google") ||
    url.includes("classroom.google") ||
    title.includes("lecture") ||
    title.includes("notes") ||
    title.includes("study") ||
    title.includes("assignment") ||
    title.includes("homework") ||
    title.includes("exam") ||
    title.includes("chapter")
  ) {
    return "Study";
  }

  if (
    url.includes("leetcode") ||
    url.includes("github") ||
    url.includes("gitlab") ||
    url.includes("bitbucket") ||
    url.includes("stackoverflow") ||
    url.includes("stackexchange") ||
    url.includes("codepen") ||
    url.includes("codesandbox") ||
    url.includes("replit") ||
    url.includes("jsfiddle") ||
    url.includes("vercel") ||
    url.includes("netlify") ||
    url.includes("heroku") ||
    url.includes("developer.mozilla") ||
    url.includes("developers.google") ||
    url.includes("docs.python") ||
    url.includes("npmjs") ||
    url.includes("pkg.go") ||
    url.includes("crates.io") ||
    url.includes("localhost") ||
    url.includes("127.0.0.1") ||
    url.includes("claude.ai") ||
    url.includes("chatgpt.com") ||
    url.includes("chat.openai") ||
    url.includes("gemini.google") ||
    url.includes("copilot") ||
    title.includes("code") ||
    title.includes("programming") ||
    title.includes("debug") ||
    title.includes("terminal") ||
    title.includes("vs code") ||
    title.includes("stack overflow")
  ) {
    return "Coding";
  }

  if (
    url.includes("whatsapp") ||
    url.includes("instagram") ||
    url.includes("facebook") ||
    url.includes("twitter") ||
    url.includes("x.com") ||
    url.includes("threads") ||
    url.includes("tiktok") ||
    url.includes("snapchat") ||
    url.includes("discord") ||
    url.includes("telegram") ||
    url.includes("linkedin") ||
    url.includes("reddit") ||
    url.includes("tumblr") ||
    url.includes("pinterest")
  ) {
    return "Social";
  }

  if (url.includes("youtube")) {
    if (
      title.includes("lecture") ||
      title.includes("tutorial") ||
      title.includes("course") ||
      title.includes("learn") ||
      title.includes("how to") ||
      title.includes("explained")
    ) {
      return "Study";
    }
    return "Entertainment";
  }
  if (
    url.includes("netflix") ||
    url.includes("primevideo") ||
    url.includes("hotstar") ||
    url.includes("hulu") ||
    url.includes("disneyplus") ||
    url.includes("twitch") ||
    url.includes("spotify") ||
    url.includes("soundcloud") ||
    url.includes("crunchyroll") ||
    url.includes("9anime") ||
    url.includes("chess.com") ||
    url.includes("miniclip") ||
    url.includes("roblox") ||
    title.includes("video") ||
    title.includes("movie") ||
    title.includes("watch") ||
    title.includes("episode") ||
    title.includes("season")
  ) {
    return "Entertainment";
  }
  if (
    url.includes("mail.google") ||
    url.includes("outlook") ||
    url.includes("calendar.google") ||
    url.includes("meet.google") ||
    url.includes("zoom.us") ||
    url.includes("slack.com") ||
    url.includes("trello") ||
    url.includes("asana") ||
    url.includes("jira") ||
    url.includes("confluence") ||
    url.includes("figma") ||
    url.includes("miro") ||
    url.includes("airtable") ||
    url.includes("sheets.google") ||
    url.includes("drive.google") ||
    title.includes("inbox") ||
    title.includes("meeting") ||
    title.includes("calendar")
  ) {
    return "Productivity";
  }

  return "Other";
}

chrome.storage.local.get(
  ["tabData", "SESSION_START", "focusMode", "focusTabIds"],
  (res) => {
    focusModeActive = res.focusMode || false;
    if (focusModeActive && res.focusTabIds?.length) {
      focusWhitelist = new Set(res.focusTabIds);
      realFocusTabId = res.focusTabIds[0];
    }
    SESSION_ID = res.SESSION_START || Date.now();
    chrome.storage.local.set({ SESSION_START: SESSION_ID });

    lastScore = 0;
    lastDistractionScore = 0;
    lastSwitchTimes = [];
    focusHistory = [];
    lastTotalSwitches = 0;
    tabStartTime = Date.now();
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs.length === 0) return;
      const tab = tabs[0];
      currentTabId = tab.id;
      tabStartTime = Date.now();

      if (tabData[currentTabId]) {
        tabData[currentTabId].timeSpent = 0;
      }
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
  },
);

function showNotification(message) {
  const id = "neurotab_" + Date.now();
  chrome.notifications.create(id, {
    type: "basic",
    iconUrl: chrome.runtime.getURL("icons/icon48.png"),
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
    case "Productivity":
      return "purple";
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
    if (tab.sessionId !== SESSION_ID) continue;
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
    Productivity: 1.0,
    Social: 0.6,
    Entertainment: 0.5,
    Other: 0.8,
  };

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
  const currentWindow = await chrome.windows.getCurrent();

  const tabs = await chrome.tabs.query({
    windowId: currentWindow.id,
  });

  const groups = {};

  for (let tab of tabs) {
    if (tab.pinned) continue;
    if (!tab.url) continue;
    if (
      tab.url.startsWith("chrome://") ||
      tab.url.startsWith("chrome-extension://")
    )
      continue;

    const category = classifyTab(tab.url, tab.title);

    if (!groups[category]) groups[category] = [];
    groups[category].push({
      id: tab.id,
      groupId: tab.groupId,
    });
  }

  const existingGroups = await chrome.tabGroups.query({
    windowId: currentWindow.id,
  });

  const existingGroupIds = {};

  for (let group of existingGroups) {
    if (group.title) {
      existingGroupIds[group.title.toLowerCase()] = group.id;
    }
  }

  for (let category in groups) {
    const tabObjects = groups[category];
    if (tabObjects.length === 0) continue;

    const key = category.toLowerCase();

    const validTabIds = tabObjects
      .filter((t) => t.id !== chrome.tabs.TAB_ID_NONE)
      .map((t) => t.id);

    try {
      if (existingGroupIds[key] !== undefined) {
        const targetGroupId = existingGroupIds[key];

        await chrome.tabs.group({
          tabIds: validTabIds,
          groupId: targetGroupId,
        });
      } else {
        const groupId = await chrome.tabs.group({
          tabIds: validTabIds,
        });

        await chrome.tabGroups.update(groupId, {
          title: category,
          color: getColor(category),
        });
      }
    } catch (err) {
      console.log("Grouping error:", err);
    }
  }
}
function maybeRegroup(tabId) {
  const prev = tabData[tabId]?.category;
  const next = classifyTab(
    tabData[tabId]?.url || "",
    tabData[tabId]?.title || "",
  );
  if (prev !== next) {
    groupedTabs.clear();
    triggerRegroup();
  }
}
function triggerRegroup() {
  clearTimeout(regroupTimeout);
  regroupTimeout = setTimeout(() => {
    groupTabsByCategory();
  }, 2000);
}
chrome.action.onClicked.addListener(() => {
  groupedTabs.clear();
  console.log("Reset grouping memory");
  triggerRegroup();
  updateIntentDebounced();
});

chrome.tabs.onRemoved.addListener((tabId) => {
  const now = Date.now();

  if (tabId === currentTabId && tabStartTime) {
    const timeSpent = now - tabStartTime;
    if (tabData[tabId]) tabData[tabId].timeSpent += timeSpent;
  }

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
      realFocusTabId = null;
      isRedirecting = false;
      return;
    }
    chrome.tabs.update(id, { active: true }).catch((err) => {
      if (err.message?.includes("dragging")) {
        // User is mid-drag — retry once after they've likely finished
        setTimeout(() => {
          chrome.tabs.update(id, { active: true }).catch(() => {
            isRedirecting = false;
          });
        }, 800);
      } else {
        console.log("nudgeBackToFocus error:", err);
        isRedirecting = false;
      }
    });
  });
}

function saveData() {
  const now = Date.now();
  if (now - lastSave < 100) return;
  lastSave = now;
  chrome.storage.local.set({ tabData });
}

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

  const switchesSinceLastTick = totalswitches > lastTotalSwitches;
  lastTotalSwitches = totalswitches;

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

function trackSwitchBurst() {
  const now = Date.now();
  lastSwitchTimes.push(now);
  lastSwitchTimes = lastSwitchTimes.filter((t) => now - t < 10000);
  return lastSwitchTimes.length >= 5;
}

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
    if (mainIntent !== lastGroupedIntent) {
      lastGroupedIntent = mainIntent;

      groupedTabs.clear();
      triggerRegroup();
      console.log("🔄 Regrouping due to intent change:", mainIntent);
    }
  }, 500);
}

chrome.commands.onCommand.addListener((command) => {
  if (command === "toggle-focus") {
    chrome.storage.local.get(["focusMode"], (res) => {
      const newState = !(res.focusMode || false);
      chrome.storage.local.set({ focusMode: newState });
    });
  }
});
chrome.tabs.onCreated.addListener((tab) => {
  if (!tab || tab.pinned) return;

  if (focusModeActive && focusWhitelist.size > 0) {
    if (tab.openerTabId && focusWhitelist.has(tab.openerTabId)) {
      focusWhitelist.add(tab.id);
      setTimeout(() => {
        groupedTabs.clear();
        triggerRegroup();
      }, 1000);
      return;
    }
    chrome.tabs.remove(tab.id, () => {
      if (chrome.runtime.lastError) return;
      nudgeBackToFocus(realFocusTabId);
      showNotification("🚫 New tab blocked in Focus Mode!");
    });
    return;
  }
  setTimeout(() => {
    groupedTabs.clear();
    triggerRegroup();
  }, 1000);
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
    tabData[currentTabId].events.push({
      start: tabStartTime,
      end: now,
      duration: timeSpent,
    });
    if (tabData[currentTabId].events.length > 50)
      tabData[currentTabId].events.shift();
    tabData[currentTabId].timeSpent += timeSpent;
  }

  const prevTabId = currentTabId;
  currentTabId = newTabId;
  tabStartTime = now;

  if (prevTabId && tabData[prevTabId]) {
    tabData[prevTabId].switchCount = (tabData[prevTabId].switchCount || 0) + 1;
  }

  // ← snapshot BEFORE any async work
  const focusTabAtSwitch = realFocusTabId;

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

    saveData();
    updateIntentDebounced();

    if (!focusModeActive || isRedirecting) {
      // Not in focus mode — update realFocusTabId normally
      const intentNow = getSafeIntent();
      if (intentNow.includes("Study") || intentNow.includes("Coding")) {
        realFocusTabId = newTabId;
      }
      clearTimeout(timer);
      timer = setTimeout(cleanupAndLimit, 1500);
      return;
    }

    clearTimeout(distractionTimer);

    if (trackSwitchBurst()) {
      showWarning("🚨 High distraction burst detected!");
    }
    if (focusWhitelist.has(newTabId)) {
      clearTimeout(timer);
      timer = setTimeout(cleanupAndLimit, 1500);
      return;
    }

    if (focusTabAtSwitch && newTabId !== focusTabAtSwitch) {
      isRedirecting = true;
      focusModeStats.blockedCount++;
      chrome.storage.local.set({ focusModeStats });
      nudgeBackToFocus(focusTabAtSwitch);
      showNotification("🚫 Stay focused! Redirecting back.");
      setTimeout(() => {
        isRedirecting = false;
      }, 1000);
      clearTimeout(timer);
      timer = setTimeout(cleanupAndLimit, 1500);
      return;
    }

    // Tab is allowed — now safe to update realFocusTabId
    const intentNow = getSafeIntent();
    if (intentNow.includes("Study") || intentNow.includes("Coding")) {
      realFocusTabId = newTabId;
    }

    clearTimeout(timer);
    timer = setTimeout(cleanupAndLimit, 1500);
  });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete") {
    clearTimeout(timer);
    updateTabCategory(tabId);
    updateIntentDebounced();
    if (
      tab.url &&
      !tab.url.startsWith("chrome://") &&
      !tab.url.startsWith("chrome-extension://")
    ) {
      maybeRegroup(tabId);
    }
  }
});

setInterval(cleanupAndLimit, 60000);

setInterval(() => {
  try {
    const now = Date.now();
    const metrics = calculateFocusMetrics(tabData);
    const intent = getSafeIntent();

    // ── Flow streak tracking ──────────────────────────────────────────────
    if (metrics.flowState) {
      flowStreak++;
      if (flowStreak === 60 && !focusModeAutoOffered) {
        focusModeAutoOffered = true;
        chrome.storage.local.get(["focusMode"], (res) => {
          if (!res.focusMode) {
            showNotification(
              "🔥 You're in flow! Enable Focus Mode to protect it?",
            );
          }
        });
      }
    } else {
      flowStreak = 0;
      focusModeAutoOffered = false;
    }

    // ── Live snapshot with active tab's current time included ─────────────
    const liveTabData = {};
    for (const id in tabData) {
      liveTabData[id] = { ...tabData[id] };
    }
    if (currentTabId && liveTabData[currentTabId] && tabStartTime) {
      liveTabData[currentTabId].timeSpent += now - tabStartTime;
    }

    chrome.storage.local.set({ focusMetrics: metrics });

    try {
      chrome.runtime.sendMessage(
        {
          type: "LIVE_UPDATE",
          payload: {
            tabData: liveTabData,
            intent,
            focusMetrics: metrics,
            SESSION_ID,
            now,
            recentSwitch: metrics.recentSwitch,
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
