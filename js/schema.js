(function (global) {
  'use strict';

  var campuses = {
    huiwen: {
      campusKey: 'huiwen',
      campusName: '惠文校區',
      fileName: 'campus-huiwen.html',
      pageKeys: ['huiwen-elementary', 'huiwen-junior', 'huiwen-senior']
    },
    xitun: {
      campusKey: 'xitun',
      campusName: '西屯校區',
      fileName: 'campus-xitun.html',
      pageKeys: ['xitun-elementary', 'xitun-junior']
    }
  };

  var pages = {
    'huiwen-elementary': {
      pageKey: 'huiwen-elementary',
      campusKey: 'huiwen',
      campusName: '惠文校區',
      deptName: '國小部',
      fullName: '惠文校國小部',
      fileName: 'huiwen-elementary.html',
      sheetName: '惠文校國小部',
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
      fileName: 'huiwen-junior.html',
      sheetName: '惠文校國中部',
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
      fileName: 'huiwen-senior.html',
      sheetName: '惠文校高中部',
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
      fileName: 'xitun-elementary.html',
      sheetName: '西屯校國小部',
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
      fileName: 'xitun-junior.html',
      sheetName: '西屯校國中部',
      phone: '(04)2708-8028',
      phoneTel: 'tel:0427088028',
      deptClass: 'dept-junior'
    }
  };

  var pageOrder = [
    'huiwen-elementary',
    'huiwen-junior',
    'huiwen-senior',
    'xitun-elementary',
    'xitun-junior'
  ];

  var campusOrder = ['huiwen', 'xitun'];

  global.SCHEDULE_SCHEMAS = {
    campuses: campuses,
    pages: pages,
    pageOrder: pageOrder,
    campusOrder: campusOrder,
    reasons: ['調課', '補課', '加課', '停課'],
    periods: ['上午', '中午', '下午'],
    noticeText: '詳細的課程異動資訊，請家長在LINE群組留言詢問或是來電查詢',

    getPage: function (pageKey) {
      return pages[pageKey] || null;
    },
    getCampus: function (campusKey) {
      return campuses[campusKey] || null;
    },
    getCampusPages: function (campusKey) {
      var campus = campuses[campusKey];
      if (!campus) return [];
      return campus.pageKeys.map(function (k) { return pages[k]; }).filter(Boolean);
    },
    getAllPages: function () {
      return pageOrder.map(function (k) { return pages[k]; });
    }
  };
})(window);
