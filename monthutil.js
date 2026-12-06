/*
  monthutil.js — tiny pure helpers for "client months" (no DOM, no Supabase).

  A month is identified by a key 'YYYY-MM'. In the database the same month is stored as the 1st day
  of the month (month_start = 'YYYY-MM-01'). Dates are plain 'YYYY-MM-DD' strings (never converted
  through time zones), so a date always belongs to the month written in it.
*/
(function (root) {
  'use strict';

  var pad = function (n) { return String(n).padStart(2, '0'); };

  function keyOf(date) {
    if (date instanceof Date) return date.getFullYear() + '-' + pad(date.getMonth() + 1);
    var m = /^(\d{4})-(\d{2})/.exec(String(date || ''));
    return m ? m[1] + '-' + m[2] : '';
  }

  function parts(key) {
    var m = /^(\d{4})-(\d{2})$/.exec(String(key || ''));
    return m ? { y: +m[1], m: +m[2] } : null;
  }

  var valid = function (key) { var p = parts(key); return !!p && p.m >= 1 && p.m <= 12; };
  var start = function (key) { return key + '-01'; };

  function end(key) {
    var p = parts(key);
    var last = new Date(Date.UTC(p.y, p.m, 0)).getUTCDate();
    return key + '-' + pad(last);
  }

  function add(key, n) {
    var p = parts(key);
    var idx = p.y * 12 + (p.m - 1) + n;
    return Math.floor(idx / 12) + '-' + pad((idx % 12 + 12) % 12 + 1);
  }

  var cmp = function (a, b) { return a < b ? -1 : a > b ? 1 : 0; };
  var todayKey = function () { return keyOf(new Date()); };
  var todayDate = function () { var d = new Date(); return keyOf(d) + '-' + pad(d.getDate()); };

  // Keep a date inside the month: today's date for the current month, the last day of a past month,
  // the first day of a future month.
  function clampDate(date, key) {
    var d = date || todayDate();
    if (d < start(key)) return start(key);
    if (d > end(key)) return end(key);
    return d;
  }

  function label(key, lang) {
    var p = parts(key);
    if (!p) return key || '';
    try {
      return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ar-EG-u-nu-latn', { month: 'long', year: 'numeric', timeZone: 'UTC' })
        .format(new Date(Date.UTC(p.y, p.m - 1, 15)));
    } catch (e) { return key; }
  }

  // Does an injury (injury_date .. healed_date, both optional) overlap the month?
  function injuryOverlaps(inj, key) {
    var s = start(key), e = end(key);
    if (inj.injury_date && String(inj.injury_date).slice(0, 10) > e) return false;
    if (inj.healed_date && String(inj.healed_date).slice(0, 10) < s) return false;
    return true;
  }

  root.MonthUtil = { keyOf: keyOf, valid: valid, start: start, end: end, add: add, cmp: cmp, todayKey: todayKey, todayDate: todayDate, clampDate: clampDate, label: label, injuryOverlaps: injuryOverlaps };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.MonthUtil;
})(typeof window !== 'undefined' ? window : globalThis);
