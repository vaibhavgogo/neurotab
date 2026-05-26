# NeuroTab 🧠🚀

> Intent-aware cognitive tab workspace engine for deep focus and distraction control.

NeuroTab is an intelligent Chrome Extension that analyzes browsing behavior in real time to detect user intent, measure focus quality, reduce distractions, and intelligently organize tabs into cognitive workspaces.

Built with Chrome Extension Manifest V3, NeuroTab combines behavioral analytics, real-time focus scoring, distraction prediction, intelligent tab grouping, and focus-mode enforcement into a productivity-first browsing experience.

---

## ✨ Features

### 🎯 Intelligent Intent Detection

NeuroTab automatically detects browsing intent such as:

- Study Mode
- Coding Mode
- Productivity Mode
- Entertainment Mode
- Distracted Mode ⚠️

using:
- tab activity analysis
- switching frequency
- weighted category scoring
- focus consistency tracking

---

### 📊 Real-Time Focus Analytics

Track:
- Focus Score
- Distraction Score
- Active Time
- Focus Trends
- Flow State Detection
- Top Productive Tabs

with live dashboard updates.

---

### 🔥 Flow State Detection

NeuroTab identifies deep-work sessions using:
- sustained active time
- low tab switching frequency
- focus score stabilization

When flow is detected, NeuroTab can recommend Focus Mode automatically.

---

### 🚫 Focus Mode

Focus Mode protects concentration by:
- locking browsing to selected tabs
- blocking distracting tabs
- redirecting users back to productive tabs
- tracking blocked distractions

Supports:
- up to 3 whitelisted tabs
- automatic focus sessions
- distraction intervention notifications

---

### 🧠 Smart Tab Classification

Tabs are automatically categorized into:
- Study
- Coding
- Productivity
- Social
- Entertainment
- Other

using:
- URL heuristics
- title analysis
- educational keyword detection

---

### 📂 Automatic Tab Grouping

NeuroTab dynamically groups tabs by cognitive intent using the Chrome Tab Groups API.

Example:
- Coding → Green Group
- Study → Blue Group
- Entertainment → Red Group

---

### 📈 Behavioral Analysis Engine

NeuroTab tracks:
- tab switching bursts
- attention fragmentation
- distraction probability
- focus decay
- intent stability
- cognitive consistency

using adaptive scoring algorithms.

---

# 🏗️ Tech Stack

- JavaScript (ES6+)
- Chrome Extension Manifest V3
- Chrome Tabs API
- Chrome Storage API
- Chrome Notifications API
- Chrome Tab Groups API
- Chrome Alarms API

---

# 📁 Project Structure

```txt
NeuroTab/
│
├── manifest.json
├── background.js
├── popup.js
├── popup.html
│
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
│
└── screenshots/