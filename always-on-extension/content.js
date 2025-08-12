// Content script injected at document_start to override APIs early.

// Global flag for enabled state.
let isEnabled = false;

// Storage change listener for dynamic updates (though full effect requires reload).
chrome.storage.onChanged.addListener((changes) => {
  if (changes.enabled) {
    isEnabled = changes.enabled.newValue;
    console.log(`Always Active mode ${isEnabled ? 'enabled' : 'disabled'}. Reload page for full effect.`);
  }
});

// Load initial state from storage.
chrome.storage.get('enabled', (data) => {
  isEnabled = !!data.enabled;
  if (isEnabled) {
    applyOverrides();
  }
});

// Function to apply all overrides when enabled.
function applyOverrides() {
  console.log('Applying Always Active overrides.');

  // Override Visibility API to always report visible.
  Object.defineProperty(document, 'visibilityState', {
    get: () => isEnabled ? 'visible' : document.visibilityState,
    configurable: true
  });
  Object.defineProperty(document, 'hidden', {
    get: () => isEnabled ? false : document.hidden,
    configurable: true
  });

  // Override addEventListener to intercept and neutralize visibilitychange, blur, focus.
  const targets = [window, document];
  targets.forEach(target => {
    const originalAddEventListener = target.addEventListener;
    target.addEventListener = function(type, listener, options) {
      if (isEnabled && ['visibilitychange', 'blur', 'focus'].includes(type)) {
        // Do nothing: prevent adding the listener.
        return;
      }
      return originalAddEventListener.apply(this, arguments);
    };
  });

  // Override IntersectionObserver to always report as intersecting.
  const OriginalIntersectionObserver = window.IntersectionObserver;
  window.IntersectionObserver = function(callback, options) {
    const proxyCallback = (entries, observer) => {
      if (isEnabled) {
        // Modify entries to always be intersecting.
        entries.forEach(entry => {
          entry.isIntersecting = true;
          entry.intersectionRatio = 1;
        });
      }
      callback(entries, observer);
    };
    return new OriginalIntersectionObserver(proxyCallback, options);
  };

  // Web Worker for unthrottled timers.
  const workerCode = `
    self.timers = {};
    self.onmessage = function(e) {
      const {cmd, id, delay, isInterval} = e.data;
      if (cmd === 'set') {
        const timerFn = isInterval ? setInterval : setTimeout;
        const timer = timerFn(() => self.postMessage(id), delay);
        self.timers[id] = {timer, isInterval};
      } else if (cmd === 'clear') {
        const {timer, isInterval} = self.timers[id] || {};
        if (timer) {
          const clearFn = isInterval ? clearInterval : clearTimeout;
          clearFn(timer);
          delete self.timers[id];
        }
      }
    };
  `;
  const workerBlob = new Blob([workerCode], {type: 'application/javascript'});
  const worker = new Worker(URL.createObjectURL(workerBlob));

  // Timer management.
  let timerId = 0;
  const callbacks = {};
  const intervals = new Set(); // Track interval IDs.

  worker.onmessage = (e) => {
    const id = e.data;
    const cb = callbacks[id];
    if (cb) {
      cb();
    }
    if (!intervals.has(id)) {
      delete callbacks[id];
    }
  };

  // Override setTimeout.
  const originalSetTimeout = window.setTimeout;
  window.setTimeout = function(fn, delay = 0) {
    if (!isEnabled) return originalSetTimeout(fn, delay);
    const id = timerId++;
    callbacks[id] = fn;
    worker.postMessage({cmd: 'set', id, delay, isInterval: false});
    return id;
  };

  // Override clearTimeout.
  const originalClearTimeout = window.clearTimeout;
  window.clearTimeout = function(id) {
    if (!isEnabled) return originalClearTimeout(id);
    delete callbacks[id];
    worker.postMessage({cmd: 'clear', id});
  };

  // Override setInterval.
  const originalSetInterval = window.setInterval;
  window.setInterval = function(fn, delay = 0) {
    if (!isEnabled) return originalSetInterval(fn, delay);
    const id = timerId++;
    callbacks[id] = fn;
    intervals.add(id);
    worker.postMessage({cmd: 'set', id, delay, isInterval: true});
    return id;
  };

  // Override clearInterval.
  const originalClearInterval = window.clearInterval;
  window.clearInterval = function(id) {
    if (!isEnabled) return originalClearInterval(id);
    delete callbacks[id];
    intervals.delete(id);
    worker.postMessage({cmd: 'clear', id});
  };

  // Override requestAnimationFrame using hacked setTimeout (approx 16ms frame).
  const originalRAF = window.requestAnimationFrame;
  window.requestAnimationFrame = function(cb) {
    if (!isEnabled) return originalRAF(cb);
    return window.setTimeout(() => cb(performance.now()), 16);
  };

  // Override cancelAnimationFrame.
  const originalCAF = window.cancelAnimationFrame;
  window.cancelAnimationFrame = function(id) {
    if (!isEnabled) return originalCAF(id);
    return window.clearTimeout(id);
  };

  // Connect to background service worker for activity signals.
  const port = chrome.runtime.connect({name: 'activity'});
  port.onMessage.addListener(() => {
    // Receive ping: keeps tab somewhat awake.
  });
}