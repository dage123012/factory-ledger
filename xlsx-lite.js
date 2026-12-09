/*!
 * xlsx-lite.js — 无依赖的最小 .xlsx 生成器（Store 方式打包 ZIP）
 * 支持：多工作表、内联字符串、数字、列宽、冻结窗格、自动筛选、基础样式。
 * 用法：XLSXLite.buildXlsx({ sheets: [{ name, cols, rows, freezeRows, autoFilter }] }) -> Uint8Array
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.XLSXLite = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var STYLE_INDEX = {
    default: 0, title: 1, subtitle: 2, section: 3, header: 4,
    text: 5, muted: 6, bold: 7, money: 8, integer: 9, center: 10,
    date: 11, danger: 12, success: 13, qty: 14
  };

  var CRC_TABLE = (function () {
    var table = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function xmlEscape(value) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function colName(index) {
    var name = '';
    var n = index + 1;
    while (n > 0) {
      var rem = (n - 1) % 26;
      name = String.fromCharCode(65 + rem) + name;
      n = Math.floor((n - 1) / 26);
    }
    return name;
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function dosDateTime(date) {
    var d = date || new Date();
    var year = Math.max(1980, d.getFullYear());
    return {
      time: ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | (Math.floor(d.getSeconds() / 2) & 31),
      date: (((year - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31)
    };
  }

  function zip(files) {
    var enc = new TextEncoder();
    var stamp = dosDateTime(new Date());
    var localParts = [];
    var centralParts = [];
    var offset = 0;

    files.forEach(function (file) {
      var nameBytes = enc.encode(file.name);
      var data = typeof file.data === 'string' ? enc.encode(file.data) : file.data;
      var crc = crc32(data);
      var local = new Uint8Array(30 + nameBytes.length);
      var lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, stamp.time, true);
      lv.setUint16(12, stamp.date, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      localParts.push(local, data);

      var central = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, stamp.time, true);
      cv.setUint16(14, stamp.date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);
      centralParts.push(central);
      offset += local.length + data.length;
    });

    var centralSize = centralParts.reduce(function (sum, p) { return sum + p.length; }, 0);
    var end = new Uint8Array(22);
    var ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    var total = offset + centralSize + end.length;
    var out = new Uint8Array(total);
    var pos = 0;
    localParts.concat(centralParts, [end]).forEach(function (part) {
      out.set(part, pos);
      pos += part.length;
    });
    return out;
  }

  function normalizeCell(cell) {
    if (cell === null || cell === undefined || cell === '') return null;
    if (typeof cell === 'object') {
      if (cell.v === null || cell.v === undefined || cell.v === '') return null;
      var type = cell.t || (typeof cell.v === 'number' ? 'n' : 's');
      return { v: cell.v, t: type, s: STYLE_INDEX[cell.s] !== undefined ? STYLE_INDEX[cell.s] : 0 };
    }
    if (typeof cell === 'number') return { v: cell, t: 'n', s: 0 };
    return { v: cell, t: 's', s: STYLE_INDEX.text };
  }

  function cellXml(ref, cell) {
    if (cell.t === 'n') {
      var num = Number(cell.v);
      if (!isFinite(num)) num = 0;
      return '<c r="' + ref + '" s="' + cell.s + '"><v>' + num + '</v></c>';
    }
    return '<c r="' + ref + '" s="' + cell.s + '" t="inlineStr"><is><t xml:space="preserve">' +
      xmlEscape(cell.v) + '</t></is></c>';
  }

  function sheetXml(sheet, index) {
    var rows = Array.isArray(sheet.rows) ? sheet.rows : [];
    var cols = Array.isArray(sheet.cols) ? sheet.cols : [];
    var rowXml = [];
    var maxCols = 1;
    var lastDataRow = 0;

    rows.forEach(function (row, r) {
      var cells = Array.isArray(row) ? row : [row];
      if (cells.length > maxCols) maxCols = cells.length;
      var xml = [];
      cells.forEach(function (raw, c) {
        var cell = normalizeCell(raw);
        if (cell) xml.push(cellXml(colName(c) + (r + 1), cell));
      });
      if (xml.length) lastDataRow = r + 1;
      var height = r === 0 ? ' ht="30" customHeight="1"' : (sheet.headerRow === r + 1 ? ' ht="22" customHeight="1"' : '');
      rowXml.push('<row r="' + (r + 1) + '"' + height + '>' + xml.join('') + '</row>');
    });

    var colXml = '';
    if (cols.length) {
      colXml = '<cols>' + cols.map(function (width, i) {
        var w = typeof width === 'number' ? width : (width && width.width) || 12;
        return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>';
      }).join('') + '</cols>';
    }

    var pane = '';
    if (sheet.freezeRows) {
      var fr = sheet.freezeRows;
      pane = '<pane ySplit="' + fr + '" topLeftCell="A' + (fr + 1) + '" activePane="bottomLeft" state="frozen"/>' +
        '<selection pane="bottomLeft" activeCell="A' + (fr + 1) + '" sqref="A' + (fr + 1) + '"/>';
    }
    var view = '<sheetViews><sheetView' + (index === 0 ? ' tabSelected="1"' : '') + ' workbookViewId="0">' +
      pane + '</sheetView></sheetViews>';

    var filter = '';
    var filterStartRow = sheet.headerRow || ((sheet.freezeRows || 0) + 1);
    if (sheet.autoFilter && lastDataRow > filterStartRow) {
      filter = '<autoFilter ref="A' + filterStartRow + ':' + colName(maxCols - 1) + lastDataRow + '"/>';
    }

    var dim = 'A1:' + colName(Math.max(0, maxCols - 1)) + Math.max(1, rows.length);
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<dimension ref="' + dim + '"/>' + view +
      '<sheetFormatPr defaultRowHeight="18"/>' + colXml +
      '<sheetData>' + rowXml.join('') + '</sheetData>' + filter +
      '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>' +
      '<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>' +
      '</worksheet>';
  }

  var STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="3">' +
    '<numFmt numFmtId="164" formatCode="#,##0.00"/>' +
    '<numFmt numFmtId="165" formatCode="#,##0"/>' +
    '<numFmt numFmtId="166" formatCode="#,##0.###"/>' +
    '</numFmts>' +
    '<fonts count="8">' +
    '<font><sz val="11"/><color rgb="FF17232D"/><name val="Arial"/><family val="2"/></font>' +
    '<font><b/><sz val="18"/><color rgb="FF17232D"/><name val="Arial"/><family val="2"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/><family val="2"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FF17232D"/><name val="Arial"/><family val="2"/></font>' +
    '<font><sz val="10"/><color rgb="FF6B7078"/><name val="Arial"/><family val="2"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FF0B5F9E"/><name val="Arial"/><family val="2"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FFC62828"/><name val="Arial"/><family val="2"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FF1F7A4D"/><name val="Arial"/><family val="2"/></font>' +
    '</fonts>' +
    '<fills count="5">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF17232D"/><bgColor indexed="64"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFEAF2F8"/><bgColor indexed="64"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF4E5"/><bgColor indexed="64"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="2">' +
    '<border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left/><right/><top/><bottom style="thin"><color rgb="FFD9DEE3"/></bottom><diagonal/></border>' +
    '</borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="15">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="5" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="6" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="7" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    '</cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    '<dxfs count="0"/>' +
    '<tableStyles count="0" defaultTableStyle="TableStyleMedium9" defaultPivotStyle="PivotStyleLight16"/>' +
    '</styleSheet>';

  function buildXlsx(options) {
    var sheets = (options && options.sheets) || [];
    if (!sheets.length) throw new Error('At least one sheet is required');
    var names = [];
    var files = [];

    sheets.forEach(function (sheet, i) {
      var safeName = String(sheet.name || ('Sheet' + (i + 1))).replace(/[\\/?*\[\]:]/g, ' ').slice(0, 31) || ('Sheet' + (i + 1));
      while (names.indexOf(safeName) !== -1) safeName = safeName.slice(0, 28) + '_' + (i + 1);
      names.push(safeName);
    });

    files.push({ name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map(function (_, i) {
        return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
      }).join('') +
      '</Types>' });

    files.push({ name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>' });

    files.push({ name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="12000"/></bookViews>' +
      '<sheets>' + names.map(function (name, i) {
        return '<sheet name="' + xmlEscape(name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>';
      }).join('') + '</sheets>' +
      '<calcPr calcId="191029"/>' +
      '</workbook>' });

    files.push({ name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map(function (_, i) {
        return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>';
      }).join('') +
      '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>' });

    files.push({ name: 'xl/styles.xml', data: STYLES });

    sheets.forEach(function (sheet, i) {
      files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: sheetXml(sheet, i) });
    });

    return zip(files);
  }

  return { buildXlsx: buildXlsx, _internal: { crc32: crc32, zip: zip, sheetXml: sheetXml } };
});
