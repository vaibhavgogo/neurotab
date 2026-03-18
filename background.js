console.log("NeuroTab background running 🚀");

let currentTabId = null;
let tabStartTime = null;
const tabData = {};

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
function calculateFocusMetrics(tabData) {
   let totaltime=0,maxtime=0,totalswitches=0,tabcount=0;
    for (const tabId in tabData) {
        const data = tabData[tabId];
        totaltime += data.timeSpent;
        totalswitches += data.switchCount;
        tabcount++;
        if(data.timeSpent > maxtime) {
            maxtime = data.timeSpent;
    }
}
   let focusScore = 0;

    if (totaltime > 0) {
        focusScore = (maxtime / totaltime) * 100;
    }
    let distractionScore = 0;
    if(totalswitches > 0) {
        distractionScore = ( totalswitches/tabcount) * 100;
    }
    return { totaltime,focusScore: focusScore.toFixed(2),
        distractionIndex: distractionScore.toFixed(2)};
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
                switchCount: 0
            };
        }

        tabData[currentTabId].timeSpent += timeSpent;
    }


    currentTabId = newTabId;
    tabStartTime = now;

    if (!tabData[newTabId]) {
        tabData[newTabId] = {
            timeSpent: 0,
            switchCount: 0
        };
    }

    tabData[newTabId].switchCount += 1;
chrome.tabs.get(newTabId, (tab) => {
    tabData[newTabId].title = tab.title;
    tabData[newTabId].url = tab.url;
});
    console.log("Switched to tab:", newTabId);
    console.log("Current tabData:", tabData);
    chrome.storage.local.set({ tabData: tabData }, () => {
    console.log("Data saved:", tabData);

    });
        const metrics = calculateFocusMetrics(tabData);
    console.log("Focus Metrics:", metrics);
});