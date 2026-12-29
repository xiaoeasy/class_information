/**
 * 蛻變教育集團 — 家長與學生課程異動查詢結果頁控制器
 * 純唯讀顯示，整合 ScheduleStore 與 CalendarExport
 */
(function (global, doc) {
  'use strict';

  var FALLBACK_PAGES = {
    'huiwen-elementary': {
      pageKey: 'huiwen-elementary',
      campusKey: 'huiwen',
      campusName: '惠文校區',
      deptName: '國小部',
      fullName: '惠文校國小部',
      phone: '(04)2255-8093',
      phoneTel: 'tel:0422558093',
      deptClass: 'dept-elementary'
    },
    'huiwen-junior': {
      pageKey: 'huiwen-junior',
      campusKey: 'huiwen',
      campusName: '惠文校區',
      deptName: '國中部',
      fullName: '惠文校國中部',
      phone: '(04)2251-0606',
      phoneTel: 'tel:0422510606',
      deptClass: 'dept-junior'
    },
    'huiwen-senior': {
      pageKey: 'huiwen-senior',
      campusKey: 'huiwen',
      campusName: '惠文校區',
      deptName: '高中部',
      fullName: '惠文校高中部',
      phone: '(04)2255-2270',
      phoneTel: 'tel:0422552270',
      deptClass: 'dept-senior'
    },
    'xitun-elementary': {
      pageKey: 'xitun-elementary',
      campusKey: 'xitun',
      campusName: '西屯校區',
      deptName: '國小部',
      fullName: '西屯校國小部',
      phone: '(04)2702-1318',
      phoneTel: 'tel:0427021318',
      deptClass: 'dept-elementary'
    },
    'xitun-junior': {
      pageKey: 'xitun-junior',
      campusKey: 'xitun',
      campusName: '西屯校區',
      deptName: '國中部',
      fullName: '西屯校國中部',
      phone: '(04)2708-8028',
      phoneTel: 'tel:0427088028',
      deptClass: 'dept-junior'
    }
  };

  var REASON_CLASS_MAP = {
    '調課': 'reason-reschedule',
    '補課': 'reason-makeup',
    '加課': 'reason-extra',
    '停課': 'reason-cancel'
  };

  var state = {
    pageKey: '',
    pageMeta: null,
    allRecords: [],
    selectedClass: '',
    showExpired: false,
    toastTimer: null
  };

  function getTodayIsoDate() {
    var now = new Date();
    var y = now.getFullYear();
    var m = ('0' + (now.getMonth() + 1)).slice(-2);
    var d = ('0' + now.getDate()).slice(-2);
    return y + '-' + m + '-' + d;
  }

  function normalizeIsoDate(raw) {
    if (!raw) return '';
    var str = String(raw).trim();
    var m = str.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
    if (!m) return '';
    return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  }

  function getEffectiveDate(rec) {
    if (!rec) return '';
    var raw = rec.reason === '停課'
      ? (rec.origDate || rec.newDate || '')
      : (rec.newDate || rec.origDate || '');
    return normalizeIsoDate(raw);
  }

  function getLatestDate(rec) {
    if (!rec) return '';
    var orig = normalizeIsoDate(rec.origDate);
    var next = normalizeIsoDate(rec.newDate);
    if (orig && next) {
      return orig > next ? orig : next;
    }
    return next || orig || '';
  }

  function isRecordExpired(rec, todayIso) {
    // 原定上課日期與變更上課日期「兩個日期都已過去」才判定為過期
    var latest = getLatestDate(rec);
    if (!latest) return false;
    return latest < todayIso;
  }

  function getEl(id) {
    return doc.getElementById(id);
  }

  function resolvePageMeta(pageKey) {
    if (!pageKey) return null;
    var schemas = global.SCHEDULE_SCHEMAS;
    if (schemas && schemas.pages) {
      if (Array.isArray(schemas.pages)) {
        for (var i = 0; i < schemas.pages.length; i++) {
          if (schemas.pages[i] && schemas.pages[i].pageKey === pageKey) {
            return schemas.pages[i];
          }
        }
      } else if (schemas.pages[pageKey]) {
        return schemas.pages[pageKey];
      }
    }
    return FALLBACK_PAGES[pageKey] || null;
  }

  function formatScheduleDisplay(date, period, time) {
    var parts = [];
    if (date) parts.push(date);
    if (period) parts.push(period);
    if (time) parts.push(time);
    return parts.join(' ');
  }

  function formatUpdatedAt(raw) {
    if (!raw) return '—';
    var d = new Date(raw);
    if (isNaN(d.getTime())) {
      return String(raw);
    }
    var y = d.getFullYear();
    var m = ('0' + (d.getMonth() + 1)).slice(-2);
    var day = ('0' + d.getDate()).slice(-2);
    var hh = ('0' + d.getHours()).slice(-2);
    var mm = ('0' + d.getMinutes()).slice(-2);
    return y + '/' + m + '/' + day + ' ' + hh + ':' + mm;
  }

  function showToast(message, type) {
    var el = getEl('queryExportMessage');
    if (!el) return;
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
    }
    el.textContent = message;
    el.className = 'qr-toast is-visible ' + (type === 'warn' ? 'is-warn' : 'is-success');
    state.toastTimer = setTimeout(function () {
      el.className = 'qr-toast';
      el.textContent = '';
    }, 4000);
  }

  function updateSyncStatus() {
    var el = getEl('syncStatus');
    if (!el) return;

    var store = global.ScheduleStore;
    if (!store || typeof store.getSyncState !== 'function') {
      el.textContent = '本機資料模式';
      el.className = 'qr-sync-pill sync-local';
      return;
    }

    var syncState = store.getSyncState();
    if (!syncState) {
      el.textContent = '本機資料模式';
      el.className = 'qr-sync-pill sync-local';
      return;
    }

    if (typeof syncState === 'string') {
      el.textContent = syncState;
      el.className = 'qr-sync-pill';
      return;
    }

    var status = syncState.status || syncState.state || '';
    var mode = syncState.mode || '';
    var text = syncState.label || syncState.message || '';

    if (!text) {
      if (mode === 'local' || status === 'local') {
        text = '本機瀏覽器模式';
      } else if (status === 'syncing' || status === 'loading') {
        text = '雲端同步中…';
      } else if (status === 'synced' || status === 'ok' || status === 'online') {
        text = '已與雲端同步';
      } else if (status === 'error' || status === 'offline') {
        text = '雲端連線失敗（顯示快取）';
      } else {
        text = '資料已就緒';
      }
    }

    el.textContent = text;
    if (status === 'synced' || status === 'ok' || status === 'online') {
      el.className = 'qr-sync-pill sync-synced';
    } else if (status === 'error' || status === 'offline') {
      el.className = 'qr-sync-pill sync-error';
    } else if (status === 'syncing' || status === 'loading') {
      el.className = 'qr-sync-pill sync-syncing';
    } else if (mode === 'local' || status === 'local') {
      el.className = 'qr-sync-pill sync-local';
    } else {
      el.className = 'qr-sync-pill';
    }
  }

  function readLocalFallback(pageKey) {
    try {
      var raw = global.localStorage.getItem('tuibian_schedule_v1_' + pageKey);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function loadRecords() {
    var store = global.ScheduleStore;
    if (store && typeof store.list === 'function') {
      try {
        var result = store.list(state.pageKey);
        if (result && typeof result.then === 'function') {
          result.then(function (list) {
            state.allRecords = Array.isArray(list) ? list : [];
            renderList();
          }).catch(function () {
            state.allRecords = readLocalFallback(state.pageKey);
            renderList();
          });
          return;
        }
        state.allRecords = Array.isArray(result) ? result : [];
        renderList();
        return;
      } catch (e) {
        // Fallback to localStorage below
      }
    }
    state.allRecords = readLocalFallback(state.pageKey);
    renderList();
  }

  function getTimeScopedRecords() {
    var todayIso = getTodayIsoDate();
    var active = [];
    var expired = [];
    for (var i = 0; i < state.allRecords.length; i++) {
      var rec = state.allRecords[i];
      if (!rec) continue;
      if (isRecordExpired(rec, todayIso)) {
        expired.push(rec);
      } else {
        active.push(rec);
      }
    }
    return {
      todayIso: todayIso,
      active: active,
      expired: expired,
      scoped: state.showExpired ? active.concat(expired) : active
    };
  }

  function renderClassChips(scopedRecords) {
    var wrap = getEl('classFilterWrap');
    var bar = getEl('classFilterBar');
    if (!wrap || !bar) return;

    var counts = {};
    var names = [];
    for (var i = 0; i < scopedRecords.length; i++) {
      var cls = (scopedRecords[i].className || '').trim();
      if (!cls) continue;
      if (!counts[cls]) {
        counts[cls] = 0;
        names.push(cls);
      }
      counts[cls] += 1;
    }

    if (state.selectedClass && !counts[state.selectedClass]) {
      state.selectedClass = '';
    }

    while (bar.firstChild) {
      bar.removeChild(bar.firstChild);
    }

    if (names.length <= 1) {
      wrap.hidden = true;
      return;
    }

    wrap.hidden = false;
    names.sort(function (a, b) {
      return a.localeCompare(b, 'zh-Hant');
    });

    function createChip(label, value, count) {
      var btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'qr-chip' + (state.selectedClass === value ? ' is-active' : '');
      btn.setAttribute('aria-pressed', state.selectedClass === value ? 'true' : 'false');
      btn.textContent = label;

      var span = doc.createElement('span');
      span.className = 'qr-chip-count';
      span.textContent = '(' + count + ')';
      btn.appendChild(span);

      btn.addEventListener('click', function () {
        state.selectedClass = (state.selectedClass === value && value !== '') ? '' : value;
        renderList();
      });
      return btn;
    }

    bar.appendChild(createChip('全部班級', '', scopedRecords.length));
    for (var j = 0; j < names.length; j++) {
      bar.appendChild(createChip(names[j], names[j], counts[names[j]]));
    }
  }

  function getFilteredRecords(scopeInfo) {
    var info = scopeInfo || getTimeScopedRecords();
    var searchEl = getEl('querySearchInput');
    var reasonEl = getEl('queryFilterReason');
    var keyword = searchEl ? searchEl.value.trim().toLowerCase() : '';
    var selectedReason = reasonEl ? reasonEl.value : '';
    var selectedClass = state.selectedClass;
    var todayIso = info.todayIso;

    var filtered = info.scoped.filter(function (rec) {
      if (!rec) return false;
      if (selectedClass && (rec.className || '').trim() !== selectedClass) {
        return false;
      }
      if (selectedReason && rec.reason !== selectedReason) {
        return false;
      }
      if (keyword) {
        var haystack = [
          rec.className || '',
          rec.teacher || '',
          rec.newLocation || '',
          rec.reason || '',
          rec.origDate || '',
          rec.newDate || ''
        ].join(' ').toLowerCase();
        if (haystack.indexOf(keyword) === -1) {
          return false;
        }
      }
      return true;
    });

    // 未來異動依日期由近到遠排序；已過期排在後面且依日期由新到舊
    filtered.sort(function (a, b) {
      var expA = isRecordExpired(a, todayIso);
      var expB = isRecordExpired(b, todayIso);
      if (expA !== expB) return expA ? 1 : -1;

      var da = getEffectiveDate(a);
      var db = getEffectiveDate(b);
      if (da && db && da !== db) {
        return expA ? db.localeCompare(da) : da.localeCompare(db);
      }
      if (da && !db) return -1;
      if (!da && db) return 1;

      var ta = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
      var tb = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
      if (isNaN(ta)) ta = 0;
      if (isNaN(tb)) tb = 0;
      return tb - ta;
    });

    return filtered;
  }

  function createDetailBox(labelText, valueText, isHighlight) {
    var box = doc.createElement('div');
    box.className = 'qr-detail-item' + (isHighlight ? ' is-highlight' : '');

    var label = doc.createElement('span');
    label.className = 'qr-detail-label';
    label.textContent = labelText;

    var value = doc.createElement('span');
    value.className = 'qr-detail-value';
    value.textContent = valueText;

    box.appendChild(label);
    box.appendChild(value);
    return box;
  }

  function buildRecordCard(record, todayIso) {
    var expired = isRecordExpired(record, todayIso || getTodayIsoDate());
    var card = doc.createElement('article');
    card.className = 'qr-card' + (expired ? ' is-expired' : '');

    // Top row: reason badge + class name + teacher
    var top = doc.createElement('div');
    top.className = 'qr-card-top';

    var titleWrap = doc.createElement('div');
    titleWrap.className = 'qr-card-title-wrap';

    var badge = doc.createElement('span');
    var reasonText = record.reason || '異動';
    badge.className = 'qr-reason-badge ' + (REASON_CLASS_MAP[reasonText] || 'reason-reschedule');
    badge.textContent = reasonText;

    var classHeading = doc.createElement('h2');
    classHeading.className = 'qr-class-name';
    classHeading.textContent = record.className || '未填寫班級';

    titleWrap.appendChild(badge);
    titleWrap.appendChild(classHeading);

    if (expired) {
      var expBadge = doc.createElement('span');
      expBadge.className = 'qr-expired-badge';
      expBadge.textContent = '已過期';
      titleWrap.appendChild(expBadge);
    }

    var teacherTag = doc.createElement('span');
    teacherTag.className = 'qr-teacher-tag';
    teacherTag.textContent = '授課教師：' + (record.teacher || '未填寫');

    top.appendChild(titleWrap);
    top.appendChild(teacherTag);
    card.appendChild(top);

    // Detail grid: original schedule, new schedule, new location
    var grid = doc.createElement('div');
    grid.className = 'qr-card-grid';

    var origDisplay = formatScheduleDisplay(record.origDate, record.origPeriod, record.origTime);
    var newDisplay = formatScheduleDisplay(record.newDate, record.newPeriod, record.newTime);
    var locDisplay = record.newLocation ? String(record.newLocation).trim() : '';

    var origText = origDisplay || (record.reason === '加課' ? '加課（無原定時段）' : '—');
    var newText = newDisplay || (record.reason === '停課' ? '停課（無變更時段）' : '—');
    var locText = locDisplay || (record.reason === '停課' ? '停課無需到班' : '—');

    grid.appendChild(createDetailBox('原定上課時段', origText, record.reason === '停課'));
    grid.appendChild(createDetailBox('變更上課時段', newText, record.reason !== '停課' && Boolean(newDisplay)));
    grid.appendChild(createDetailBox('變更後上課地點', locText, false));

    card.appendChild(grid);

    // Footer row: updatedAt + dual calendar sync buttons
    var footer = doc.createElement('div');
    footer.className = 'qr-card-footer';

    var updated = doc.createElement('span');
    updated.className = 'qr-updated-at';
    updated.textContent = '最後更新：' + formatUpdatedAt(record.updatedAt);

    var actions = doc.createElement('div');
    actions.className = 'qr-cal-actions';

    var calExport = global.CalendarExport;
    var googleUrl = calExport ? calExport.buildGoogleCalendarUrl(record, state.pageMeta) : '';

    if (googleUrl) {
      var googleLink = doc.createElement('a');
      googleLink.className = 'qr-cal-btn qr-cal-btn-google';
      googleLink.href = googleUrl;
      googleLink.target = '_blank';
      googleLink.rel = 'noopener noreferrer';
      googleLink.textContent = '加到安卓手機行事曆';
      actions.appendChild(googleLink);
    } else {
      var disabledGoogle = doc.createElement('button');
      disabledGoogle.type = 'button';
      disabledGoogle.className = 'qr-cal-btn qr-cal-btn-google is-disabled';
      disabledGoogle.disabled = true;
      disabledGoogle.title = '此筆紀錄尚未填寫日期，無法建立行事曆事件';
      disabledGoogle.textContent = '加到安卓手機行事曆';
      actions.appendChild(disabledGoogle);
    }

    var icsBtn = doc.createElement('button');
    icsBtn.type = 'button';
    icsBtn.className = 'qr-cal-btn qr-cal-btn-ics';
    icsBtn.textContent = '加到蘋果手機行事曆';

    if (!googleUrl || !calExport) {
      icsBtn.disabled = true;
      icsBtn.title = '此筆紀錄尚未填寫日期，無法匯出 .ics';
    } else {
      icsBtn.addEventListener('click', function () {
        var ok = calExport.downloadSingle(record, state.pageMeta);
        if (ok) {
          showToast('已下載「' + (record.className || '課程異動') + '」行事曆檔 (.ics)', 'success');
        } else {
          showToast('此筆紀錄缺少有效日期，無法產生行事曆檔。', 'warn');
        }
      });
    }

    actions.appendChild(icsBtn);
    footer.appendChild(updated);
    footer.appendChild(actions);
    card.appendChild(footer);

    return card;
  }

  function renderList() {
    var container = getEl('resultList');
    var countEl = getEl('queryResultCount');
    var exportAllBtn = getEl('btnExportAllIcs');
    var toggleExpiredBtn = getEl('toggleExpiredBtn');
    if (!container) return;

    var scopeInfo = getTimeScopedRecords();
    renderClassChips(scopeInfo.scoped);

    var filtered = getFilteredRecords(scopeInfo);
    var totalAll = state.allRecords.length;
    var activeCount = scopeInfo.active.length;
    var expiredCount = scopeInfo.expired.length;

    if (toggleExpiredBtn) {
      if (expiredCount > 0) {
        toggleExpiredBtn.hidden = false;
        toggleExpiredBtn.className = 'qr-expired-toggle' + (state.showExpired ? ' is-active' : '');
        toggleExpiredBtn.setAttribute('aria-pressed', state.showExpired ? 'true' : 'false');
        toggleExpiredBtn.textContent = state.showExpired
          ? '隱藏已過期 (' + expiredCount + ')'
          : '顯示已過期 (' + expiredCount + ')';
      } else {
        toggleExpiredBtn.hidden = true;
      }
    }

    var searchVal = (getEl('querySearchInput') && getEl('querySearchInput').value.trim()) || '';
    var reasonVal = (getEl('queryFilterReason') && getEl('queryFilterReason').value) || '';
    var hasFilter = Boolean(searchVal || reasonVal || state.selectedClass);

    if (countEl) {
      if (hasFilter) {
        countEl.textContent = '符合條件 ' + filtered.length + ' 筆（目前範圍 ' + scopeInfo.scoped.length + ' 筆）';
      } else if (expiredCount > 0 && !state.showExpired) {
        countEl.textContent = '近期異動 ' + activeCount + ' 筆（已自動隱藏 ' + expiredCount + ' 筆過期）';
      } else {
        countEl.textContent = '共 ' + scopeInfo.scoped.length + ' 筆課程異動';
      }
    }

    if (exportAllBtn) {
      exportAllBtn.disabled = filtered.length === 0;
      exportAllBtn.textContent = hasFilter
        ? '匯出目前篩選異動 (' + filtered.length + ' 筆 .ics)'
        : '一鍵匯出本部門近期異動 (.ics)';
    }

    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    if (filtered.length === 0) {
      var empty = doc.createElement('div');
      empty.className = 'qr-empty-state';

      var title = doc.createElement('p');
      title.className = 'qr-empty-title';
      if (totalAll === 0) {
        title.textContent = '目前尚無課程異動公告';
      } else if (!hasFilter && activeCount === 0 && expiredCount > 0 && !state.showExpired) {
        title.textContent = '目前沒有今日起的近期課程異動';
      } else {
        title.textContent = '找不到符合篩選條件的異動紀錄';
      }

      var desc = doc.createElement('p');
      desc.className = 'qr-empty-desc';
      if (totalAll === 0) {
        desc.textContent = '本部門目前沒有調課、補課、加課或停課資訊；如有疑問歡迎透過 LINE 群組或致電洽詢。';
      } else if (!hasFilter && activeCount === 0 && expiredCount > 0 && !state.showExpired) {
        desc.textContent = '過去共有 ' + expiredCount + ' 筆已過期異動，如需查閱請點選上方「顯示已過期」按鈕。';
      } else {
        desc.textContent = '請嘗試切換班級、清除搜尋關鍵字或變更異動事由條件。';
      }

      empty.appendChild(title);
      empty.appendChild(desc);
      container.appendChild(empty);
      return;
    }

    var frag = doc.createDocumentFragment();
    for (var i = 0; i < filtered.length; i++) {
      frag.appendChild(buildRecordCard(filtered[i], scopeInfo.todayIso));
    }
    container.appendChild(frag);
  }

  function highlightFooterPhone(pageKey) {
    var list = getEl('allPhonesList');
    if (!list) return;
    var items = list.querySelectorAll('.qr-phone-item');
    for (var i = 0; i < items.length; i++) {
      if (items[i].getAttribute('data-page') === pageKey) {
        items[i].classList.add('is-active');
      } else {
        items[i].classList.remove('is-active');
      }
    }
  }

  function showInvalidPageState() {
    var invalidSec = getEl('invalidPageSection');
    var toolbarSec = getEl('queryToolbarSection');
    var resultSec = getEl('resultSection');
    var phoneCard = getEl('currentDeptPhoneCard');
    var syncEl = getEl('syncStatus');

    if (invalidSec) invalidSec.hidden = false;
    if (toolbarSec) toolbarSec.hidden = true;
    if (resultSec) resultSec.hidden = true;
    if (phoneCard) phoneCard.hidden = true;
    if (syncEl) {
      syncEl.textContent = '未選擇部門';
      syncEl.className = 'qr-sync-pill sync-error';
    }
  }

  function bindEvents() {
    var searchEl = getEl('querySearchInput');
    var reasonEl = getEl('queryFilterReason');
    var exportAllBtn = getEl('btnExportAllIcs');
    var toggleExpiredBtn = getEl('toggleExpiredBtn');

    if (searchEl) {
      searchEl.addEventListener('input', renderList);
    }
    if (reasonEl) {
      reasonEl.addEventListener('change', renderList);
    }
    if (toggleExpiredBtn) {
      toggleExpiredBtn.addEventListener('click', function () {
        state.showExpired = !state.showExpired;
        renderList();
      });
    }
    if (exportAllBtn) {
      exportAllBtn.addEventListener('click', function () {
        if (!global.CalendarExport) {
          showToast('行事曆匯出模組尚未載入，請重新整理頁面。', 'warn');
          return;
        }
        var targetRecords = getFilteredRecords();
        if (targetRecords.length === 0) {
          showToast('目前無可匯出的課程異動紀錄。', 'warn');
          return;
        }
        var res = global.CalendarExport.downloadBatch(targetRecords, state.pageMeta);
        if (res && res.downloaded) {
          showToast('已成功匯出 ' + res.count + ' 筆課程異動至行事曆檔 (.ics)', 'success');
        } else {
          showToast('目前紀錄缺少有效日期，無法產生行事曆檔。', 'warn');
        }
      });
    }
  }

  function init() {
    var params = new URLSearchParams(global.location.search);
    var pageKey = (params.get('page') || '').trim();
    var meta = resolvePageMeta(pageKey);

    if (!meta) {
      showInvalidPageState();
      return;
    }

    state.pageKey = pageKey;
    state.pageMeta = meta;

    if (meta.deptClass) {
      doc.body.classList.add(meta.deptClass);
    }

    doc.title = meta.fullName + ' — 課程異動查詢結果 — 蛻變教育集團';

    var badgeEl = getEl('queryCampusBadge');
    if (badgeEl) {
      badgeEl.textContent = meta.campusName + ' ‧ 家長與學生課程異動查詢';
    }

    var titleEl = getEl('queryDeptTitle');
    if (titleEl) {
      titleEl.textContent = meta.fullName + ' 課程異動';
    }

    // 顯示當前部門聯絡電話高亮卡片
    var phoneCard = getEl('currentDeptPhoneCard');
    var phoneName = getEl('currentDeptPhoneName');
    var phoneLink = getEl('currentDeptPhoneLink');
    if (phoneCard && phoneName && phoneLink && meta.phone) {
      phoneCard.hidden = false;
      phoneName.textContent = meta.fullName + ' 聯絡電話：' + meta.phone;
      phoneLink.href = meta.phoneTel || ('tel:' + meta.phone.replace(/[^0-9+]/g, ''));
      phoneLink.textContent = '一鍵撥號 ' + meta.phone;
    }

    highlightFooterPhone(pageKey);
    bindEvents();
    updateSyncStatus();
    loadRecords();

    var store = global.ScheduleStore;
    if (store) {
      if (typeof store.subscribe === 'function') {
        store.subscribe(function (evt) {
          updateSyncStatus();
          if (!evt || evt.type !== 'syncState') {
            loadRecords();
          }
        });
      }
      if (typeof store.syncAll === 'function') {
        try {
          var syncPromise = store.syncAll();
          if (syncPromise && typeof syncPromise.then === 'function') {
            syncPromise.then(function () {
              updateSyncStatus();
              loadRecords();
            }).catch(function () {
              updateSyncStatus();
            });
          }
        } catch (e) {
          updateSyncStatus();
        }
      }
    }
  }

  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window, document);
