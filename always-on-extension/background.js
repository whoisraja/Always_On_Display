// Service worker to send activity signals to connected content scripts.

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'activity') {
    // Send ping every 300ms to simulate activity.
    setInterval(() => {
      port.postMessage({ping: true});
    }, 300);
  }
});