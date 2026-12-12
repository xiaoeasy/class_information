/**
 * 蛻變教育集團 — 家長與學生課程異動查詢入口控制器
 * 負責分校別與部門別下拉式選單連動、表單驗證及導向 query-result.html
 */
(function () {
  'use strict';

  /**
   * 當 window.SCHEDULE_SCHEMAS 尚未載入時的安全預設對照表
   */
  var FALLBACK_CAMPUS_DEPTS = {
    huiwen: [
      { pageKey: 'huiwen-elementary', label: '惠文校國小部' },
      { pageKey: 'huiwen-junior', label: '惠文校國中部' },
      { pageKey: 'huiwen-senior', label: '惠文校高中部' }
    ],
    xitun: [
      { pageKey: 'xitun-elementary', label: '西屯校國小部' },
      { pageKey: 'xitun-junior', label: '西屯校國中部' }
    ]
  };

  /**
   * 依據分校代碼取得部門選項清單（優先讀取 window.SCHEDULE_SCHEMAS，否則退回安全預設表）
   * @param {string} campusKey
   * @returns {Array<{ pageKey: string, label: string }>}
   */
  function getDepartmentsByCampus(campusKey) {
    if (!campusKey) {
      return [];
    }

    var schemas = window.SCHEDULE_SCHEMAS;
    if (schemas && schemas.campuses && schemas.pages) {
      var campusInfo = schemas.campuses[campusKey];
      var pageKeys = null;

      if (Array.isArray(campusInfo)) {
        pageKeys = campusInfo;
      } else if (campusInfo && Array.isArray(campusInfo.pages)) {
        pageKeys = campusInfo.pages;
      } else if (campusInfo && Array.isArray(campusInfo.pageKeys)) {
        pageKeys = campusInfo.pageKeys;
      }

      if (pageKeys && pageKeys.length > 0) {
        var resolved = [];
        for (var i = 0; i < pageKeys.length; i++) {
          var key = pageKeys[i];
          var pageMeta = schemas.pages[key];
          if (pageMeta) {
            resolved.push({
              pageKey: pageMeta.pageKey || key,
              label: pageMeta.fullName || ((pageMeta.campusName || '') + (pageMeta.deptName || '')) || key
            });
          }
        }
        if (resolved.length > 0) {
          return resolved;
        }
      }
    }

    return FALLBACK_CAMPUS_DEPTS[campusKey] ? FALLBACK_CAMPUS_DEPTS[campusKey].slice() : [];
  }

  /**
   * 檢查 pageKey 是否為合法的部門代碼
   * @param {string} campusKey
   * @param {string} pageKey
   * @returns {boolean}
   */
  function isValidDepartment(campusKey, pageKey) {
    if (!campusKey || !pageKey) {
      return false;
    }
    var depts = getDepartmentsByCampus(campusKey);
    for (var i = 0; i < depts.length; i++) {
      if (depts[i].pageKey === pageKey) {
        return true;
      }
    }
    return false;
  }

  /**
   * 清空 <select> 子節點並安全建立選項（全程使用 DOM API / textContent 防止 XSS）
   * @param {HTMLSelectElement} selectEl
   * @param {string} placeholderText
   * @param {Array<{ pageKey: string, label: string }>} options
   */
  function renderDepartmentOptions(selectEl, placeholderText, options) {
    while (selectEl.firstChild) {
      selectEl.removeChild(selectEl.firstChild);
    }

    var placeholderOpt = document.createElement('option');
    placeholderOpt.value = '';
    placeholderOpt.textContent = placeholderText;
    selectEl.appendChild(placeholderOpt);

    for (var i = 0; i < options.length; i++) {
      var opt = document.createElement('option');
      opt.value = options[i].pageKey;
      opt.textContent = options[i].label;
      selectEl.appendChild(opt);
    }
  }

  function initQueryEntry() {
    var formEl = document.getElementById('queryEntryForm');
    var campusSelect = document.getElementById('queryCampus');
    var deptSelect = document.getElementById('queryDept');
    var enterBtn = document.getElementById('btnEnterQuery');
    var errorEl = document.getElementById('queryEntryError');

    if (!formEl || !campusSelect || !deptSelect || !enterBtn) {
      return;
    }

    function clearError() {
      if (!errorEl) return;
      errorEl.textContent = '';
      errorEl.classList.remove('is-visible');
    }

    function showError(message) {
      if (!errorEl) return;
      errorEl.textContent = message;
      errorEl.classList.add('is-visible');
    }

    function syncDepartmentSelect(preserveSelection) {
      var campusKey = campusSelect.value;
      var previousDept = preserveSelection ? deptSelect.value : '';

      clearError();

      if (!campusKey) {
        renderDepartmentOptions(deptSelect, '請先選擇分校', []);
        deptSelect.disabled = true;
        deptSelect.value = '';
        return;
      }

      var depts = getDepartmentsByCampus(campusKey);
      if (depts.length === 0) {
        renderDepartmentOptions(deptSelect, '查無此分校部門資料', []);
        deptSelect.disabled = true;
        deptSelect.value = '';
        return;
      }

      renderDepartmentOptions(deptSelect, '請選擇部門', depts);
      deptSelect.disabled = false;

      if (previousDept && isValidDepartment(campusKey, previousDept)) {
        deptSelect.value = previousDept;
      } else {
        deptSelect.value = '';
      }
    }

    function handleNavigate() {
      var campusKey = campusSelect.value;
      var pageKey = deptSelect.value;

      if (!campusKey) {
        showError('請先選擇分校別。');
        campusSelect.focus();
        return;
      }

      if (!pageKey || !isValidDepartment(campusKey, pageKey)) {
        showError('請選擇要查詢的部門別。');
        deptSelect.focus();
        return;
      }

      clearError();
      window.location.href = 'query-result.html?page=' + encodeURIComponent(pageKey);
    }

    campusSelect.addEventListener('change', function () {
      syncDepartmentSelect(false);
    });

    deptSelect.addEventListener('change', function () {
      clearError();
    });

    formEl.addEventListener('submit', function (event) {
      event.preventDefault();
      handleNavigate();
    });

    // 若使用者從查詢結果頁按瀏覽器返回鍵，依目前分校值自動同步部門清單
    window.addEventListener('pageshow', function () {
      syncDepartmentSelect(true);
    });

    // 初始同步
    syncDepartmentSelect(true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initQueryEntry);
  } else {
    initQueryEntry();
  }
})();
