function calculateFocusMetrics(tabData) {
  let totalTime = 0;
  let maxTime = 0;
  let totalSwitches = 0;
  let tabCount = 0;

  for (let tabId in tabData) {
    const data = tabData[tabId];

    totalTime += data.timeSpent;
    totalSwitches += data.switchCount;
    tabCount++;

    if (data.timeSpent > maxTime) {
      maxTime = data.timeSpent;
    }
  }

  let focusScore = totalTime > 0 ? (maxTime / totalTime) * 100 : 0;
  let distractionIndex = tabCount > 0 ? totalSwitches / tabCount : 0;

  return {
    totalTime,
    focusScore: focusScore.toFixed(2),
    distractionIndex: distractionIndex.toFixed(2),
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
chrome.storage.local.get(["tabData"], (result) => {
  const tabData = result.tabData || {};

  const metrics = calculateFocusMetrics(tabData);
  const groups = groupByCategory(tabData);

  let html = "";

  for (let category in groups) {
    html += `<b>${category}</b>: ${groups[category].length} tabs<br>`;
  }

  document.getElementById("categories").innerHTML = html;

  document.getElementById("focus").innerText = metrics.focusScore;
  document.getElementById("time").innerText = Math.floor(
    metrics.totalTime / 1000,
  );
  document.getElementById("distraction").innerText = metrics.distractionIndex;
  const focusEl = document.getElementById("focus");

  if (metrics.focusScore > 70) {
    focusEl.style.color = "lightgreen";
  } else if (metrics.focusScore > 40) {
    focusEl.style.color = "orange";
  } else {
    focusEl.style.color = "red";
  }
  const focusTabId = getFocusTab(tabData);

  if (focusTabId && tabData[focusTabId]) {
    document.getElementById("focusTab").innerText =
      tabData[focusTabId].title || "Unknown Tab";
  }
});
chrome.storage.local.get(["tabData", "intent"], (result) => {
  const tabData = result.tabData || {};
  const intent = result.intent || "Unknown";

  document.getElementById("intent").innerText = intent;
});
document.getElementById("toggleFocus").addEventListener("click", () => {
  chrome.storage.local.get(["focusMode"], (res) => {
    const newState = !res.focusMode;

    chrome.storage.local.set({ focusMode: newState });

    alert("Focus Mode: " + (newState ? "ON" : "OFF"));
  });
});
document.getElementById("resetSession").addEventListener("click", () => {
  chrome.storage.local.set({ tabData: {} }, () => {
    alert("Session Reset!");
  });
});
function renderCategories(tabData) {
  const groups = groupByCategory(tabData);

  let html = "";

  for (let category in groups) {
    html += `<b>${category}</b>: ${groups[category].length} tabs<br>`;
  }

  document.getElementById("categories").innerHTML = html;
}
function loadUI() {
  chrome.storage.local.get(["tabData", "intent"], (result) => {
    const tabData = result.tabData || {};
    const intent = result.intent || "Unknown";

    document.getElementById("intent").innerText = intent;

    const focusTabId = getFocusTab(tabData);

    if (focusTabId && tabData[focusTabId]) {
      document.getElementById("focusTab").innerText =
        tabData[focusTabId].title || "Loading...";
    }

    const metrics = calculateFocusMetrics(tabData);

    document.getElementById("focus").innerText = metrics.focusScore;
    document.getElementById("time").innerText = Math.floor(
      metrics.totalTime / 1000,
    );
    document.getElementById("distraction").innerText = metrics.distractionIndex;
    renderCategories(tabData);
  });
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local") {
    if (changes.tabData || changes.intent) {
      loadUI();
    }
  }
});
loadUI();
