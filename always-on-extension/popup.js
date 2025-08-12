// Popup script to handle toggle.

const toggle = document.getElementById('toggle');

// Load current state.
chrome.storage.get('enabled', (data) => {
  toggle.checked = !!data.enabled;
});

// Save on change.
toggle.addEventListener('change', () => {
  const enabled = toggle.checked;
  chrome.storage.set({enabled});
});