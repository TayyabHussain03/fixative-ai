// service-worker.js - MV3 background script
// Handles: keyboard shortcut routing + screenshot capture (needs privileged API)

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'toggle-annotator') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE' }).catch(() => {
        // Restricted URL (chrome://, chrome-extension://, web store) — silently ignore
      });
    }
  }
});

// Screenshot capture — content scripts can't call chrome.tabs.captureVisibleTab
// directly (it's a privileged API), so they message the service worker instead.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'CAPTURE_SCREENSHOT') {
    // Get the sender's window ID (windowId is on the tab, not the sender directly)
    chrome.tabs.get(sender.tab.id, (tab) => {
      chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }, (dataUrl) => {
        if (chrome.runtime.lastError) {
          sendResponse({ error: chrome.runtime.lastError.message });
        } else {
          sendResponse({ dataUrl });
        }
      });
    });
    return true; // keep the message channel open for async response
  }
});
