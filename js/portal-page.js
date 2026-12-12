(function (global) {
  'use strict';

  function formatDateTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    var pad = function (n) { return n < 10 ? '0' + n : String(n); };
    return (
      d.getFullYear() + '/' +
      pad(d.getMonth() + 1) + '/' +
      pad(d.getDate()) + ' ' +
      pad(d.getHours()) + ':' +
      pad(d.getMinutes())
    );
  }

  function updateSyncBadge(el, state) {
    if (!el || !state) return;
    el.textContent = state.label || '本機儲存模式';
    el.classList.remove('sync-local', 'sync-syncing', 'sync-synced', 'sync-error');
    el.classList.add('sync-' + (state.status || 'local'));
    if (state.lastSyncAt) {
      el.title = '最後同步：' + formatDateTime(state.lastSyncAt);
    } else if (state.error) {
      el.title = state.error;
    }
  }

  function countReasons(records) {
    var result = { total: records.length, '調課': 0, '補課': 0, '加課': 0, '停課': 0 };
    records.forEach(function (r) {
      if (result.hasOwnProperty(r.reason)) {
        result[r.reason]++;
      }
    });
    return result;
  }

  function init(mode) {
    var schemas = global.SCHEDULE_SCHEMAS;
    var store = global.ScheduleStore;
    var xlsx = global.ScheduleXlsx;

    if (!schemas || !store) return;

    var syncStatusEl = document.getElementById('syncStatus');

    function refreshStats() {
      updateSyncBadge(syncStatusEl, store.getSyncState());

      var allPages = schemas.getAllPages();
      var pageCounts = {};
      var grandStats = { total: 0, '調課': 0, '補課': 0, '加課': 0, '停課': 0 };

      allPages.forEach(function (p) {
        var recs = store.list(p.pageKey);
        var stats = countReasons(recs);
        pageCounts[p.pageKey] = stats;
        grandStats.total += stats.total;
        grandStats['調課'] += stats['調課'];
        grandStats['補課'] += stats['補課'];
        grandStats['加課'] += stats['加課'];
        grandStats['停課'] += stats['停課'];
      });

      // Update per-page counters: [data-page-count="huiwen-elementary"]
      var pageCountEls = document.querySelectorAll('[data-page-count]');
      pageCountEls.forEach(function (el) {
        var key = el.getAttribute('data-page-count');
        var st = pageCounts[key];
        el.textContent = st ? String(st.total) : '0';
      });

      // Update per-campus counters: [data-campus-count="huiwen"]
      var campusCountEls = document.querySelectorAll('[data-campus-count]');
      campusCountEls.forEach(function (el) {
        var cKey = el.getAttribute('data-campus-count');
        var cPages = schemas.getCampusPages(cKey);
        var sum = 0;
        cPages.forEach(function (p) {
          sum += pageCounts[p.pageKey] ? pageCounts[p.pageKey].total : 0;
        });
        el.textContent = String(sum);
      });

      // Determine active scope stats for summary strip
      var scopeStats = grandStats;
      if (mode === 'huiwen' || mode === 'xitun') {
        scopeStats = { total: 0, '調課': 0, '補課': 0, '加課': 0, '停課': 0 };
        schemas.getCampusPages(mode).forEach(function (p) {
          var st = pageCounts[p.pageKey];
          if (st) {
            scopeStats.total += st.total;
            scopeStats['調課'] += st['調課'];
            scopeStats['補課'] += st['補課'];
            scopeStats['加課'] += st['加課'];
            scopeStats['停課'] += st['停課'];
          }
        });
      }

      var totalEl = document.getElementById('statTotal');
      var tiaokeEl = document.getElementById('statTiaoke');
      var bukeEl = document.getElementById('statBuke');
      var jiakeEl = document.getElementById('statJiake');
      var tingkeEl = document.getElementById('statTingke');

      if (totalEl) totalEl.textContent = String(scopeStats.total);
      if (tiaokeEl) tiaokeEl.textContent = String(scopeStats['調課']);
      if (bukeEl) bukeEl.textContent = String(scopeStats['補課']);
      if (jiakeEl) jiakeEl.textContent = String(scopeStats['加課']);
      if (tingkeEl) tingkeEl.textContent = String(scopeStats['停課']);
    }

    // Bind export buttons
    var btnExportAll = document.getElementById('btnExportAll');
    if (btnExportAll && xlsx) {
      btnExportAll.addEventListener('click', function () {
        xlsx.downloadAll();
      });
    }

    var campusExportBtns = document.querySelectorAll('[data-export-campus]');
    campusExportBtns.forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var cKey = btn.getAttribute('data-export-campus');
        if (xlsx && cKey) xlsx.downloadCampus(cKey);
      });
    });

    var pageExportBtns = document.querySelectorAll('[data-export-page]');
    pageExportBtns.forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var pKey = btn.getAttribute('data-export-page');
        if (xlsx && pKey) xlsx.downloadPage(pKey);
      });
    });

    var btnSyncNow = document.getElementById('btnSyncNow');
    if (btnSyncNow) {
      btnSyncNow.addEventListener('click', function () {
        store.syncAll();
      });
    }

    store.subscribe(refreshStats);
    refreshStats();
    store.syncAll();
  }

  global.PortalPage = {
    init: init
  };
})(window);
