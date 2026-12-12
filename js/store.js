(function (global) {
  'use strict';

  var STORAGE_PREFIX = 'tuibian_schedule_v1_';
  var subscribers = [];
  var pollTimer = null;
  var syncInFlight = false;

  var syncState = {
    mode: 'local',      // 'local' | 'cloud'
    status: 'local',    // 'local' | 'syncing' | 'synced' | 'error'
    label: '本機儲存模式',
    lastSyncAt: null,
    error: null
  };

  function getConfig() {
    return global.SCHEDULE_CONFIG || {
      apiUrl: '',
      pollIntervalMs: 8000,
      adminPassword: '0910182016',
      defaultTimes: {
        '上午': '09:00-12:00',
        '中午': '13:30-16:30',
        '下午': '18:30-21:00'
      }
    };
  }

  function getSchemas() {
    return global.SCHEDULE_SCHEMAS || null;
  }

  function getApiUrl() {
    var cfg = getConfig();
    return cfg && typeof cfg.apiUrl === 'string' ? cfg.apiUrl.trim() : '';
  }

  function isCloudEnabled() {
    return getApiUrl().length > 0;
  }

  function storageKey(pageKey) {
    return STORAGE_PREFIX + String(pageKey || '');
  }

  function generateId() {
    var ts = Date.now().toString(36);
    var rand = Math.random().toString(36).slice(2, 8);
    return 'rec_' + ts + '_' + rand;
  }

  function normalizeRecord(raw) {
    var rec = raw || {};
    return {
      id: rec.id ? String(rec.id).trim() : generateId(),
      teacher: rec.teacher != null ? String(rec.teacher).trim() : '',
      reason: rec.reason != null ? String(rec.reason).trim() : '',
      className: rec.className != null ? String(rec.className).trim() : '',
      origDate: rec.origDate != null ? String(rec.origDate).trim() : '',
      origPeriod: rec.origPeriod != null ? String(rec.origPeriod).trim() : '',
      origTime: rec.origTime != null ? String(rec.origTime).trim() : '',
      newDate: rec.newDate != null ? String(rec.newDate).trim() : '',
      newPeriod: rec.newPeriod != null ? String(rec.newPeriod).trim() : '',
      newTime: rec.newTime != null ? String(rec.newTime).trim() : '',
      newLocation: rec.newLocation != null ? String(rec.newLocation).trim() : '',
      updatedAt: rec.updatedAt ? String(rec.updatedAt).trim() : new Date().toISOString()
    };
  }

  function sortRecords(records) {
    return records.slice().sort(function (a, b) {
      var ta = a.updatedAt ? Date.parse(a.updatedAt) : 0;
      var tb = b.updatedAt ? Date.parse(b.updatedAt) : 0;
      if (isNaN(ta)) ta = 0;
      if (isNaN(tb)) tb = 0;
      return tb - ta;
    });
  }

  function readLocal(pageKey) {
    try {
      var raw = global.localStorage.getItem(storageKey(pageKey));
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return sortRecords(parsed.map(normalizeRecord));
    } catch (e) {
      return [];
    }
  }

  function writeLocal(pageKey, records) {
    var normalized = sortRecords((records || []).map(normalizeRecord));
    try {
      global.localStorage.setItem(storageKey(pageKey), JSON.stringify(normalized));
    } catch (e) {
      // Ignore quota errors in private browsing
    }
    return normalized;
  }

  function notify(eventInfo) {
    var payload = eventInfo || { type: 'update' };
    subscribers.slice().forEach(function (cb) {
      try {
        cb(payload);
      } catch (e) {
        // Isolate subscriber errors
      }
    });
  }

  function setSyncState(patch) {
    syncState = Object.assign({}, syncState, patch);
    notify({ type: 'syncState', syncState: getSyncState() });
  }

  function getSyncState() {
    return Object.assign({}, syncState);
  }

  function verifyPassword(password) {
    var expected = String(getConfig().adminPassword || '0910182016');
    return String(password || '') === expected;
  }

  function postCloud(payload) {
    var url = getApiUrl();
    if (!url) {
      return Promise.reject(new Error('尚未設定雲端同步網址'));
    }
    return fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(payload)
    }).then(function (resp) {
      if (!resp.ok) {
        throw new Error('雲端伺服器回應錯誤（HTTP ' + resp.status + '）');
      }
      return resp.text();
    }).then(function (text) {
      var data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        throw new Error('雲端回傳格式無法解析');
      }
      if (!data || data.ok === false) {
        throw new Error((data && data.error) || '雲端操作失敗');
      }
      return data;
    });
  }

  function list(pageKey) {
    return readLocal(pageKey);
  }

  function upsert(pageKey, record) {
    var normalized = normalizeRecord(Object.assign({}, record, {
      updatedAt: new Date().toISOString()
    }));

    var current = readLocal(pageKey);
    var idx = -1;
    for (var i = 0; i < current.length; i++) {
      if (current[i].id === normalized.id) {
        idx = i;
        break;
      }
    }
    if (idx >= 0) {
      current[idx] = normalized;
    } else {
      current.unshift(normalized);
    }
    writeLocal(pageKey, current);
    notify({ type: 'change', pageKey: pageKey });

    if (!isCloudEnabled()) {
      setSyncState({
        mode: 'local',
        status: 'local',
        label: '本機儲存模式',
        error: null
      });
      return Promise.resolve({ ok: true, record: normalized, mode: 'local' });
    }

    setSyncState({ mode: 'cloud', status: 'syncing', label: '雲端同步中…', error: null });
    return postCloud({
      action: 'upsert',
      pageKey: pageKey,
      record: normalized
    }).then(function (res) {
      if (Array.isArray(res.records)) {
        writeLocal(pageKey, res.records);
      }
      setSyncState({
        mode: 'cloud',
        status: 'synced',
        label: '雲端已同步',
        lastSyncAt: new Date().toISOString(),
        error: null
      });
      notify({ type: 'change', pageKey: pageKey });
      return { ok: true, record: normalized, mode: 'cloud' };
    }).catch(function (err) {
      setSyncState({
        mode: 'cloud',
        status: 'error',
        label: '雲端同步失敗（已暫存本機）',
        error: err.message
      });
      return { ok: true, record: normalized, mode: 'local-fallback', warning: err.message };
    });
  }

  function remove(pageKey, id, password) {
    if (!verifyPassword(password)) {
      return Promise.reject(new Error('管理密碼錯誤'));
    }

    var current = readLocal(pageKey);
    var next = current.filter(function (r) { return r.id !== id; });

    if (!isCloudEnabled()) {
      writeLocal(pageKey, next);
      notify({ type: 'change', pageKey: pageKey });
      return Promise.resolve({ ok: true, mode: 'local' });
    }

    setSyncState({ mode: 'cloud', status: 'syncing', label: '雲端刪除中…', error: null });
    return postCloud({
      action: 'delete',
      pageKey: pageKey,
      id: id,
      password: String(password)
    }).then(function (res) {
      if (Array.isArray(res.records)) {
        writeLocal(pageKey, res.records);
      } else {
        writeLocal(pageKey, next);
      }
      setSyncState({
        mode: 'cloud',
        status: 'synced',
        label: '雲端已同步',
        lastSyncAt: new Date().toISOString(),
        error: null
      });
      notify({ type: 'change', pageKey: pageKey });
      return { ok: true, mode: 'cloud' };
    }).catch(function (err) {
      setSyncState({
        mode: 'cloud',
        status: 'error',
        label: '雲端同步失敗',
        error: err.message
      });
      throw err;
    });
  }

  function clearAll(pageKey, password) {
    if (!verifyPassword(password)) {
      return Promise.reject(new Error('管理密碼錯誤'));
    }

    if (!isCloudEnabled()) {
      writeLocal(pageKey, []);
      notify({ type: 'change', pageKey: pageKey });
      return Promise.resolve({ ok: true, mode: 'local' });
    }

    setSyncState({ mode: 'cloud', status: 'syncing', label: '雲端清除中…', error: null });
    return postCloud({
      action: 'clearAll',
      pageKey: pageKey,
      password: String(password)
    }).then(function () {
      writeLocal(pageKey, []);
      setSyncState({
        mode: 'cloud',
        status: 'synced',
        label: '雲端已同步',
        lastSyncAt: new Date().toISOString(),
        error: null
      });
      notify({ type: 'change', pageKey: pageKey });
      return { ok: true, mode: 'cloud' };
    }).catch(function (err) {
      setSyncState({
        mode: 'cloud',
        status: 'error',
        label: '雲端同步失敗',
        error: err.message
      });
      throw err;
    });
  }

  function syncAll() {
    if (!isCloudEnabled()) {
      setSyncState({
        mode: 'local',
        status: 'local',
        label: '本機儲存模式',
        error: null
      });
      return Promise.resolve({ ok: true, mode: 'local' });
    }

    if (syncInFlight) {
      return Promise.resolve({ ok: true, skipped: true });
    }

    syncInFlight = true;
    setSyncState({ mode: 'cloud', status: 'syncing', label: '雲端同步中…', error: null });

    return postCloud({ action: 'listAll' }).then(function (res) {
      var pagesData = res.pages || res.data || {};
      var schemas = getSchemas();
      var keys = schemas ? schemas.pageOrder : Object.keys(pagesData);
      keys.forEach(function (k) {
        if (Array.isArray(pagesData[k])) {
          writeLocal(k, pagesData[k]);
        }
      });
      setSyncState({
        mode: 'cloud',
        status: 'synced',
        label: '雲端已同步',
        lastSyncAt: new Date().toISOString(),
        error: null
      });
      notify({ type: 'syncAll' });
      return { ok: true, mode: 'cloud' };
    }).catch(function (err) {
      setSyncState({
        mode: 'cloud',
        status: 'error',
        label: '雲端連線異常（顯示本機快取）',
        error: err.message
      });
      return { ok: false, error: err.message };
    }).finally(function () {
      syncInFlight = false;
    });
  }

  function startPolling() {
    if (pollTimer || !isCloudEnabled()) return;
    var interval = Number(getConfig().pollIntervalMs) || 8000;
    if (interval < 3000) interval = 3000;
    pollTimer = global.setInterval(function () {
      if (document.visibilityState === 'hidden') return;
      syncAll();
    }, interval);
  }

  function subscribe(cb) {
    if (typeof cb !== 'function') return function () {};
    subscribers.push(cb);
    return function unsubscribe() {
      subscribers = subscribers.filter(function (fn) { return fn !== cb; });
    };
  }

  // Listen to cross-tab localStorage updates
  global.addEventListener('storage', function (e) {
    if (e && e.key && e.key.indexOf(STORAGE_PREFIX) === 0) {
      var pageKey = e.key.slice(STORAGE_PREFIX.length);
      notify({ type: 'storage', pageKey: pageKey });
    }
  });

  // Initialize sync state on load
  if (isCloudEnabled()) {
    syncState = {
      mode: 'cloud',
      status: 'syncing',
      label: '準備連線雲端…',
      lastSyncAt: null,
      error: null
    };
    startPolling();
  }

  global.ScheduleStore = {
    STORAGE_PREFIX: STORAGE_PREFIX,
    list: list,
    upsert: upsert,
    remove: remove,
    clearAll: clearAll,
    syncAll: syncAll,
    getSyncState: getSyncState,
    subscribe: subscribe,
    verifyPassword: verifyPassword,
    isCloudEnabled: isCloudEnabled
  };
})(window);
