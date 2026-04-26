document.addEventListener("DOMContentLoaded", () => {
  const DOM = {
    focus: document.getElementById("focus"),
    distraction: document.getElementById("distraction"),
    time: document.getElementById("time"),
    focusBadge: document.getElementById("focusBadge"),
    summary: document.getElementById("summary"),
    intent: document.getElementById("intent"),
    focusTab: document.getElementById("focusTab"),
    focusBar: document.getElementById("focusBar"),
    categories: document.getElementById("categories"),
    chart: document.getElementById("chart"),
    topTabs: document.getElementById("topTabs"),
    toggleFocus: document.getElementById("toggleFocus"),
    resetSession: document.getElementById("resetSession"),
  };
  let lastIntent = "";
  let lastRealScore = 0;
  let intentCooldown = 0;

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
      let time = data.timeSpent || 0;

      if (time > maxTime) {
        maxTime = time;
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
      if (
        tab.url.startsWith("chrome://") ||
        tab.url.startsWith("chrome-extension://")
      )
        continue;
      const category = tab.category || "Other";
      groups[category] = (groups[category] || 0) + 1;
    }
    return groups;
  }
  const CATEGORY_COLORS = {
    Study: "#3b82f6",
    Coding: "#22c55e",
    Entertainment: "#ef4444",
    Social: "#f59e0b",
    Productivity: "#a855f7",
    Other: "#6b7280",
  };
  function getColor(category) {
    return CATEGORY_COLORS[category] || CATEGORY_COLORS.Other;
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
    const el = DOM.intent;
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
    const bar = DOM.focusBar;
    if (!bar) return;
    const newScore = Math.max(0, Math.min(100, parseFloat(score) || 0));
    if (isSwitch) {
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
      lastRealScore = newScore;
      return;
    }
    if (newScore <= lastRealScore) return;
    bar.style.transition = "width 0.3s ease";
    bar.style.width = newScore + "%";
    applyBarColor(bar, newScore);

    lastRealScore = newScore;
  }
  function applyBarColor(bar, score) {
    if (score > 70) bar.style.background = "#4ade80";
    else if (score > 40) bar.style.background = "#facc15";
    else bar.style.background = "#ef4444";
  }

  function renderTopTabs(topTabsEl, topTabs) {
    if (!topTabsEl) return;
    const topIds = new Set(topTabs.map(([id]) => id));

    topTabsEl.querySelectorAll("[data-id]").forEach((el) => {
      if (!topIds.has(el.dataset.id)) {
        el.nextSibling?.remove();
        el.remove();
      }
    });

    // Add or update
    topTabs.forEach(([id, tab]) => {
      let span = topTabsEl.querySelector(`[data-id="${id}"]`);
      if (!span) {
        span = document.createElement("span");
        span.dataset.id = id;
        span.className = "topTab";
        span.onclick = () => chrome.tabs.update(parseInt(id), { active: true });
        topTabsEl.appendChild(span);
        topTabsEl.appendChild(document.createElement("br"));
      }
      span.textContent = tab.title.slice(0, 30);
      span.title = tab.title;
    });
  }
  function renderCategories(tabData, SESSION_ID) {
    const groups = groupByCategory(tabData, SESSION_ID);
    const container = DOM.categories;
    if (!container) return;
    const totalTabs = Object.values(groups).reduce((sum, n) => sum + n, 0) || 1;
    for (let category in groups) {
      const count = groups[category];
      const percent = (count / totalTabs) * 100;
      let row = container.querySelector(`[data-category="${category}"]`);
      if (!row) {
        row = document.createElement("div");
        row.dataset.category = category;
        row.style.margin = "6px 0";
        row.innerHTML = `
        <b>${category}</b>: <span class="cnt"></span>
        <div style="height:6px;background:#333;border-radius:4px;overflow:hidden;">
          <div class="bar" style="height:100%;background:${getColor(category)};border-radius:4px;transition:width 0.4s ease;width:0%"></div>
        </div>`;
        container.appendChild(row);
      }
      row.querySelector(".cnt").textContent = count;
      row.querySelector(".bar").style.width = percent + "%";
    }

    container.querySelectorAll("[data-category]").forEach((row) => {
      if (!groups[row.dataset.category]) row.remove();
    });
  }
  const chartState = { built: false, SESSION_ID: null };

  function renderChart(tabData, SESSION_ID) {
    const container = DOM.chart;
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

    const categoryKey = significantCategories
      .map(([c]) => c)
      .sort()
      .join(",");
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
  let currentFocusTabId = null;
  function setupFocusTabEvents() {
    const focusEl = DOM.focusTab;
    if (!focusEl) return;
    focusEl.onmouseenter = () => (focusEl.style.color = "#4ade80");
    focusEl.onmouseleave = () => (focusEl.style.color = "white");
    focusEl.onclick = () => {
      if (currentFocusTabId)
        chrome.tabs.update(parseInt(currentFocusTabId), { active: true });
    };
  }
  function updateFocusTab(tabData, SESSION_ID) {
    const focusTabId = getFocusTab(tabData, SESSION_ID);
    currentFocusTabId = focusTabId;
    let focusTitle = "No active tabs";

    if (focusTabId && tabData[focusTabId]) {
      focusTitle = tabData[focusTabId].title;
    } else {
      const firstTab = Object.values(tabData)[0];
      if (firstTab) focusTitle = firstTab.title;
    }

    if (focusTitle.length > 40) focusTitle = focusTitle.slice(0, 40) + "...";

    const focusEl = DOM.focusTab;
    if (!focusEl) return;

    focusEl.textContent = " " + focusTitle;
    focusEl.style.cursor = "pointer";
    focusEl.style.fontWeight = "bold";

    focusEl.title = "Click to switch to your most productive tab";
  }

  // ─── Live update handler ─────────────────────────────────────────────────────

  function updateUIFromLive(result) {
    if (!result.tabData || Object.keys(result.tabData).length === 0) return;
    const metrics = result.focusMetrics;
    const intent = result.intent;
    const tabData = result.tabData;
    const SESSION_ID = result.SESSION_ID;
    if (!metrics) return;
    DOM.focus.innerText = metrics.focusScore;
    DOM.distraction.innerText = metrics.distractionScore ?? 0;
    DOM.time.textContent = formatTime(metrics.totaltime);

    const summaryEl = DOM.summary;
    if (summaryEl) {
      summaryEl.innerText = `${generateSummary(intent, metrics.focusScore, metrics.distractionScore)} (${Math.floor(metrics.totaltime / 60000)} mins)`;
    }

    updateFocusBar(parseFloat(metrics.focusScore), result.recentSwitch);

    if (intent && intent !== lastIntent) {
      if (!intentCooldown || Date.now() - intentCooldown > 800) {
        DOM.intent.innerText = intent;
        applyIntentColor(intent);
        lastIntent = intent;
        intentCooldown = Date.now();
      }
    }

    if (result.tabData && SESSION_ID) {
      updateFocusTab(result.tabData, SESSION_ID);

      renderCategories(result.tabData, SESSION_ID);
      renderChart(result.tabData, SESSION_ID);

      // Update top tabs in-place
      const topTabs = getTopTabs(result.tabData, SESSION_ID);

      renderTopTabs(DOM.topTabs, topTabs);
    }
  }

  // ─── Focus mode toggle ───────────────────────────────────────────────────────

  const btn = DOM.toggleFocus;

  function updateButton(state) {
    btn.innerText = state ? "Disable Focus Mode" : "Enable Focus Mode";
  }

  chrome.storage.local.get(["focusMode"], (res) => {
    updateButton(res.focusMode || false);
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.focusMode) updateButton(changes.focusMode.newValue);
    if (changes.SESSION_START) {
      lastRealScore = 0;
      lastIntent = "";
      intentCooldown = 0;
      chartState.built = false;
      chartState.SESSION_ID = null;
      loadUI();
    }
    if (changes.intent) {
      const newIntent = changes.intent.newValue;
      if (!intentCooldown || Date.now() - intentCooldown > 800) {
        DOM.intent.innerText = newIntent;
        applyIntentColor(newIntent);
        lastIntent = newIntent;
        intentCooldown = Date.now();
      }
    }
    if (changes.focusMode || changes.focusModeStats) {
      chrome.storage.local.get(["focusMode", "focusModeStats"], (res) => {
        if (DOM.focusBadge) {
          DOM.focusBadge.textContent = res.focusMode
            ? `Focus Mode ON — ${res.focusModeStats?.blockedCount || 0} blocked`
            : "Focus Mode OFF";
          DOM.focusBadge.style.color = res.focusMode ? "#4ade80" : "#6b7280";
        }
      });
    }
  });

  btn.addEventListener("click", () => {
    chrome.storage.local.get(["focusMode"], (res) => {
      const newState = !(res.focusMode || false);

      if (newState) {
        chrome.tabs.query({ currentWindow: true }, (tabs) => {
          const validTabs = tabs.filter(
            (t) =>
              t.url &&
              !t.url.startsWith("chrome://") &&
              !t.url.startsWith("chrome-extension://"),
          );

          const selected = new Set();

          const overlay = document.createElement("div");
          overlay.style.cssText = `
          position:fixed;inset:0;background:rgba(0,0,0,0.75);z-index:9999;
          display:flex;flex-direction:column;padding:12px;gap:6px;overflow-y:auto;
        `;

          const heading = document.createElement("div");
          heading.style.cssText =
            "color:white;font-weight:bold;font-size:13px;margin-bottom:2px;";
          heading.textContent = "Pick up to 3 focus tabs:";
          overlay.appendChild(heading);

          const subheading = document.createElement("div");
          subheading.style.cssText =
            "color:#94a3b8;font-size:11px;margin-bottom:6px;";
          subheading.textContent = "0 / 3 selected";
          overlay.appendChild(subheading);

          validTabs.forEach((tab) => {
            const row = document.createElement("div");
            row.style.cssText = `
            background:#1e293b;border:0.5px solid #334155;border-radius:8px;
            padding:8px 10px;cursor:pointer;color:white;font-size:12px;
            display:flex;align-items:center;gap:8px;transition:background 0.15s;
          `;

            const checkbox = document.createElement("div");
            checkbox.style.cssText = `
            width:14px;height:14px;border-radius:3px;border:1.5px solid #475569;
            flex-shrink:0;display:flex;align-items:center;justify-content:center;
            font-size:10px;transition:all 0.15s;
          `;

            if (tab.favIconUrl) {
              const img = document.createElement("img");
              img.src = tab.favIconUrl;
              img.style.cssText = "width:14px;height:14px;flex-shrink:0;";
              img.onerror = () => img.remove();
              row.appendChild(checkbox);
              row.appendChild(img);
            } else {
              row.appendChild(checkbox);
            }

            const label = document.createElement("span");
            label.textContent = (tab.title || tab.url).slice(0, 35);
            label.title = tab.title || tab.url;
            row.appendChild(label);

            row.addEventListener("click", () => {
              if (selected.has(tab.id)) {
                selected.delete(tab.id);
                row.style.background = "#1e293b";
                row.style.borderColor = "#334155";
                checkbox.style.background = "transparent";
                checkbox.style.borderColor = "#475569";
                checkbox.textContent = "";
              } else {
                if (selected.size >= 3) {
                  subheading.style.color = "#ef4444";
                  subheading.textContent = "Max 3 tabs allowed!";
                  setTimeout(() => {
                    subheading.style.color = "#94a3b8";
                    subheading.textContent = `${selected.size} / 3 selected`;
                  }, 1200);
                  return;
                }
                selected.add(tab.id);
                row.style.background = "#1e3a5f";
                row.style.borderColor = "#3b82f6";
                checkbox.style.background = "#3b82f6";
                checkbox.style.borderColor = "#3b82f6";
                checkbox.textContent = "✓";
              }
              subheading.style.color = "#94a3b8";
              subheading.textContent = `${selected.size} / 3 selected`;
            });

            overlay.appendChild(row);
          });

          // Confirm button
          const confirmBtn = document.createElement("button");
          confirmBtn.textContent = "Start Focus Mode";
          confirmBtn.style.cssText = `
          margin-top:8px;padding:8px;border-radius:8px;border:none;
          background:#3b82f6;color:white;font-size:13px;cursor:pointer;
        `;
          confirmBtn.addEventListener("click", () => {
            if (selected.size === 0) {
              subheading.style.color = "#ef4444";
              subheading.textContent = "Pick at least 1 tab!";
              setTimeout(() => {
                subheading.style.color = "#94a3b8";
                subheading.textContent = `${selected.size} / 3 selected`;
              }, 1200);
              return;
            }
            overlay.remove();
            const focusTabIds = [...selected];
            chrome.storage.local.set({ focusMode: true, focusTabIds }, () => {
              showToast(
                `Focus Mode: ON — ${focusTabIds.length} tab${focusTabIds.length > 1 ? "s" : ""} whitelisted`,
              );
              updateButton(true);
            });
          });
          overlay.appendChild(confirmBtn);

          // Cancel
          const cancel = document.createElement("div");
          cancel.textContent = "Cancel";
          cancel.style.cssText = `
          color:#94a3b8;font-size:12px;text-align:center;
          cursor:pointer;padding:6px;
        `;
          cancel.onclick = () => overlay.remove();
          overlay.appendChild(cancel);

          document.body.appendChild(overlay);
        });
      } else {
        btn.disabled = true;
        chrome.storage.local.set({ focusMode: false }, () => {
          showToast("Focus Mode: OFF");
          updateButton(false);
          btn.disabled = false;
        });
      }
    });
  });

  DOM.resetSession.addEventListener("click", () => {
    if (!confirm("Reset your session data?")) return;
    chrome.storage.local.set(
      {
        tabData: {},
        intent: "Fresh Start",
        SESSION_START: Date.now(),
        focusMode: false,
      },
      () => {
        chrome.runtime.reload();
      },
    );
  });

  function loadUI() {
    chrome.storage.local.get(
      [
        "tabData",
        "intent",
        "SESSION_START",
        "focusMetrics",
        "focusMode",
        "focusModeStats",
      ],
      (result) => {
        const SESSION_START = result.SESSION_START || 0;
        const SESSION_ID = SESSION_START;
        const intent = result.intent || "Unknown";
        const metrics = result.focusMetrics;

        // Focus badge — always render
        if (DOM.focusBadge) {
          DOM.focusBadge.textContent = result.focusMode
            ? `Focus Mode ON — ${result.focusModeStats?.blockedCount || 0} blocked`
            : "Focus Mode OFF";
          DOM.focusBadge.style.color = result.focusMode ? "#4ade80" : "#6b7280";
        }

        // Filter to current session
        const rawTabData = result.tabData || {};
        const tabData = {};
        for (let id in rawTabData) {
          const tab = rawTabData[id];
          if (!tab || tab.sessionId !== SESSION_ID) continue;
          tabData[id] = tab;
        }

        if (intent !== lastIntent) {
          DOM.intent.innerText = intent;
          applyIntentColor(intent);
          lastIntent = intent;
        }

        updateFocusTab(tabData, SESSION_ID);
        renderTopTabs(DOM.topTabs, getTopTabs(tabData, SESSION_ID));

        // Metrics — reset bar if no data, otherwise populate
        if (!metrics || metrics.totaltime === 0) {
          lastRealScore = 0;
          const bar = DOM.focusBar;
          if (bar) {
            bar.style.transition = "none";
            bar.style.width = "0%";
            applyBarColor(bar, 0);
          }
          DOM.focus.innerText = "0";
          DOM.distraction.innerText = "0";
          DOM.time.textContent = "0s";
          DOM.summary.innerText = "Start browsing to see insights";
        } else {
          const score = parseFloat(metrics.focusScore);
          DOM.focus.innerText = metrics.focusScore;
          DOM.distraction.innerText = metrics.distractionScore ?? 0;
          DOM.time.textContent = formatTime(metrics.totaltime);
          DOM.summary.innerText = `${generateSummary(intent, score, metrics.distractionScore)} (${Math.floor(metrics.totaltime / 60000)} mins)`;
          updateFocusBar(score);
        }

        // Categories — show empty state if no tabs yet
        if (Object.keys(tabData).length === 0) {
          if (DOM.categories)
            DOM.categories.innerHTML = `
  <div style="opacity:0.7;font-size:12px;">
     
  </div>
`;
          if (DOM.chart) {
            DOM.chart.innerHTML = "<p>No data yet</p>";
            chartState.built = false;
          }
        } else {
          renderCategories(tabData, SESSION_ID);
          renderChart(tabData, SESSION_ID);
        }

        console.log("UI Loaded");
      },
    );
  }

  loadUI();
  setupFocusTabEvents();

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "LIVE_UPDATE") {
      updateUIFromLive(msg.payload);
    }
  });
});
