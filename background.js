console.log("NeuroTab background running 🚀");

let currentTabId = null;
let tabStartTime = null;
let timer = null;
const tabData = {};
let saveTimer = null;
let groupedTabs = new Set();
chrome.storage.local.get(["tabData"], (result) => {
  if (result.tabData) {
    Object.assign(tabData, result.tabData);
    console.log("Loaded tabData from storage:", tabData);
  }
});

function classifyTab(url, title) {
  url = url.toLowerCase();
  title = title.toLowerCase();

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

  if (
    url.includes("youtube") ||
    url.includes("netflix") ||
    url.includes("primevideo") ||
    title.includes("video") ||
    title.includes("movie")
  ) {
    return "Entertainment";
  }

  return "Other";
}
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
    tabData[tabId].category = classifyTab(tab.url, tab.title);
    tabData[tabId].lastActive = Date.now();

    chrome.storage.local.set({ tabData: tabData });

    console.log("Updated category:", tabData[tabId]);
  });
}
function groupByCategory(tabData) {
  const groups = {};

  for (let tabId in tabData) {
    const tab = tabData[tabId];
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
function detectIntent(tabdata) {
  let categoryTime = {};
  let totalTime = 0;
  let totalSwitches = 0;
  const now = Date.now();
  const TIME_WINDOW = 5 * 60 * 1000;
  for (let tabId in tabData) {
    const tab = tabData[tabId];
    if (!tab.lastActive || now - tab.lastActive > TIME_WINDOW) {
      continue;
    }
    const category = tab.category || "Other";
    const time = tab.timeSpent || 0;

    totalTime += time;
    totalSwitches += tab.switchCount || 0;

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

  if (focusRatio > 0.6 && totalSwitches < 15) {
    return dominantCategory + " Mode";
  }

  if (totalSwitches > 20) {
    return "Distracted Mode ⚠️";
  }

  return "Mixed Mode";
}
async function groupTabsByCategory() {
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
  updateIntent();
});
chrome.tabs.onRemoved.addListener((tabId) => {
  delete tabData[tabId];

  chrome.storage.local.set({ tabData: tabData });
  updateIntent();
});
function updateIntent() {
  const intent = detectIntent(tabData);

  chrome.storage.local.set({ intent: intent });
}
function calculateFocusMetrics(tabData) {
  let totaltime = 0,
    maxtime = 0,
    totalswitches = 0,
    tabcount = 0;
  for (const tabId in tabData) {
    const data = tabData[tabId];
    totaltime += data.timeSpent;
    totalswitches += data.switchCount;
    tabcount++;
    if (data.timeSpent > maxtime) {
      maxtime = data.timeSpent;
    }
  }
  let focusScore = 0;

  if (totaltime > 0) {
    focusScore = (maxtime / totaltime) * 100;
  }
  let distractionScore = 0;
  if (totalswitches > 0) {
    distractionScore = (totalswitches / tabcount) * 100;
  }
  return {
    totaltime,
    focusScore: focusScore.toFixed(2),
    distractionIndex: distractionScore.toFixed(2),
  };
}
function getFocusTab(tabData) {
  let maxTime = 0;
  let focusTabId = null;

  for (let tabId in tabData) {
    if (tabData[tabId].timeSpent > maxTime) {
      maxTime = tabData[tabId].timeSpent;
      focusTabId = tabId;
    }
  }

  return focusTabId;
}
chrome.tabs.onActivated.addListener((activeInfo) => {
  const newTabId = activeInfo.tabId;
  const now = Date.now();

  if (currentTabId !== null && tabStartTime !== null) {
    const timeSpent = now - tabStartTime;

    if (!tabData[currentTabId]) {
      tabData[currentTabId] = {
        timeSpent: 0,
        switchCount: 0,
      };
    }

    tabData[currentTabId].timeSpent += timeSpent;
  }

  currentTabId = newTabId;
  tabStartTime = now;

  if (!tabData[newTabId]) {
    tabData[newTabId] = {
      timeSpent: 0,
      switchCount: 0,
    };
  }

  tabData[newTabId].switchCount += 1;
  chrome.tabs.get(newTabId, (tab) => {
    if (tab) {
      tabData[newTabId].title = tab.title || "No Title";
      tabData[newTabId].url = tab.url || "";

      tabData[newTabId].category = classifyTab(tab.url, tab.title);

      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        chrome.storage.local.set({ tabData });
      }, 1000);
    }
  });
  const metrics = calculateFocusMetrics(tabData);
  console.log("Focus Metrics:", metrics);
  const intent = detectIntent(tabData);

  chrome.storage.local.set({
    tabData: tabData,
    intent: intent,
  });
  if (intent.includes("Distracted")) {
    showNotification("⚠️ You are getting distracted!");
  }

  if (intent.includes("Study") || intent.includes("Coding")) {
    showNotification("🎯 You are in focus mode!");
  }
  tabData[newTabId].lastActive = Date.now();
  chrome.storage.local.get(["focusMode"], (res) => {
    if (res.focusMode) {
      const intent = detectIntent(tabData);

      if (intent.includes("Distracted")) {
        chrome.tabs.remove(newTabId);
        updateIntent();
      }
    }
  });
  updateTabCategory(newTabId);
  updateIntent();
});
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete") {
    clearTimeout(timer);
    updateTabCategory(newTabId);
    updateIntent();
    timer = setTimeout(() => {
      groupTabsByCategory();
    }, 1500);
  }
});
