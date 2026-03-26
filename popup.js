document.addEventListener("DOMContentLoaded", () => {
  function calculateFocusMetrics(tabData, SESSION_ID) {
    let totaltime = 0;
    let maxTime = 0;
    let totalSwitches = 0;
    let tabCount = 0;

    for (let tabId in tabData) {
      const data = tabData[tabId];

      if (data.sessionId !== SESSION_ID) continue;

      totaltime += data.timeSpent;

      totalSwitches += data.switchCount;
      tabCount++;

      if (data.timeSpent > maxTime) {
        maxTime = data.timeSpent;
      }
    }

    let focusScore = 0;
    let distractionIndex = 0;
    if (totaltime === 0 && tabCount === 1) {
      focusScore = 0;
      distractionIndex = 0;
    } else {
      focusScore = (maxTime / totaltime) * 100;
      distractionIndex = tabCount > 0 ? totalSwitches / tabCount : 0;
    }
    return {
      totaltime,
      focusScore: focusScore.toFixed(2),
      distractionIndex: distractionIndex.toFixed(2),
    };
  }
  const intentEl = document.getElementById("intent");

  function generateSummary(intent, focusScore, distraction) {
    if (intent.includes("Distracted")) {
      return " You're switching too often. Try focusing on one task.";
    }

    if (focusScore > 70) {
      return " Great focus! Keep it up.";
    }

    if (focusScore > 40) {
      return " Decent focus, but can improve.";
    }

    return " Try reducing distractions.";
  }
  function getFocusTab(tabData, SESSION_ID) {
    let maxTime = 0;
    let focusTabId = null;

    for (let tabId in tabData) {
      const data = tabData[tabId];

      if (data.sessionId !== SESSION_ID) continue;
      if (data.timeSpent > maxTime) {
        maxTime = data.timeSpent;
        focusTabId = tabId;
      }
    }

    return focusTabId;
  }
  function groupByCategory(tabData, SESSION_ID) {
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
  const btn = document.getElementById("toggleFocus");
  let isToggling = false;

  // 🔹 Function to update button UI
  function updateButton(state) {
    btn.innerText = state ? "Disable Focus Mode" : "Enable Focus Mode";
  }

  // 🔹 Initial load
  chrome.storage.local.get(["focusMode"], (res) => {
    updateButton(res.focusMode || false);
  });

  // 🔹 Listen for external changes (VERY IMPORTANT)
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.focusMode) {
      updateButton(changes.focusMode.newValue);
    }
  });

  // 🔹 Toggle logic
  btn.addEventListener("click", () => {
    if (isToggling) return;
    isToggling = true;

    chrome.storage.local.get(["focusMode"], (res) => {
      const newState = !(res.focusMode || false);

      chrome.storage.local.set({ focusMode: newState }, () => {
        if (chrome.runtime.lastError) {
          console.error(chrome.runtime.lastError);
          isToggling = false;
          return;
        }

        showToast("Focus Mode: " + (newState ? "ON" : "OFF"));
        updateButton(newState);

        isToggling = false;
      });
    });
  });
  document.getElementById("resetSession").addEventListener("click", () => {
    const confirmReset = confirm("Reset your session data?");

    if (!confirmReset) return;

    const newSessionStart = Date.now();

    chrome.storage.local.set(
      {
        tabData: {},
        intent: "Fresh Start",
        SESSION_START: newSessionStart,
      },
      () => {
        chrome.runtime.reload();
      },
    );
  });
  chrome.runtime.onInstalled.addListener(() => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs || tabs.length === 0) return;

      const tab = tabs[0];
      const tabId = tab.id;

      currentTabId = tabId;
      tabStartTime = Date.now();

      if (!tabData[tabId]) {
        tabData[tabId] = {
          timeSpent: 0,
          switchCount: 0,
        };
      }

      tabData[tabId].title = tab.title || "";
      tabData[tabId].url = tab.url || "";
      tabData[tabId].category = classifyTab(tab.url || "", tab.title || "");
      tabData[tabId].lastActive = Date.now();
      tabData[tabId].sessionId = SESSION_ID;

      saveData();
    });
  });

  function updateUIFromLive(result) {
    const metrics = result.focusMetrics;
    const intent = result.intent;
    const tabData = result.tabData;
    const now = result.now;

    if (!metrics) return;

    let liveTotal = metrics.totaltime;

    for (let id in tabData) {
      const tab = tabData[id];

      if (!tab.lastActive) continue;

      const delta = now - tab.lastActive;
      if (delta < 5000) {
        liveTotal += delta;
      }
    }

    document.getElementById("time").textContent = formatTime(liveTotal);

    document.getElementById("focus").innerText = metrics.focusScore;
    document.getElementById("distraction").innerText =
      metrics.distractionScore || metrics.distractionIndex;

    updateFocusBar(parseFloat(metrics.focusScore));

    if (intent && intent !== lastIntent) {
      document.getElementById("intent").innerText = intent;
      applyIntentColor(intent);
      lastIntent = intent;
    }
  }
  function renderChart(tabData) {
    const container = document.getElementById("chart");

    if (!container) return;

    const categoryTime = {};

    for (let id in tabData) {
      const tab = tabData[id];
      const cat = tab.category || "Other";

      categoryTime[cat] = (categoryTime[cat] || 0) + (tab.timeSpent || 0);
    }

    container.innerHTML = "";

    const total = Object.values(categoryTime).reduce((a, b) => a + b, 0);
    if (total === 0) {
      container.innerHTML = "<p>No data yet</p>";
      return;
    }

    for (let cat in categoryTime) {
      const percent = ((categoryTime[cat] / total) * 100).toFixed(1);
      if (percent <= 0.1) continue;
      const bar = document.createElement("div");

      bar.style.display = "flex";
      bar.style.justifyContent = "space-between";
      bar.style.alignItems = "center";

      bar.style.width = percent + "%";
      bar.style.background = getColor(cat);
      bar.style.margin = "6px 0";
      bar.style.padding = "6px 10px";
      bar.style.borderRadius = "8px";
      bar.style.color = "white";
      bar.style.fontSize = "12px";
      bar.style.whiteSpace = "nowrap";
      bar.style.overflow = "hidden";
      bar.style.transition = "width 0.5s ease";
      bar.style.minWidth = "80px";

      bar.innerHTML = `
      <span>${cat}</span>
      <span>${percent}%</span>
    `;

      container.appendChild(bar);
      bar.style.width = "0%";
      setTimeout(() => {
        bar.style.width = percent + "%";
      }, 50);
    }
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
  function showToast(msg) {
    const el = document.createElement("div");
    el.innerText = msg;
    el.style.position = "fixed";
    el.style.bottom = "10px";
    el.style.left = "10px";
    el.style.background = "#222";
    el.style.color = "#fff";
    el.style.padding = "8px";
    el.style.borderRadius = "6px";

    document.body.appendChild(el);

    setTimeout(() => el.remove(), 2000);
  }
  function renderCategories(tabData, SESSION_ID) {
    const groups = groupByCategory(tabData, SESSION_ID);
    let html = "";
    const totalTabs =
      Object.keys(groups).reduce((sum, key) => sum + groups[key].length, 0) ||
      1;

    for (let category in groups) {
      const count = groups[category].length;

      const percent = (count / totalTabs) * 100; // ⭐ percentage

      html += `
      <div style="margin:6px 0;">
        <b>${category}</b>: ${count}
        <div style="height:6px;background:#333;border-radius:4px;overflow:hidden;">
          <div style="width:${percent}%;height:100%;background:cyan;"></div>
        </div>
      </div>
    `;
    }

    document.getElementById("categories").innerHTML = html;
  }
  function applyIntentColor(intent) {
    const el = document.getElementById("intent");

    el.classList.remove("green", "red", "orange");

    if (intent.includes("Study") || intent.includes("Coding")) {
      el.classList.add("green");
    } else if (intent.includes("Distracted")) {
      el.classList.add("red");
    } else {
      el.classList.add("orange");
    }
  }
  let lastIntent = "";
  let lastFocus = "";

  function loadUI() {
    chrome.storage.local.get(
      ["tabData", "intent", "SESSION_START"],
      (result) => {
        const SESSION_START = result.SESSION_START || 0;
        let tabData = result.tabData || {};
        const intent = result.intent || "Unknown";
        const filteredData = {};
        for (let id in tabData) {
          const tab = tabData[id];

          if (!tab.lastActive) continue;
          if (tab.lastActive < SESSION_START) continue;

          filteredData[id] = tab;
        }

        tabData = filteredData;
        const SESSION_ID = SESSION_START;
        if (intent !== lastIntent) {
          document.getElementById("intent").innerText = intent;
          applyIntentColor(intent);
          lastIntent = intent;
        }

        const focusTabId = getFocusTab(tabData, SESSION_ID);
        let focusTitle = "No active tabs";

        if (focusTabId && tabData[focusTabId]) {
          focusTitle = tabData[focusTabId].title;
        } else {
          const firstTab = Object.values(tabData)[0];
          if (firstTab) focusTitle = firstTab.title;
        }

        if (focusTitle.length > 40) {
          focusTitle = focusTitle.slice(0, 40) + "...";
        }
        const focusEl = document.getElementById("focusTab");

        if (focusEl) {
          focusEl.innerHTML = " " + focusTitle;

          // UI styling
          focusEl.style.cursor = "pointer";
          focusEl.style.fontWeight = "bold";
          focusEl.style.transition = "0.2s";
          focusEl.title = "Click to switch to your most productive tab";

          // hover effect
          focusEl.onmouseenter = () => {
            focusEl.style.color = "#4ade80";
          };

          focusEl.onmouseleave = () => {
            focusEl.style.color = "white";
          };

          focusEl.onclick = () => {
            if (focusTabId) {
              chrome.tabs.update(parseInt(focusTabId), { active: true });
            }
          };
        }

        const metrics = calculateFocusMetrics(tabData, SESSION_ID);

        const groups = groupByCategory(tabData, SESSION_ID);
        const score = parseFloat(metrics.focusScore);
        updateFocusBar(score);
        let summary = "";

        if (metrics.focusScore > 70) {
          summary = " Deep focus session. Keep it up!";
        } else if (metrics.focusScore > 40) {
          summary = " Decent focus, but can improve.";
        } else {
          summary = " High distraction detected.";
        }
        document.getElementById("distraction").innerText =
          metrics.distractionIndex;
        document.getElementById("summary").innerText =
          metrics.totaltime > 0
            ? `${summary} (${Math.floor(metrics.totaltime / 60000)} mins)`
            : "Start browsing to see insights ";

        document.getElementById("focus").innerText = metrics.focusScore;

        const topTabs = getTopTabs(tabData, SESSION_ID);

        let topHtml = " ";

        topTabs.forEach(([id, tab]) => {
          topHtml += ` <span data-id="${id}" class="topTab">${tab.title}</span><br>`;
        });
        document.getElementById("time").textContent = formatTime(
          metrics.totaltime,
        );
        document.getElementById("topTabs").innerHTML = topHtml;
        document.querySelectorAll(".topTab").forEach((el) => {
          el.onclick = () => {
            chrome.tabs.update(parseInt(el.dataset.id), { active: true });
          };
        });
        renderCategories(tabData, SESSION_ID);
        renderChart(tabData);
      },
    );
    console.log("UI Loaded");
  }

  let currentWidth = 0;
  let targetWidth = 0;
  let isAnimating = false;

  function updateFocusBar(score) {
    const bar = document.getElementById("focusBar");
    if (!bar) return;

    let newScore = parseFloat(score) || 0;

    if (newScore > 70) bar.style.background = "#4ade80";
    else if (newScore > 40) bar.style.background = "#facc15";
    else bar.style.background = "#ef4444";

    if (newScore < currentWidth) {
      currentWidth = newScore;
      targetWidth = newScore;
      // bar.style.width = newScore + "%";
      return;
    }
    targetWidth = newScore;
    if (!isAnimating) {
      isAnimating = true;
      animateBar(bar);
    }
  }

  function animateBar(bar) {
    const diff = targetWidth - currentWidth;

    // smooth interpolation
    currentWidth += diff * 0.12;

    if (Math.abs(diff) < 0.1) {
      currentWidth = targetWidth;
    }

    bar.style.width = currentWidth + "%";

    if (currentWidth !== targetWidth) {
      requestAnimationFrame(() => animateBar(bar));
    } else {
      isAnimating = false;
    }
  }
  function formatTime(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;

    if (mins > 0) {
      return `${mins}m ${secs}s`;
    }
    return `${secs}s`;
  }
  function getTopTabs(tabData, SESSION_ID) {
    return Object.entries(tabData)
      .filter(([_, tab]) => tab.sessionId === SESSION_ID)
      .sort((a, b) => b[1].timeSpent - a[1].timeSpent)
      .slice(0, 3);
  }

  loadUI();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local") {
      if (changes.tabData || changes.intent) {
        loadUI();
      }
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "LIVE_UPDATE") {
      updateUIFromLive(msg.payload);
    }
  });
});
