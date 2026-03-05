console.log("NeuroTab background running 🚀");

let currentTabId = null;
let tabStartTime = null;
const tabData = {};
chrome.storage.local.get(["tabData"], (result) => {
    console.log("Full stored data:", result.tabData);
});
chrome.storage.local.get(["tabData"], (result) => {
    if (result.tabData) {
      Object.assign(tabData, result.tabData);  
        console.log("Loaded tabData from storage:", tabData);
        
    }
});

chrome.tabs.onActivated.addListener((activeInfo) => {
    const newTabId = activeInfo.tabId;
    const now = Date.now();

    // Calculate time spent on previous tab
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

    // Switch to new tab
    currentTabId = newTabId;
    tabStartTime = now;

    if (!tabData[newTabId]) {
        tabData[newTabId] = {
            timeSpent: 0,
            switchCount: 0
        };
    }

    tabData[newTabId].switchCount += 1;

    console.log("Switched to tab:", newTabId);
    console.log("Current tabData:", tabData);
      chrome.storage.local.set({ tabData: tabData }, () => {
        console.log("Data saved:", tabData);
    });
});