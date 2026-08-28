// popup.js - Popup UI logic

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function updateStatus() {
  const tab = await getActiveTab();
  const status = document.getElementById('status');
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'GET_MARKDOWN' });
    if (res) {
      status.textContent = `${res.count} annotation${res.count === 1 ? '' : 's'} on this page`;
    }
  } catch (e) {
    status.textContent = 'Not available on this page';
    status.style.color = '#9ca3af';
  }
}

document.getElementById('toggle').addEventListener('click', async () => {
  const tab = await getActiveTab();
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE' });
    const status = document.getElementById('status');
    if (res?.active) {
      status.textContent = '✓ Annotation mode ON — click any element';
      status.className = 'status active';
    } else {
      status.textContent = 'Annotation mode OFF';
      status.className = 'status';
    }
  } catch (e) {
    alert('Cannot activate on this page (chrome:// or restricted URL)');
  }
});

document.getElementById('copy').addEventListener('click', async () => {
  const tab = await getActiveTab();
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'GET_MARKDOWN' });
    if (!res?.markdown) {
      alert('No annotations to copy');
      return;
    }
    await navigator.clipboard.writeText(res.markdown);
    const btn = document.getElementById('copy');
    const orig = btn.textContent;
    btn.textContent = `✓ Copied ${res.count} annotation${res.count === 1 ? '' : 's'}`;
    setTimeout(() => btn.textContent = orig, 1500);
  } catch (e) {
    alert('Cannot copy from this page');
  }
});

updateStatus();
