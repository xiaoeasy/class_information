(function (global) {
  'use strict';

  var REASON_CLASS_MAP = {
    '調課': 'badge-reason-tiaoke',
    '補課': 'badge-reason-buke',
    '加課': 'badge-reason-jiake',
    '停課': 'badge-reason-tingke'
  };

  function $(id) {
    return document.getElementById(id);
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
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

  function formatScheduleSlot(dateStr, periodStr, timeStr) {
    var parts = [];
    if (dateStr) parts.push(dateStr);
    if (periodStr) parts.push(periodStr);
    if (timeStr) parts.push(timeStr);
    return parts.length ? parts.join(' ') : '—';
  }

  function updateSyncBadge(el, state) {
    if (!el || !state) return;
    el.textContent = state.label || '本機儲存模式';
    el.classList.remove('sync-local', 'sync-syncing', 'sync-synced', 'sync-error');
    var cls = 'sync-' + (state.status || 'local');
    el.classList.add(cls);
    if (state.lastSyncAt) {
      el.title = '最後同步：' + formatDateTime(state.lastSyncAt);
    } else if (state.error) {
      el.title = state.error;
    } else {
      el.title = state.label || '';
    }
  }

  function init(pageKey) {
    var schemas = global.SCHEDULE_SCHEMAS;
    var store = global.ScheduleStore;
    var config = global.SCHEDULE_CONFIG || {};
    var pageMeta = schemas ? schemas.getPage(pageKey) : null;

    if (!store || !pageMeta) {
      return;
    }

    var form = $('scheduleForm');
    var editingIdEl = $('editingId');
    var teacherEl = $('field_teacher');
    var reasonEl = $('field_reason');
    var classNameEl = $('field_className');

    var origGroupEl = $('origScheduleGroup');
    var origDateEl = $('field_origDate');
    var origPeriodEl = $('field_origPeriod');
    var origTimeEl = $('field_origTime');
    var origBadgeEl = $('origRequiredBadge');

    var newGroupEl = $('newScheduleGroup');
    var newDateEl = $('field_newDate');
    var newPeriodEl = $('field_newPeriod');
    var newTimeEl = $('field_newTime');
    var newBadgeEl = $('newRequiredBadge');

    var locGroupEl = $('newLocationGroup');
    var locEl = $('field_newLocation');
    var locBadgeEl = $('locRequiredBadge');

    var btnSubmit = $('btnSubmit');
    var btnCancelEdit = $('btnCancelEdit');
    var btnResetForm = $('btnResetForm');
    var formMessageEl = $('formMessage');
    var syncStatusEl = $('syncStatus');

    var filterReasonEl = $('filterReason');
    var searchInputEl = $('searchInput');
    var recordCountEl = $('recordCount');
    var btnExportXlsx = $('btnExportXlsx');
    var btnClearAll = $('btnClearAll');
    var recordsBodyEl = $('recordsBody');

    var modalEl = $('passwordModal');
    var modalTitleEl = $('passwordModalTitle');
    var modalDescEl = $('passwordModalDesc');
    var passwordInputEl = $('passwordInput');
    var passwordErrorEl = $('passwordError');
    var btnPasswordCancel = $('btnPasswordCancel');
    var btnPasswordConfirm = $('btnPasswordConfirm');

    var isComposing = false;
    var pendingAction = null;
    var messageTimer = null;

    if (form) {
      form.noValidate = true;
    }

    function showMessage(text, type) {
      if (!formMessageEl) return;
      if (messageTimer) {
        clearTimeout(messageTimer);
        messageTimer = null;
      }
      formMessageEl.textContent = text || '';
      formMessageEl.className = 'form-message';
      if (text) {
        formMessageEl.classList.add('is-visible', type === 'error' ? 'is-error' : 'is-success');
        if (type !== 'error') {
          messageTimer = setTimeout(function () {
            formMessageEl.textContent = '';
            formMessageEl.className = 'form-message';
          }, 4000);
        }
      }
    }

    function applyReasonRules() {
      var reason = reasonEl ? reasonEl.value : '';
      var isCancel = reason === '停課';
      var isAdd = reason === '加課';

      // Original schedule group
      if (origGroupEl) {
        origGroupEl.classList.toggle('is-optional', isAdd);
      }
      if (origBadgeEl) {
        origBadgeEl.textContent = isAdd ? '選填（加課可略）' : '必填';
        origBadgeEl.classList.toggle('badge-optional', isAdd);
      }
      if (origDateEl) origDateEl.required = !isAdd;

      // New schedule group
      if (newGroupEl) {
        newGroupEl.classList.toggle('is-optional', isCancel);
      }
      if (newBadgeEl) {
        newBadgeEl.textContent = isCancel ? '選填（停課可略）' : '必填';
        newBadgeEl.classList.toggle('badge-optional', isCancel);
      }
      if (newDateEl) newDateEl.required = !isCancel;

      // New location group
      if (locGroupEl) {
        locGroupEl.classList.toggle('is-optional', isCancel);
      }
      if (locBadgeEl) {
        locBadgeEl.textContent = isCancel ? '選填（停課可略）' : '必填';
        locBadgeEl.classList.toggle('badge-optional', isCancel);
      }
      if (locEl) locEl.required = !isCancel;
    }

    function handlePeriodChange(periodSelect, timeInput) {
      if (!periodSelect || !timeInput) return;
      var period = periodSelect.value;
      var defaults = config.defaultTimes || {
        '上午': '09:00-12:00',
        '中午': '13:30-16:30',
        '下午': '18:30-21:00'
      };
      if (period && defaults[period]) {
        timeInput.value = defaults[period];
      }
    }

    function resetFormState(keepFocus) {
      if (form) form.reset();
      if (editingIdEl) editingIdEl.value = '';
      if (btnSubmit) btnSubmit.textContent = '新增登記';
      if (btnCancelEdit) {
        btnCancelEdit.hidden = true;
        btnCancelEdit.classList.add('hidden');
      }
      applyReasonRules();
      if (keepFocus && teacherEl) {
        teacherEl.focus();
      }
    }

    function enterEditMode(record) {
      if (!record) return;
      if (editingIdEl) editingIdEl.value = record.id || '';
      if (teacherEl) teacherEl.value = record.teacher || '';
      if (reasonEl) reasonEl.value = record.reason || '';
      if (classNameEl) classNameEl.value = record.className || '';
      if (origDateEl) origDateEl.value = record.origDate || '';
      if (origPeriodEl) origPeriodEl.value = record.origPeriod || '';
      if (origTimeEl) origTimeEl.value = record.origTime || '';
      if (newDateEl) newDateEl.value = record.newDate || '';
      if (newPeriodEl) newPeriodEl.value = record.newPeriod || '';
      if (newTimeEl) newTimeEl.value = record.newTime || '';
      if (locEl) locEl.value = record.newLocation || '';

      applyReasonRules();

      if (btnSubmit) btnSubmit.textContent = '儲存修改';
      if (btnCancelEdit) {
        btnCancelEdit.hidden = false;
        btnCancelEdit.classList.remove('hidden');
      }
      showMessage('目前正在修改紀錄，完成後請點擊「儲存修改」。', 'success');

      if (form && typeof form.scrollIntoView === 'function') {
        form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      if (teacherEl) teacherEl.focus();
    }

    function validateAndCollect() {
      var teacher = teacherEl ? teacherEl.value.trim() : '';
      var reason = reasonEl ? reasonEl.value.trim() : '';
      var className = classNameEl ? classNameEl.value.trim() : '';
      var origDate = origDateEl ? origDateEl.value.trim() : '';
      var origPeriod = origPeriodEl ? origPeriodEl.value.trim() : '';
      var origTime = origTimeEl ? origTimeEl.value.trim() : '';
      var newDate = newDateEl ? newDateEl.value.trim() : '';
      var newPeriod = newPeriodEl ? newPeriodEl.value.trim() : '';
      var newTime = newTimeEl ? newTimeEl.value.trim() : '';
      var newLocation = locEl ? locEl.value.trim() : '';

      if (!teacher) {
        showMessage('請填寫「授課教師」。', 'error');
        if (teacherEl) teacherEl.focus();
        return null;
      }
      if (!reason) {
        showMessage('請選擇「異動事由」。', 'error');
        if (reasonEl) reasonEl.focus();
        return null;
      }
      if (!className) {
        showMessage('請填寫「異動班級」。', 'error');
        if (classNameEl) classNameEl.focus();
        return null;
      }

      var isCancel = reason === '停課';
      var isAdd = reason === '加課';

      if (!isAdd) {
        if (!origDate) {
          showMessage('請填寫「原定上課日期」。', 'error');
          if (origDateEl) origDateEl.focus();
          return null;
        }
        if (!origPeriod && !origTime) {
          showMessage('請選擇「原定上課時段」或填寫「原定時間」。', 'error');
          if (origPeriodEl) origPeriodEl.focus();
          return null;
        }
      }

      if (!isCancel) {
        if (!newDate) {
          showMessage('請填寫「變更上課日期」。', 'error');
          if (newDateEl) newDateEl.focus();
          return null;
        }
        if (!newPeriod && !newTime) {
          showMessage('請選擇「變更上課時段」或填寫「變更時間」。', 'error');
          if (newPeriodEl) newPeriodEl.focus();
          return null;
        }
        if (!newLocation) {
          showMessage('請填寫「變更後上課地點」。', 'error');
          if (locEl) locEl.focus();
          return null;
        }
      }

      return {
        id: editingIdEl && editingIdEl.value ? editingIdEl.value.trim() : undefined,
        teacher: teacher,
        reason: reason,
        className: className,
        origDate: origDate,
        origPeriod: origPeriod,
        origTime: origTime,
        newDate: newDate,
        newPeriod: newPeriod,
        newTime: newTime,
        newLocation: newLocation
      };
    }

    function handleSubmit(e) {
      if (e) e.preventDefault();
      var payload = validateAndCollect();
      if (!payload) return;

      var isEditing = Boolean(payload.id);
      if (btnSubmit) btnSubmit.disabled = true;

      store.upsert(pageKey, payload).then(function (res) {
        resetFormState(true);
        if (res && res.warning) {
          showMessage((isEditing ? '已修改' : '已新增') + '（已儲存至本機，但雲端同步異常：' + res.warning + '）', 'error');
        } else {
          showMessage(isEditing ? '異動紀錄已更新！' : '異動紀錄已新增！', 'success');
        }
        renderTable();
      }).catch(function (err) {
        showMessage('儲存失敗：' + (err && err.message ? err.message : '未知錯誤'), 'error');
      }).finally(function () {
        if (btnSubmit) btnSubmit.disabled = false;
      });
    }

    // Password Modal management
    function openPasswordModal(title, desc, onConfirm) {
      if (!modalEl) return;
      pendingAction = onConfirm;
      if (modalTitleEl) modalTitleEl.textContent = title || '請輸入管理密碼';
      if (modalDescEl) modalDescEl.textContent = desc || '此操作需要驗證管理密碼。';
      if (passwordInputEl) passwordInputEl.value = '';
      if (passwordErrorEl) {
        passwordErrorEl.textContent = '';
        passwordErrorEl.hidden = true;
      }
      modalEl.hidden = false;
      modalEl.classList.remove('hidden');
      modalEl.classList.add('is-open');
      setTimeout(function () {
        if (passwordInputEl) passwordInputEl.focus();
      }, 30);
    }

    function closePasswordModal() {
      if (!modalEl) return;
      pendingAction = null;
      modalEl.hidden = true;
      modalEl.classList.add('hidden');
      modalEl.classList.remove('is-open');
      if (passwordInputEl) passwordInputEl.value = '';
      if (passwordErrorEl) {
        passwordErrorEl.textContent = '';
        passwordErrorEl.hidden = true;
      }
    }

    function confirmPasswordModal() {
      if (!pendingAction) return;
      var pwd = passwordInputEl ? passwordInputEl.value : '';
      if (!pwd) {
        if (passwordErrorEl) {
          passwordErrorEl.textContent = '請輸入管理密碼。';
          passwordErrorEl.hidden = false;
        }
        if (passwordInputEl) passwordInputEl.focus();
        return;
      }
      if (!store.verifyPassword(pwd)) {
        if (passwordErrorEl) {
          passwordErrorEl.textContent = '密碼錯誤，請重新輸入。';
          passwordErrorEl.hidden = false;
        }
        if (passwordInputEl) {
          passwordInputEl.select();
          passwordInputEl.focus();
        }
        return;
      }

      if (btnPasswordConfirm) btnPasswordConfirm.disabled = true;
      var actionFn = pendingAction;
      Promise.resolve(actionFn(pwd)).then(function () {
        closePasswordModal();
        renderTable();
      }).catch(function (err) {
        if (passwordErrorEl) {
          passwordErrorEl.textContent = (err && err.message) || '操作失敗，請稍後再試。';
          passwordErrorEl.hidden = false;
        }
      }).finally(function () {
        if (btnPasswordConfirm) btnPasswordConfirm.disabled = false;
      });
    }

    function renderTable() {
      if (!recordsBodyEl) return;
      var allRecords = store.list(pageKey);
      var reasonFilter = filterReasonEl ? filterReasonEl.value : '';
      var keyword = searchInputEl ? searchInputEl.value.trim().toLowerCase() : '';

      var filtered = allRecords.filter(function (rec) {
        if (reasonFilter && rec.reason !== reasonFilter) {
          return false;
        }
        if (keyword) {
          var haystack = [
            rec.teacher,
            rec.reason,
            rec.className,
            rec.origDate,
            rec.origPeriod,
            rec.origTime,
            rec.newDate,
            rec.newPeriod,
            rec.newTime,
            rec.newLocation
          ].join(' ').toLowerCase();
          if (haystack.indexOf(keyword) === -1) {
            return false;
          }
        }
        return true;
      });

      if (recordCountEl) {
        if (filtered.length === allRecords.length) {
          recordCountEl.textContent = '共 ' + allRecords.length + ' 筆';
        } else {
          recordCountEl.textContent = '顯示 ' + filtered.length + ' / 共 ' + allRecords.length + ' 筆';
        }
      }

      while (recordsBodyEl.firstChild) {
        recordsBodyEl.removeChild(recordsBodyEl.firstChild);
      }

      if (filtered.length === 0) {
        var emptyTr = document.createElement('tr');
        emptyTr.className = 'empty-row';
        var emptyTd = document.createElement('td');
        emptyTd.colSpan = 9;
        emptyTd.textContent = allRecords.length === 0
          ? '目前尚無調補課異動紀錄，請由上方表單新增。'
          : '查無符合篩選條件的紀錄。';
        emptyTr.appendChild(emptyTd);
        recordsBodyEl.appendChild(emptyTr);
        return;
      }

      var frag = document.createDocumentFragment();
      filtered.forEach(function (rec, idx) {
        var tr = document.createElement('tr');

        // 1. 序號
        var tdIdx = document.createElement('td');
        tdIdx.className = 'col-index';
        tdIdx.textContent = String(idx + 1);
        tr.appendChild(tdIdx);

        // 2. 異動事由
        var tdReason = document.createElement('td');
        var badge = document.createElement('span');
        badge.className = 'badge ' + (REASON_CLASS_MAP[rec.reason] || 'badge-reason-default');
        badge.setAttribute('data-reason', rec.reason || '');
        badge.textContent = rec.reason || '—';
        tdReason.appendChild(badge);
        tr.appendChild(tdReason);

        // 3. 授課教師
        var tdTeacher = document.createElement('td');
        tdTeacher.textContent = rec.teacher || '—';
        tr.appendChild(tdTeacher);

        // 4. 異動班級
        var tdClass = document.createElement('td');
        tdClass.className = 'col-class';
        tdClass.textContent = rec.className || '—';
        tr.appendChild(tdClass);

        // 5. 原定上課時段
        var tdOrig = document.createElement('td');
        tdOrig.textContent = formatScheduleSlot(rec.origDate, rec.origPeriod, rec.origTime);
        tr.appendChild(tdOrig);

        // 6. 變更上課時段
        var tdNew = document.createElement('td');
        tdNew.textContent = formatScheduleSlot(rec.newDate, rec.newPeriod, rec.newTime);
        tr.appendChild(tdNew);

        // 7. 變更後上課地點
        var tdLoc = document.createElement('td');
        tdLoc.textContent = rec.newLocation || '—';
        tr.appendChild(tdLoc);

        // 8. 登記時間
        var tdTime = document.createElement('td');
        tdTime.className = 'col-time';
        tdTime.textContent = formatDateTime(rec.updatedAt);
        tr.appendChild(tdTime);

        // 9. 操作
        var tdActions = document.createElement('td');
        tdActions.className = 'col-actions';

        var editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-sm btn-outline';
        editBtn.textContent = '修改';
        editBtn.addEventListener('click', function () {
          enterEditMode(rec);
        });

        var delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-sm btn-danger-outline';
        delBtn.textContent = '刪除';
        delBtn.addEventListener('click', function () {
          openPasswordModal(
            '刪除異動紀錄',
            '確定要刪除「' + (rec.className || '此班級') + '（' + (rec.teacher || '') + '）」的異動紀錄嗎？請輸入管理密碼以確認。',
            function (pwd) {
              return store.remove(pageKey, rec.id, pwd).then(function () {
                if (editingIdEl && editingIdEl.value === rec.id) {
                  resetFormState(false);
                }
                showMessage('已刪除該筆異動紀錄。', 'success');
              });
            }
          );
        });

        tdActions.appendChild(editBtn);
        tdActions.appendChild(delBtn);
        tr.appendChild(tdActions);

        frag.appendChild(tr);
      });

      recordsBodyEl.appendChild(frag);
    }

    // Bind form & field events
    if (form) {
      form.addEventListener('submit', handleSubmit);

      form.addEventListener('compositionstart', function () {
        isComposing = true;
      });
      form.addEventListener('compositionend', function () {
        isComposing = false;
      });

      // Keyboard efficiency: Enter to next field, Ctrl+Enter to submit
      var fieldOrder = [
        teacherEl,
        reasonEl,
        classNameEl,
        origDateEl,
        origPeriodEl,
        origTimeEl,
        newDateEl,
        newPeriodEl,
        newTimeEl,
        locEl
      ].filter(Boolean);

      form.addEventListener('keydown', function (e) {
        if (isComposing || e.isComposing || e.keyCode === 229) return;

        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          handleSubmit();
          return;
        }

        if (e.key === 'Enter' && e.target && e.target.tagName !== 'BUTTON') {
          var idx = fieldOrder.indexOf(e.target);
          if (idx !== -1) {
            e.preventDefault();
            if (idx < fieldOrder.length - 1) {
              fieldOrder[idx + 1].focus();
            } else {
              handleSubmit();
            }
          }
        }
      });
    }

    if (reasonEl) {
      reasonEl.addEventListener('change', applyReasonRules);
    }
    if (origPeriodEl && origTimeEl) {
      origPeriodEl.addEventListener('change', function () {
        handlePeriodChange(origPeriodEl, origTimeEl);
      });
    }
    if (newPeriodEl && newTimeEl) {
      newPeriodEl.addEventListener('change', function () {
        handlePeriodChange(newPeriodEl, newTimeEl);
      });
    }

    if (btnCancelEdit) {
      btnCancelEdit.addEventListener('click', function () {
        resetFormState(true);
        showMessage('已取消修改。', 'success');
      });
    }

    if (btnResetForm) {
      btnResetForm.addEventListener('click', function () {
        resetFormState(true);
        showMessage('', '');
      });
    }

    if (filterReasonEl) {
      filterReasonEl.addEventListener('change', renderTable);
    }
    if (searchInputEl) {
      searchInputEl.addEventListener('input', renderTable);
    }

    if (btnExportXlsx) {
      btnExportXlsx.addEventListener('click', function () {
        if (global.ScheduleXlsx) {
          global.ScheduleXlsx.downloadPage(pageKey);
        }
      });
    }

    if (btnClearAll) {
      btnClearAll.addEventListener('click', function () {
        var count = store.list(pageKey).length;
        if (count === 0) {
          showMessage('目前沒有可清除的紀錄。', 'error');
          return;
        }
        openPasswordModal(
          '清除本頁全部紀錄',
          '此操作將永久刪除「' + pageMeta.fullName + '」全部 ' + count + ' 筆異動紀錄，請輸入管理密碼以確認。',
          function (pwd) {
            return store.clearAll(pageKey, pwd).then(function () {
              resetFormState(false);
              showMessage('已清除本頁全部異動紀錄。', 'success');
            });
          }
        );
      });
    }

    if (btnPasswordCancel) {
      btnPasswordCancel.addEventListener('click', closePasswordModal);
    }
    if (btnPasswordConfirm) {
      btnPasswordConfirm.addEventListener('click', confirmPasswordModal);
    }
    if (passwordInputEl) {
      passwordInputEl.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          confirmPasswordModal();
        }
      });
    }
    if (modalEl) {
      modalEl.addEventListener('click', function (e) {
        if (e.target === modalEl) {
          closePasswordModal();
        }
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (modalEl && !modalEl.hidden) {
          closePasswordModal();
        } else if (editingIdEl && editingIdEl.value) {
          resetFormState(true);
          showMessage('已取消修改。', 'success');
        }
      }
    });

    // Subscribe to store updates
    store.subscribe(function () {
      updateSyncBadge(syncStatusEl, store.getSyncState());
      renderTable();
    });

    // Initial render
    applyReasonRules();
    updateSyncBadge(syncStatusEl, store.getSyncState());
    renderTable();
    store.syncAll();
  }

  global.SchedulePage = {
    init: init
  };
})(window);
