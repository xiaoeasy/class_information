(function (global) {
  'use strict';

  // Build CRC32 lookup table
  var crcTable = (function () {
    var table = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) {
      c = crcTable[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    }
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function strToUtf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    var utf8 = unescape(encodeURIComponent(str));
    var arr = new Uint8Array(utf8.length);
    for (var i = 0; i < utf8.length; i++) {
      arr[i] = utf8.charCodeAt(i);
    }
    return arr;
  }

  function escapeXml(value) {
    var s = value == null ? '' : String(value);
    // Strip invalid XML 1.0 control characters
    s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
    return s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function sanitizeSheetName(name) {
    var cleaned = String(name || 'Sheet').replace(/[\\\/\?\*\[\]:]/g, '_').trim();
    if (!cleaned) cleaned = 'Sheet';
    return cleaned.slice(0, 31);
  }

  function colIndexToLetter(idx) {
    var letter = '';
    var n = idx + 1;
    while (n > 0) {
      var rem = (n - 1) % 26;
      letter = String.fromCharCode(65 + rem) + letter;
      n = Math.floor((n - 1) / 26);
    }
    return letter;
  }

  function formatTimestamp(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    var pad = function (n) { return n < 10 ? '0' + n : String(n); };
    return (
      d.getFullYear() + '-' +
      pad(d.getMonth() + 1) + '-' +
      pad(d.getDate()) + ' ' +
      pad(d.getHours()) + ':' +
      pad(d.getMinutes())
    );
  }

  function formatDateStamp() {
    var d = new Date();
    var pad = function (n) { return n < 10 ? '0' + n : String(n); };
    return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
  }

  function buildWorksheetXml(headers, rows, colWidths) {
    var xml = [];
    xml.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
    xml.push('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">');

    // Freeze header row
    xml.push('<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>');

    // Column widths
    if (colWidths && colWidths.length) {
      xml.push('<cols>');
      for (var c = 0; c < colWidths.length; c++) {
        xml.push('<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + colWidths[c] + '" customWidth="1"/>');
      }
      xml.push('</cols>');
    }

    xml.push('<sheetData>');

    // Header row (style 1)
    xml.push('<row r="1" ht="24" customHeight="1">');
    for (var h = 0; h < headers.length; h++) {
      var hRef = colIndexToLetter(h) + '1';
      xml.push('<c r="' + hRef + '" t="inlineStr" s="1"><is><t>' + escapeXml(headers[h]) + '</t></is></c>');
    }
    xml.push('</row>');

    // Data rows (style 2 for text, style 3 for number)
    for (var r = 0; r < rows.length; r++) {
      var rowNum = r + 2;
      var row = rows[r];
      xml.push('<row r="' + rowNum + '" ht="20" customHeight="1">');
      for (var j = 0; j < row.length; j++) {
        var cellRef = colIndexToLetter(j) + rowNum;
        var val = row[j];
        if (typeof val === 'number' && isFinite(val)) {
          xml.push('<c r="' + cellRef + '" s="3"><v>' + val + '</v></c>');
        } else {
          xml.push('<c r="' + cellRef + '" t="inlineStr" s="2"><is><t xml:space="preserve">' + escapeXml(val) + '</t></is></c>');
        }
      }
      xml.push('</row>');
    }

    xml.push('</sheetData>');
    xml.push('</worksheet>');
    return xml.join('');
  }

  function buildStylesXml() {
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2">' +
          '<font><sz val="11"/><color rgb="FF1F2937"/><name val="Microsoft JhengHei"/></font>' +
          '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Microsoft JhengHei"/></font>' +
        '</fonts>' +
        '<fills count="3">' +
          '<fill><patternFill patternType="none"/></fill>' +
          '<fill><patternFill patternType="gray125"/></fill>' +
          '<fill><patternFill patternType="solid"><fgColor rgb="FF1E3A5F"/><bgColor indexed="64"/></patternFill></fill>' +
        '</fills>' +
        '<borders count="2">' +
          '<border><left/><right/><top/><bottom/><diagonal/></border>' +
          '<border>' +
            '<left style="thin"><color rgb="FFD8D2C5"/></left>' +
            '<right style="thin"><color rgb="FFD8D2C5"/></right>' +
            '<top style="thin"><color rgb="FFD8D2C5"/></top>' +
            '<bottom style="thin"><color rgb="FFD8D2C5"/></bottom>' +
            '<diagonal/>' +
          '</border>' +
        '</borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="4">' +
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
          '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>' +
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
        '</cellXfs>' +
      '</styleSheet>'
    );
  }

  function buildZip(files) {
    var localParts = [];
    var centralParts = [];
    var offset = 0;

    function writeU16(view, pos, val) { view.setUint16(pos, val & 0xFFFF, true); }
    function writeU32(view, pos, val) { view.setUint32(pos, val >>> 0, true); }

    for (var i = 0; i < files.length; i++) {
      var nameBytes = strToUtf8Bytes(files[i].name);
      var dataBytes = strToUtf8Bytes(files[i].content);
      var crc = crc32(dataBytes);
      var size = dataBytes.length;

      // Local file header (30 bytes + name)
      var lh = new Uint8Array(30 + nameBytes.length);
      var lhv = new DataView(lh.buffer);
      writeU32(lhv, 0, 0x04034B50);
      writeU16(lhv, 4, 20);       // version needed
      writeU16(lhv, 6, 0x0800);   // UTF-8 flag
      writeU16(lhv, 8, 0);        // STORE
      writeU16(lhv, 10, 0);       // mod time
      writeU16(lhv, 12, 0);       // mod date
      writeU32(lhv, 14, crc);
      writeU32(lhv, 18, size);
      writeU32(lhv, 22, size);
      writeU16(lhv, 26, nameBytes.length);
      writeU16(lhv, 28, 0);
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      // Central directory header (46 bytes + name)
      var ch = new Uint8Array(46 + nameBytes.length);
      var chv = new DataView(ch.buffer);
      writeU32(chv, 0, 0x02014B50);
      writeU16(chv, 4, 20);       // version made by
      writeU16(chv, 6, 20);       // version needed
      writeU16(chv, 8, 0x0800);   // UTF-8 flag
      writeU16(chv, 10, 0);       // STORE
      writeU16(chv, 12, 0);
      writeU16(chv, 14, 0);
      writeU32(chv, 16, crc);
      writeU32(chv, 20, size);
      writeU32(chv, 24, size);
      writeU16(chv, 28, nameBytes.length);
      writeU16(chv, 30, 0);
      writeU16(chv, 32, 0);
      writeU16(chv, 34, 0);
      writeU16(chv, 36, 0);
      writeU32(chv, 38, 0);
      writeU32(chv, 42, offset);
      ch.set(nameBytes, 46);

      centralParts.push(ch);
      offset += lh.length + dataBytes.length;
    }

    var centralSize = 0;
    for (var j = 0; j < centralParts.length; j++) {
      centralSize += centralParts[j].length;
    }

    // End of central directory (22 bytes)
    var eocd = new Uint8Array(22);
    var eocdv = new DataView(eocd.buffer);
    writeU32(eocdv, 0, 0x06054B50);
    writeU16(eocdv, 4, 0);
    writeU16(eocdv, 6, 0);
    writeU16(eocdv, 8, files.length);
    writeU16(eocdv, 10, files.length);
    writeU32(eocdv, 12, centralSize);
    writeU32(eocdv, 16, offset);
    writeU16(eocdv, 20, 0);

    var totalLen = offset + centralSize + eocd.length;
    var out = new Uint8Array(totalLen);
    var pos = 0;
    for (var a = 0; a < localParts.length; a++) {
      out.set(localParts[a], pos);
      pos += localParts[a].length;
    }
    for (var b = 0; b < centralParts.length; b++) {
      out.set(centralParts[b], pos);
      pos += centralParts[b].length;
    }
    out.set(eocd, pos);
    return out;
  }

  function buildXlsxBlob(sheets) {
    var files = [];

    var contentTypeOverrides = [
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    ];
    var wbSheetsXml = [];
    var wbRelsXml = [
      '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    ];

    var usedNames = {};
    sheets.forEach(function (sheet, idx) {
      var sheetNum = idx + 1;
      var baseName = sanitizeSheetName(sheet.name);
      var finalName = baseName;
      var suffix = 2;
      while (usedNames[finalName]) {
        finalName = baseName.slice(0, 28) + '_' + suffix;
        suffix++;
      }
      usedNames[finalName] = true;

      var target = 'worksheets/sheet' + sheetNum + '.xml';
      contentTypeOverrides.push(
        '<Override PartName="/xl/' + target + '" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
      );
      wbSheetsXml.push(
        '<sheet name="' + escapeXml(finalName) + '" sheetId="' + sheetNum + '" r:id="rId' + sheetNum + '"/>'
      );
      wbRelsXml.push(
        '<Relationship Id="rId' + sheetNum + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="' + target + '"/>'
      );

      files.push({
        name: 'xl/' + target,
        content: buildWorksheetXml(sheet.headers, sheet.rows, sheet.colWidths)
      });
    });

    files.unshift(
      {
        name: '[Content_Types].xml',
        content:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
            '<Default Extension="xml" ContentType="application/xml"/>' +
            contentTypeOverrides.join('') +
          '</Types>'
      },
      {
        name: '_rels/.rels',
        content:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
          '</Relationships>'
      },
      {
        name: 'xl/workbook.xml',
        content:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
            '<sheets>' + wbSheetsXml.join('') + '</sheets>' +
          '</workbook>'
      },
      {
        name: 'xl/_rels/workbook.xml.rels',
        content:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
            wbRelsXml.join('') +
          '</Relationships>'
      },
      {
        name: 'xl/styles.xml',
        content: buildStylesXml()
      }
    );

    var zipBytes = buildZip(files);
    return new Blob([zipBytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  }

  function triggerDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 300);
  }

  var PAGE_HEADERS = [
    '序號',
    '異動事由',
    '授課教師',
    '異動班級',
    '原定日期',
    '原定時段',
    '原定時間',
    '變更日期',
    '變更時段',
    '變更時間',
    '變更後上課地點',
    '登記／更新時間'
  ];
  var PAGE_WIDTHS = [8, 12, 14, 22, 14, 10, 16, 14, 10, 16, 22, 20];

  function buildPageSheet(pageMeta) {
    var store = global.ScheduleStore;
    var records = store ? store.list(pageMeta.pageKey) : [];
    var rows = records.map(function (r, idx) {
      return [
        idx + 1,
        r.reason || '',
        r.teacher || '',
        r.className || '',
        r.origDate || '',
        r.origPeriod || '',
        r.origTime || '',
        r.newDate || '',
        r.newPeriod || '',
        r.newTime || '',
        r.newLocation || '',
        formatTimestamp(r.updatedAt)
      ];
    });
    return {
      name: pageMeta.sheetName || pageMeta.fullName,
      headers: PAGE_HEADERS,
      rows: rows,
      colWidths: PAGE_WIDTHS
    };
  }

  function buildSummarySheet(pagesList, title) {
    var store = global.ScheduleStore;
    var headers = ['分校', '部門', '總筆數', '調課', '補課', '加課', '停課', '聯絡電話'];
    var widths = [14, 14, 10, 10, 10, 10, 10, 18];
    var totalAll = 0;
    var sumByReason = { '調課': 0, '補課': 0, '加課': 0, '停課': 0 };

    var rows = pagesList.map(function (p) {
      var recs = store ? store.list(p.pageKey) : [];
      var counts = { '調課': 0, '補課': 0, '加課': 0, '停課': 0 };
      recs.forEach(function (r) {
        if (counts.hasOwnProperty(r.reason)) {
          counts[r.reason]++;
          sumByReason[r.reason]++;
        }
      });
      totalAll += recs.length;
      return [
        p.campusName,
        p.deptName,
        recs.length,
        counts['調課'],
        counts['補課'],
        counts['加課'],
        counts['停課'],
        p.phone
      ];
    });

    rows.push([
      '合計',
      '',
      totalAll,
      sumByReason['調課'],
      sumByReason['補課'],
      sumByReason['加課'],
      sumByReason['停課'],
      ''
    ]);

    return {
      name: title || '彙整總覽',
      headers: headers,
      rows: rows,
      colWidths: widths
    };
  }

  function downloadPage(pageKey) {
    var schemas = global.SCHEDULE_SCHEMAS;
    var meta = schemas && schemas.getPage(pageKey);
    if (!meta) return;
    var sheet = buildPageSheet(meta);
    var blob = buildXlsxBlob([sheet]);
    triggerDownload(blob, meta.fullName + '_調補課紀錄_' + formatDateStamp() + '.xlsx');
  }

  function downloadCampus(campusKey) {
    var schemas = global.SCHEDULE_SCHEMAS;
    var campus = schemas && schemas.getCampus(campusKey);
    if (!campus) return;
    var pagesList = schemas.getCampusPages(campusKey);
    var sheets = [buildSummarySheet(pagesList, campus.campusName + '總覽')];
    pagesList.forEach(function (p) {
      sheets.push(buildPageSheet(p));
    });
    var blob = buildXlsxBlob(sheets);
    triggerDownload(blob, campus.campusName + '_調補課紀錄_' + formatDateStamp() + '.xlsx');
  }

  function downloadAll() {
    var schemas = global.SCHEDULE_SCHEMAS;
    if (!schemas) return;
    var pagesList = schemas.getAllPages();
    var sheets = [buildSummarySheet(pagesList, '全集團總覽')];
    pagesList.forEach(function (p) {
      sheets.push(buildPageSheet(p));
    });
    var blob = buildXlsxBlob(sheets);
    triggerDownload(blob, '蛻變教育集團_全部調補課紀錄_' + formatDateStamp() + '.xlsx');
  }

  global.ScheduleXlsx = {
    downloadPage: downloadPage,
    downloadCampus: downloadCampus,
    downloadAll: downloadAll
  };
})(window);
