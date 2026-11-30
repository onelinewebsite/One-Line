(function () {
  'use strict';
  if (!('serviceWorker' in navigator)) return;
  // Same root scope/registration as older installed apps. Never clear localStorage,
  // IndexedDB, saved sessions, cart state or reload a user's in-progress form.
  navigator.serviceWorker.register('/sw.js', {
    scope: '/',
    updateViaCache: 'none'
  }).catch(error => console.warn('One-Line app update unavailable:', error));
})();
