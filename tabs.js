/*
  tabs.js — tab bar of the client workspace (index.html).
  Tabs (in this order): summary | progress (InBody) | analysis | foodplan | weekly | monthly | training.
  Each tab is an independent panel; the existing element ids inside them are unchanged.
  Fires  "tab:changed" {tab}  so a panel can refresh itself when it becomes visible.
*/
(function () {
  'use strict';

  var TABS = ['summary', 'progress', 'analysis', 'foodplan', 'weekly', 'monthly', 'training'];
  var active = 'summary';

  function setTab(name, focus) {
    if (TABS.indexOf(name) === -1) return;

    active = name;

    TABS.forEach(function (tab) {
      var btn = document.getElementById('tab-' + tab);
      var panel = document.getElementById('panel-' + tab);
      var on = tab === name;

      if (btn) {
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
        btn.tabIndex = on ? 0 : -1;
      }

      if (panel) panel.classList.toggle('hidden', !on);
    });

    if (focus) {
      var current = document.getElementById('tab-' + name);
      if (current) current.focus();
    }

    window.dispatchEvent(new CustomEvent('tab:changed', { detail: { tab: name } }));
  }

  document.addEventListener('click', function (event) {
    var btn = event.target.closest ? event.target.closest('[data-tab]') : null;
    if (btn && btn.closest('#workTabs')) setTab(btn.getAttribute('data-tab'));
  });

  // Arrow keys move between tabs (respecting RTL / LTR).
  document.addEventListener('keydown', function (event) {
    var btn = event.target.closest ? event.target.closest('#workTabs [data-tab]') : null;
    if (!btn) return;

    var rtl = document.documentElement.getAttribute('dir') === 'rtl';
    var step = 0;

    if (event.key === 'ArrowRight') step = rtl ? -1 : 1;
    else if (event.key === 'ArrowLeft') step = rtl ? 1 : -1;
    else if (event.key === 'Home') step = -TABS.length;
    else if (event.key === 'End') step = TABS.length;
    else return;

    event.preventDefault();

    var index = TABS.indexOf(btn.getAttribute('data-tab'));
    var next = Math.max(0, Math.min(TABS.length - 1, index + step));
    setTab(TABS[next], true);
  });

  // A client with no InBody record yet starts on "progress" (that is where the first
  // measurement is entered). Otherwise the tab the trainer is on is kept.
  window.addEventListener('client:ready', function () {
    var hasRecords = typeof state !== 'undefined' && state.inbodyHistory && state.inbodyHistory.length;
    if (active === 'summary' && !hasRecords) setTab('progress');
  });

  window.appTabs = {
    set: setTab,
    get: function () { return active; }
  };
})();
