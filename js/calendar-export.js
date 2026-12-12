/**
 * 蛻變教育集團 — 行事曆匯出與同步模組 (Google Calendar + RFC 5545 .ics)
 * 提供 window.CalendarExport
 */
(function (global) {
  'use strict';

  var DEFAULT_TIMES = {
    '上午': '09:00-12:00',
    '中午': '13:30-16:30',
    '下午': '18:30-21:00'
  };

  var DEFAULT_NOTICE = '詳細的課程異動資訊，請家長在LINE群組留言詢問或是來電查詢';
  var TIMEZONE_ID = 'Asia/Taipei';
  var DEFAULT_DURATION_MINUTES = 120;

  function pad2(num) {
    return (num < 10 ? '0' : '') + num;
  }

  function toHalfWidth(str) {
    if (!str) return '';
    return String(str)
      .replace(/[０-９]/g, function (ch) {
        return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
      })
      .replace(/：/g, ':')
      .replace(/[～〜－—–]/g, '-')
      .replace(/[至到]/g, '-')
      .trim();
  }

  function getDefaultTimeForPeriod(period) {
    if (!period) return '';
    var cfg = global.SCHEDULE_CONFIG && global.SCHEDULE_CONFIG.defaultTimes;
    if (cfg && cfg[period]) {
      return cfg[period];
    }
    return DEFAULT_TIMES[period] || '';
  }

  function parseDateParts(dateStr) {
    if (!dateStr) return null;
    var cleaned = toHalfWidth(dateStr);
    var match = cleaned.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    if (!match) {
      match = cleaned.match(/^(\d{4})(\d{2})(\d{2})$/);
    }
    if (!match) return null;

    var year = parseInt(match[1], 10);
    var month = parseInt(match[2], 10);
    var day = parseInt(match[3], 10);

    if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }

    var testDate = new Date(Date.UTC(year, month - 1, day));
    if (
      testDate.getUTCFullYear() !== year ||
      testDate.getUTCMonth() + 1 !== month ||
      testDate.getUTCDate() !== day
    ) {
      return null;
    }

    return { year: year, month: month, day: day };
  }

  function parseSingleTime(token) {
    if (!token) return null;
    var m = token.match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    var h = parseInt(m[1], 10);
    var min = parseInt(m[2], 10);
    if (h === 24 && min === 0) {
      return { hour: 24, min: 0 };
    }
    if (h < 0 || h > 23 || min < 0 || min > 59) {
      return null;
    }
    return { hour: h, min: min };
  }

  function parseTimeRange(timeStr, periodStr) {
    var raw = toHalfWidth(timeStr);
    if (!raw && periodStr) {
      raw = toHalfWidth(getDefaultTimeForPeriod(periodStr));
    }
    if (!raw) return null;

    var tokens = raw.match(/\d{1,2}:\d{2}/g);
    if (!tokens || tokens.length === 0) {
      // 嘗試解析如 "14點30分"、"9點半" 或 "9點"
      var zhMatches = raw.match(/(\d{1,2})\s*點(?:\s*(半|\d{1,2})\s*分?)?/g);
      if (zhMatches && zhMatches.length > 0) {
        tokens = zhMatches.map(function (item) {
          var parts = item.match(/(\d{1,2})\s*點(?:\s*(半|\d{1,2}))?/);
          var mins = 0;
          if (parts[2] === '半') {
            mins = 30;
          } else if (parts[2]) {
            mins = parseInt(parts[2], 10);
          }
          return parts[1] + ':' + pad2(mins);
        });
      }
    }

    if (!tokens || tokens.length === 0) return null;

    var start = parseSingleTime(tokens[0]);
    if (!start || start.hour === 24) return null;

    if (tokens.length >= 2) {
      var end = parseSingleTime(tokens[1]);
      if (end) {
        var startTotal = start.hour * 60 + start.min;
        var endTotal = end.hour * 60 + end.min;
        if (endTotal > startTotal) {
          return {
            startHour: start.hour,
            startMin: start.min,
            endHour: end.hour,
            endMin: end.min,
            durationMinutes: endTotal - startTotal
          };
        }
        // 跨午夜情境（例如 22:30-00:30）
        if (start.hour >= 18 && end.hour < 6) {
          return {
            startHour: start.hour,
            startMin: start.min,
            endHour: end.hour,
            endMin: end.min,
            durationMinutes: (24 * 60 - startTotal) + endTotal
          };
        }
      }
    }

    return {
      startHour: start.hour,
      startMin: start.min,
      durationMinutes: DEFAULT_DURATION_MINUTES
    };
  }

  function addMinutes(year, month, day, hour, min, deltaMinutes) {
    var d = new Date(Date.UTC(year, month - 1, day, hour, min + deltaMinutes, 0));
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: d.getUTCHours(),
      min: d.getUTCMinutes()
    };
  }

  function addDays(year, month, day, deltaDays) {
    var d = new Date(Date.UTC(year, month - 1, day + deltaDays));
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate()
    };
  }

  function formatDateCompact(p) {
    return String(p.year) + pad2(p.month) + pad2(p.day);
  }

  function formatDateTimeCompact(p) {
    return (
      String(p.year) +
      pad2(p.month) +
      pad2(p.day) +
      'T' +
      pad2(p.hour) +
      pad2(p.min) +
      '00'
    );
  }

  function formatUtcStamp(date) {
    var d = date || new Date();
    return (
      String(d.getUTCFullYear()) +
      pad2(d.getUTCMonth() + 1) +
      pad2(d.getUTCDate()) +
      'T' +
      pad2(d.getUTCHours()) +
      pad2(d.getUTCMinutes()) +
      pad2(d.getUTCSeconds()) +
      'Z'
    );
  }

  /**
   * 決定事件起訖時間：
   * - 停課：以原定上課日期時間建立提醒事件（若無原定日期則退回變更日期）
   * - 調課 / 補課 / 加課：優先使用變更上課日期時間，若無則退回原定日期時間
   */
  function resolveEventTiming(record) {
    if (!record) return null;
    var isCancel = record.reason === '停課';

    var primaryDate = isCancel ? record.origDate : record.newDate;
    var primaryPeriod = isCancel ? record.origPeriod : record.newPeriod;
    var primaryTime = isCancel ? record.origTime : record.newTime;

    var fallbackDate = isCancel ? record.newDate : record.origDate;
    var fallbackPeriod = isCancel ? record.newPeriod : record.origPeriod;
    var fallbackTime = isCancel ? record.newTime : record.origTime;

    var dateParts = parseDateParts(primaryDate);
    var usePeriod = primaryPeriod;
    var useTime = primaryTime;

    if (!dateParts) {
      dateParts = parseDateParts(fallbackDate);
      usePeriod = fallbackPeriod;
      useTime = fallbackTime;
    }

    if (!dateParts) {
      return null;
    }

    var timeRange = parseTimeRange(useTime, usePeriod);
    if (!timeRange) {
      var nextDay = addDays(dateParts.year, dateParts.month, dateParts.day, 1);
      return {
        isAllDay: true,
        startStr: formatDateCompact(dateParts),
        endStr: formatDateCompact(nextDay),
        dateCompact: formatDateCompact(dateParts)
      };
    }

    var startObj = {
      year: dateParts.year,
      month: dateParts.month,
      day: dateParts.day,
      hour: timeRange.startHour,
      min: timeRange.startMin
    };
    var endObj = addMinutes(
      startObj.year,
      startObj.month,
      startObj.day,
      startObj.hour,
      startObj.min,
      timeRange.durationMinutes
    );

    return {
      isAllDay: false,
      startStr: formatDateTimeCompact(startObj),
      endStr: formatDateTimeCompact(endObj),
      dateCompact: formatDateCompact(dateParts)
    };
  }

  function formatScheduleLine(date, period, time) {
    var parts = [];
    if (date) parts.push(date);
    if (period) parts.push(period);
    if (time) parts.push(time);
    return parts.join(' ');
  }

  function buildEventData(record, pageMeta) {
    var timing = resolveEventTiming(record);
    if (!timing) return null;

    var meta = pageMeta || {};
    var deptLabel = meta.fullName || ((meta.campusName || '') + (meta.deptName || '')) || '蛻變教育集團';
    var reason = record.reason || '課程異動';
    var className = record.className || '未指定班級';
    var teacher = record.teacher || '未指定教師';

    var summary = '[' + reason + '] ' + className + '（' + deptLabel + '）';
    var location = '';
    if (record.reason === '停課') {
      location = record.newLocation || '';
    } else {
      location = record.newLocation || deptLabel;
    }

    var noticeText =
      (global.SCHEDULE_SCHEMAS && global.SCHEDULE_SCHEMAS.noticeText) || DEFAULT_NOTICE;

    var origLine = formatScheduleLine(record.origDate, record.origPeriod, record.origTime);
    var newLine = formatScheduleLine(record.newDate, record.newPeriod, record.newTime);

    var descLines = [
      '蛻變教育集團 課程異動通知',
      '分校部門：' + deptLabel,
      '異動事由：' + reason,
      '異動班級：' + className,
      '授課教師：' + teacher
    ];
    if (origLine) descLines.push('原定上課：' + origLine);
    if (newLine) descLines.push('變更上課：' + newLine);
    if (record.newLocation) descLines.push('變更後地點：' + record.newLocation);
    if (meta.phone) descLines.push('部門聯絡電話：' + meta.phone);
    descLines.push('');
    descLines.push(noticeText);

    return {
      timing: timing,
      summary: summary,
      location: location,
      description: descLines.join('\n')
    };
  }

  /**
   * 產生 Google 日曆新增事件連結（Asia/Taipei 本地時間）
   */
  function buildGoogleCalendarUrl(record, pageMeta) {
    var data = buildEventData(record, pageMeta);
    if (!data) return '';

    var params = new URLSearchParams();
    params.set('action', 'TEMPLATE');
    params.set('text', data.summary);
    params.set('dates', data.timing.startStr + '/' + data.timing.endStr);
    params.set('ctz', TIMEZONE_ID);
    if (data.location) {
      params.set('location', data.location);
    }
    params.set('details', data.description);

    return 'https://calendar.google.com/calendar/render?' + params.toString();
  }

  /**
   * RFC 5545 文字跳脫
   */
  function escapeIcsText(text) {
    if (text === null || text === undefined) return '';
    return String(text)
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r\n|\r|\n/g, '\\n');
  }

  /**
   * 計算單一字元的 UTF-8 位元組長度
   */
  function utf8CharBytes(ch) {
    var code = ch.codePointAt(0);
    if (code <= 0x7F) return 1;
    if (code <= 0x7FF) return 2;
    if (code <= 0xFFFF) return 3;
    return 4;
  }

  /**
   * RFC 5545 行折疊（每行不超過 75 octets，以 CRLF + 空白接續，不截斷多字節字元）
   */
  function foldIcsLine(line) {
    var maxBytes = 75;
    var result = [];
    var current = '';
    var currentBytes = 0;

    var chars = Array.from(line);
    for (var i = 0; i < chars.length; i++) {
      var ch = chars[i];
      var bytes = utf8CharBytes(ch);
      if (currentBytes + bytes > maxBytes && current.length > 0) {
        result.push(current);
        current = ' ' + ch;
        currentBytes = 1 + bytes;
      } else {
        current += ch;
        currentBytes += bytes;
      }
    }
    if (current.length > 0) {
      result.push(current);
    }
    return result.join('\r\n');
  }

  function sanitizeUid(raw) {
    return String(raw || '')
      .replace(/[^A-Za-z0-9._-]/g, '-')
      .slice(0, 64);
  }

  function sanitizeFilename(name) {
    return String(name || 'schedule')
      .replace(/[\\/:*?"<>|\r\n]+/g, '_')
      .replace(/\s+/g, '_')
      .slice(0, 80);
  }

  function buildVEventLines(record, pageMeta, stamp, index) {
    var data = buildEventData(record, pageMeta);
    if (!data) return null;

    var pageKey = (pageMeta && pageMeta.pageKey) || 'tuibian';
    var sanitizedId = record.id ? sanitizeUid(record.id) : '';
    var uidSeed = (sanitizedId && sanitizedId.replace(/-/g, '')) ? sanitizedId : (data.timing.startStr + '-' + index);
    var uid = sanitizeUid(pageKey) + '-' + uidSeed + '@tuibian-schedule.local';

    var lines = [
      'BEGIN:VEVENT',
      'UID:' + uid,
      'DTSTAMP:' + stamp
    ];

    if (data.timing.isAllDay) {
      lines.push('DTSTART;VALUE=DATE:' + data.timing.startStr);
      lines.push('DTEND;VALUE=DATE:' + data.timing.endStr);
    } else {
      lines.push('DTSTART;TZID=' + TIMEZONE_ID + ':' + data.timing.startStr);
      lines.push('DTEND;TZID=' + TIMEZONE_ID + ':' + data.timing.endStr);
    }

    lines.push('SUMMARY:' + escapeIcsText(data.summary));
    if (data.location) {
      lines.push('LOCATION:' + escapeIcsText(data.location));
    }
    lines.push('DESCRIPTION:' + escapeIcsText(data.description));
    lines.push('STATUS:CONFIRMED');
    lines.push('END:VEVENT');

    return lines;
  }

  function buildIcsContent(records, pageMeta) {
    var list = Array.isArray(records) ? records : [];
    var stamp = formatUtcStamp(new Date());
    var calName =
      '蛻變教育集團 課程異動' +
      (pageMeta && pageMeta.fullName ? ' - ' + pageMeta.fullName : '');

    var headerLines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Tuibian Education Group//Schedule Change Calendar//ZH-HANT',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:' + escapeIcsText(calName),
      'X-WR-TIMEZONE:' + TIMEZONE_ID,
      'BEGIN:VTIMEZONE',
      'TZID:' + TIMEZONE_ID,
      'X-LIC-LOCATION:' + TIMEZONE_ID,
      'BEGIN:STANDARD',
      'TZOFFSETFROM:+0800',
      'TZOFFSETTO:+0800',
      'TZNAME:CST',
      'DTSTART:19700101T000000',
      'END:STANDARD',
      'END:VTIMEZONE'
    ];

    var allLines = headerLines.slice();
    var validCount = 0;

    for (var i = 0; i < list.length; i++) {
      var eventLines = buildVEventLines(list[i], pageMeta, stamp, i);
      if (eventLines) {
        for (var j = 0; j < eventLines.length; j++) {
          allLines.push(eventLines[j]);
        }
        validCount++;
      }
    }

    allLines.push('END:VCALENDAR');

    var folded = allLines.map(foldIcsLine).join('\r\n') + '\r\n';
    return { content: folded, count: validCount };
  }

  function triggerIcsDownload(icsContent, filename) {
    var blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function downloadSingle(record, pageMeta) {
    if (!record) return false;
    var built = buildIcsContent([record], pageMeta);
    if (built.count === 0) return false;

    var timing = resolveEventTiming(record);
    var deptPart = (pageMeta && pageMeta.fullName) || '課程異動';
    var classPart = record.className || '班級';
    var datePart = timing ? timing.dateCompact : '';
    var filename =
      sanitizeFilename(deptPart + '_' + (record.reason || '異動') + '_' + classPart + (datePart ? '_' + datePart : '')) +
      '.ics';

    triggerIcsDownload(built.content, filename);
    return true;
  }

  function downloadBatch(records, pageMeta) {
    var built = buildIcsContent(records, pageMeta);
    if (built.count === 0) {
      return { downloaded: false, count: 0 };
    }

    var now = new Date();
    var todayStr =
      String(now.getFullYear()) +
      pad2(now.getMonth() + 1) +
      pad2(now.getDate());
    var deptPart = (pageMeta && pageMeta.fullName) || '全體部門';
    var filename = sanitizeFilename('蛻變教育集團_' + deptPart + '_課程異動_' + todayStr) + '.ics';

    triggerIcsDownload(built.content, filename);
    return { downloaded: true, count: built.count };
  }

  global.CalendarExport = {
    resolveEventTiming: resolveEventTiming,
    buildGoogleCalendarUrl: buildGoogleCalendarUrl,
    buildIcsContent: buildIcsContent,
    downloadSingle: downloadSingle,
    downloadBatch: downloadBatch
  };
})(window);
