document.addEventListener("DOMContentLoaded", () => {
  let lastActiveTabId = null;
  let lastIntent = "";
  let lastRealScore = 0;
  let intentCooldown = 0;

  const intentEl = document.getElementById("intent");

  // ─── Helpers ────────────────────────────────────────────────────────────────

  function generateSummary(intent, focusScore, distraction) {
    if (intent.includes("Distracted"))
      return "High distraction detected. Reduce tab switching.";
    if (focusScore > 80) return "Deep focus state. You're in the zone!";
    if (focusScore > 60) return "Good focus. Stay consistent.";
    if (focusScore > 40) return "Moderate focus. Avoid distractions.";
    return "Low focus. Try single-tasking.";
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
      if (!groups[category]) groups[category] = [];
      groups[category].push(tab);
    }
    return groups;
  }

  function getColor(category) {
    switch (category) {
      case "Study":
        return "#3b82f6";
      case "Coding":
        return "#22c55e";
      case "Entertainment":
        return "#ef4444";
      case "Social":
        return "#f59e0b";
      default:
        return "#6b7280";
    }
  }

  function formatTime(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  }

  function getTopTabs(tabData, SESSION_ID) {
    return Object.entries(tabData)
      .filter(([_, tab]) => tab.sessionId === SESSION_ID)
      .sort((a, b) => b[1].timeSpent - a[1].timeSpent)
      .slice(0, 3);
  }

  // FIX: deduplicated toast guard — removes any existing toast before appending
  // a new one, so rapid button clicks don't stack multiple toasts.
  function showToast(msg) {
    const existing = document.querySelector(".nt-toast");
    if (existing) existing.remove();

    const el = document.createElement("div");
    el.className = "nt-toast";
    el.innerText = msg;
    el.style.cssText = `
      position:fixed;bottom:10px;left:10px;background:#222;color:#fff;
      padding:8px 12px;border-radius:6px;font-size:13px;z-index:9999;
    `;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2000);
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

  function updateFocusBar(score, isSwitch = false) {
    const bar = document.getElementById("focusBar");
    if (!bar) return;
    const newScore = Math.max(0, Math.min(100, parseFloat(score) || 0));

    if (!isSwitch && Math.abs(newScore - lastRealScore) < 0.5) return;

    if (isSwitch) {
      // FIX: detach element, update width, reattach — guarantees no animated
      // interpolation from old position. Simply setting transition:none is not
      // enough because the browser can still interpolate between reflows.
      const parent = bar.parentNode;
      const next = bar.nextSibling;
      parent.removeChild(bar);
      bar.style.transition = "none";
      bar.style.width = newScore + "%";
      applyBarColor(bar, newScore);
      parent.insertBefore(bar, next);
      // Re-enable smooth transition for recovery ticks
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          bar.style.transition = "width 0.3s ease";
        });
      });
    } else if (newScore < lastRealScore) {
      bar.style.transition = "none";
      void bar.offsetWidth;
      bar.style.width = newScore + "%";
      applyBarColor(bar, newScore);
    } else {
      bar.style.transition = "width 0.3s ease";
      bar.style.width = newScore + "%";
      applyBarColor(bar, newScore);
    }

    lastRealScore = newScore;
  }
  function applyBarColor(bar, score) {
    if (score > 70) bar.style.background = "#4ade80";
    else if (score > 40) bar.style.background = "#facc15";
    else bar.style.background = "#ef4444";
  }

  // FIX: renderCategories now uses getColor() for consistent per-category
  // colours, matching renderChart. Previously it hardcoded "cyan" for all bars.
  function renderCategories(tabData, SESSION_ID) {
    const groups = groupByCategory(tabData, SESSION_ID);
    let html = "";
    const totalTabs =
      Object.keys(groups).reduce((sum, key) => sum + groups[key].length, 0) ||
      1;

    for (let category in groups) {
      const count = groups[category].length;
      const percent = (count / totalTabs) * 100;
      html += `
        <div style="margin:6px 0;">
          <b>${category}</b>: ${count}
          <div style="height:6px;background:#333;border-radius:4px;overflow:hidden;">
            <div style="width:${percent}%;height:100%;background:${getColor(category)};border-radius:4px;transition:width 0.4s ease;"></div>
          </div>
        </div>
      `;
    }
    document.getElementById("categories").innerHTML = html;
  }

  // FIX: renderChart no longer destroys and recreates DOM every second.
  // On first call it builds the bar elements; on subsequent calls it updates
  // widths/labels in-place, preventing flicker and unnecessary reflows.
  const chartState = { built: false, SESSION_ID: null };

  function renderChart(tabData, SESSION_ID) {
    const container = document.getElementById("chart");
    if (!container) return;

    const categoryTime = {};
    for (let id in tabData) {
      const tab = tabData[id];
      if (!tab || tab.sessionId !== SESSION_ID) continue;
      const cat = tab.category || "Other";
      categoryTime[cat] = (categoryTime[cat] || 0) + (tab.timeSpent || 0);
    }

    const total = Object.values(categoryTime).reduce((a, b) => a + b, 0);
    if (total === 0) {
      container.innerHTML = "<p>No data yet</p>";
      chartState.built = false;
      return;
    }

    const sorted = Object.entries(categoryTime).sort((a, b) => b[1] - a[1]);
    const significantCategories = sorted.filter(
      ([, v]) => (v / total) * 100 > 0.1,
    );

    // Rebuild only when the session changes or the set of categories changes
    const categoryKey = significantCategories.map(([c]) => c).join(",");
    const needsRebuild =
      !chartState.built ||
      chartState.SESSION_ID !== SESSION_ID ||
      chartState.categoryKey !== categoryKey;

    if (needsRebuild) {
      container.innerHTML = "";
      for (let [cat] of significantCategories) {
        const bar = document.createElement("div");
        bar.dataset.category = cat;
        bar.style.cssText = `
          display:flex;justify-content:space-between;align-items:center;
          width:0%;background:${getColor(cat)};margin:6px 0;padding:6px 10px;
          border-radius:8px;color:white;font-size:12px;white-space:nowrap;
          overflow:hidden;transition:width 0.5s ease;min-width:80px;
        `;
        bar.innerHTML = `<span>${cat}</span><span class="pct"></span>`;
        container.appendChild(bar);
      }
      chartState.built = true;
      chartState.SESSION_ID = SESSION_ID;
      chartState.categoryKey = categoryKey;
    }

    // Update widths and labels in-place (no DOM recreation)
    for (let [cat, value] of significantCategories) {
      const percent = ((value / total) * 100).toFixed(1);
      const bar = container.querySelector(`[data-category="${cat}"]`);
      if (!bar) continue;
      // Defer so CSS transition fires even on first build
      requestAnimationFrame(() => {
        bar.style.width = percent + "%";
      });
      bar.querySelector(".pct").textContent = percent + "%";
    }
  }

  function updateFocusTab(tabData, SESSION_ID) {
    const focusTabId = getFocusTab(tabData, SESSION_ID);
    let focusTitle = "No active tabs";

    if (focusTabId && tabData[focusTabId]) {
      focusTitle = tabData[focusTabId].title;
    } else {
      const firstTab = Object.values(tabData)[0];
      if (firstTab) focusTitle = firstTab.title;
    }

    if (focusTitle.length > 40) focusTitle = focusTitle.slice(0, 40) + "...";

    const focusEl = document.getElementById("focusTab");
    if (!focusEl) return;

    focusEl.textContent = " " + focusTitle;
    focusEl.style.cursor = "pointer";
    focusEl.style.fontWeight = "bold";
    focusEl.style.transition = "0.2s";
    focusEl.title = "Click to switch to your most productive tab";

    focusEl.onmouseenter = () => {
      focusEl.style.color = "#4ade80";
    };
    focusEl.onmouseleave = () => {
      focusEl.style.color = "white";
    };
    focusEl.onclick = () => {
      if (focusTabId)
        chrome.tabs.update(parseInt(focusTabId), { active: true });
    };
  }

  // ─── Live update handler ─────────────────────────────────────────────────────

  function updateUIFromLive(result) {
    const metrics = result.focusMetrics;
    const intent = result.intent;
    const tabData = result.tabData;
    if (!metrics) return;
    document.getElementById("focus").innerText = metrics.focusScore;
    document.getElementById("distraction").innerText =
      metrics.distractionScore ?? 0;
    document.getElementById("time").textContent = formatTime(metrics.totaltime);

    const summaryEl = document.getElementById("summary");
    if (summaryEl) {
      summaryEl.innerText = `${generateSummary(intent, metrics.focusScore, metrics.distractionScore)} (${Math.floor(metrics.totaltime / 60000)} mins)`;
    }

    updateFocusBar(parseFloat(metrics.focusScore), result.recentSwitch);

    lastActiveTabId = result.activeTabId;

    if (intent && intent !== lastIntent) {
      if (!intentCooldown || Date.now() - intentCooldown > 800) {
        document.getElementById("intent").innerText = intent;
        applyIntentColor(intent);
        lastIntent = intent;
        intentCooldown = Date.now();
      }
    }

    if (result.tabData && result.SESSION_ID) {
      // FIX: update focus tab live so it reflects the current active tab,
      // not the tab that was active when the popup was opened.
      updateFocusTab(result.tabData, result.SESSION_ID);

      renderCategories(result.tabData, result.SESSION_ID);
      renderChart(result.tabData, result.SESSION_ID);

      // Update top tabs in-place
      const topTabs = getTopTabs(result.tabData, result.SESSION_ID);
      const topTabsEl = document.getElementById("topTabs");
      if (topTabsEl) {
        topTabsEl.innerHTML = "";
        topTabs.forEach(([id, tab]) => {
          const span = document.createElement("span");
          span.dataset.id = id;
          span.className = "topTab";
          span.textContent = tab.title;
          span.onclick = () =>
            chrome.tabs.update(parseInt(id), { active: true });
          topTabsEl.appendChild(span);
          topTabsEl.appendChild(document.createElement("br"));
        });
      }
    }
  }

  // ─── Focus mode toggle ───────────────────────────────────────────────────────

  const btn = document.getElementById("toggleFocus");
  let isToggling = false;

  function updateButton(state) {
    btn.innerText = state ? "Disable Focus Mode" : "Enable Focus Mode";
  }

  chrome.storage.local.get(["focusMode"], (res) => {
    updateButton(res.focusMode || false);
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.focusMode) updateButton(changes.focusMode.newValue);
    if (changes.intent) {
      const newIntent = changes.intent.newValue;
      if (!intentCooldown || Date.now() - intentCooldown > 800) {
        intentEl.innerText = newIntent;
        applyIntentColor(newIntent);
        lastIntent = newIntent;
        intentCooldown = Date.now();
      }
    }
  });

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

  // ─── Session reset ───────────────────────────────────────────────────────────

  document.getElementById("resetSession").addEventListener("click", () => {
    if (!confirm("Reset your session data?")) return;
    chrome.storage.local.set(
      { tabData: {}, intent: "Fresh Start", SESSION_START: Date.now() },
      () => {
        chrome.runtime.reload();
      },
    );
  });

  // ─── Initial load ────────────────────────────────────────────────────────────

  function loadUI() {
    chrome.storage.local.get(
      ["tabData", "intent", "SESSION_START", "focusMetrics"],
      (result) => {
        const SESSION_START = result.SESSION_START || 0;
        const SESSION_ID = SESSION_START;
        const intent = result.intent || "Unknown";
        const metrics = result.focusMetrics;

        // Filter to current session
        const rawTabData = result.tabData || {};
        const tabData = {};
        for (let id in rawTabData) {
          const tab = rawTabData[id];
          if (!tab.lastActive || tab.lastActive < SESSION_START) continue;
          tabData[id] = tab;
        }

        if (intent !== lastIntent) {
          document.getElementById("intent").innerText = intent;
          applyIntentColor(intent);
          lastIntent = intent;
        }

        updateFocusTab(tabData, SESSION_ID);

        const topTabs = getTopTabs(tabData, SESSION_ID);
        const topTabsEl = document.getElementById("topTabs");
        if (topTabsEl) {
          topTabsEl.innerHTML = "";
          topTabs.forEach(([id, tab]) => {
            const span = document.createElement("span");
            span.dataset.id = id;
            span.className = "topTab";
            span.textContent = tab.title;
            span.onclick = () =>
              chrome.tabs.update(parseInt(id), { active: true });
            topTabsEl.appendChild(span);
            topTabsEl.appendChild(document.createElement("br"));
          });
        }

        if (metrics) {
          const score = parseFloat(metrics.focusScore);
          document.getElementById("focus").innerText = metrics.focusScore;
          document.getElementById("distraction").innerText =
            metrics.distractionScore ?? 0;
          document.getElementById("time").textContent = formatTime(
            metrics.totaltime,
          );
          document.getElementById("summary").innerText =
            metrics.totaltime > 0
              ? `${generateSummary(intent, score, metrics.distractionScore)} (${Math.floor(metrics.totaltime / 60000)} mins)`
              : "Start browsing to see insights";

          updateFocusBar(score);
        }

        renderCategories(tabData, SESSION_ID);
        renderChart(tabData, SESSION_ID);
      },
    );
    console.log("UI Loaded");
  }

  loadUI();

  // ─── Message listener ────────────────────────────────────────────────────────

  let lastEventTime = 0;

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "LIVE_UPDATE") {
      updateUIFromLive(msg.payload);
    }
  });
});
