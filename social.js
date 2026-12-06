/*
  social.js — optional social-media accounts for clients and trainers (window.Social).

  Stored as a small JSON object { instagram, facebook, tiktok, youtube, x } of full https links.
  Everything is optional: a missing / empty account is simply not stored and not shown.
  The coach may type a handle (@name), a partial link (instagram.com/name) or a full link;
  it is normalised to an https URL here and validated again by the database (clients_social_check /
  profiles_social_check), so a "javascript:" or other unsafe link can never be saved or rendered.
*/
(function () {
  'use strict';

  var tt = function (k, v) { return window.t ? window.t(k, v) : k; };
  var E = function (v) { return String(v == null ? '' : v).replace(/[&<>'"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]; }); };

  var KEYS = ['instagram', 'facebook', 'tiktok', 'youtube', 'x'];
  var BASE = { instagram: 'https://instagram.com/', facebook: 'https://facebook.com/', tiktok: 'https://www.tiktok.com/@', youtube: 'https://youtube.com/@', x: 'https://x.com/' };
  var ICON = { instagram: '📸', facebook: '📘', tiktok: '🎵', youtube: '▶️', x: '𝕏' };
  var URL_OK = /^https?:\/\/[^\s<>"']{1,190}$/i;

  function normalize(key, raw) {
    var v = String(raw == null ? '' : raw).trim();
    if (!v) return '';

    if (!/^https?:\/\//i.test(v)) {
      if (/^[a-z0-9-]+(\.[a-z0-9-]+)+\//i.test(v)) v = 'https://' + v;          // instagram.com/name
      else if (/^@?[A-Za-z0-9._-]{1,60}$/.test(v)) return BASE[key] + v.replace(/^@/, '');   // @name
      else throw new Error(tt('social_invalid', { name: tt('social_' + key) }));
    }

    if (!URL_OK.test(v)) throw new Error(tt('social_invalid', { name: tt('social_' + key) }));
    return v;
  }

  function fieldsHTML(values, prefix) {
    values = values || {};
    return '<div class="social-fields">' + KEYS.map(function (k) {
      return '<div class="input-group"><label for="' + prefix + '_' + k + '">' + ICON[k] + ' ' + E(tt('social_' + k)) + '</label>' +
        '<input id="' + prefix + '_' + k + '" data-social="' + k + '" dir="ltr" maxlength="190" autocomplete="off" placeholder="' + E(tt('social_ph')) + '" value="' + E(values[k] || '') + '"></div>';
    }).join('') + '</div>';
  }

  // Reads the inputs inside `root`; returns an object (or null when nothing was entered). Throws on an unsafe / invalid link.
  function collect(root) {
    var out = {};
    root.querySelectorAll('[data-social]').forEach(function (input) {
      var k = input.getAttribute('data-social');
      var v = normalize(k, input.value);
      if (v) out[k] = v;
    });
    return Object.keys(out).length ? out : null;
  }

  // Links for display: nothing at all when there are no accounts.
  function linksHTML(values) {
    if (!values || typeof values !== 'object') return '';
    var items = KEYS.filter(function (k) { return values[k] && URL_OK.test(String(values[k])); }).map(function (k) {
      return '<a class="social-link" href="' + E(values[k]) + '" target="_blank" rel="noopener noreferrer nofollow" title="' + E(tt('social_' + k)) + '">' + ICON[k] + ' ' + E(tt('social_' + k)) + '</a>';
    });
    return items.length ? '<span class="social-links">' + items.join('') + '</span>' : '';
  }

  window.Social = { KEYS: KEYS, normalize: normalize, fieldsHTML: fieldsHTML, collect: collect, linksHTML: linksHTML };

  var MSG = {
    ar: { social_instagram: 'Instagram', social_facebook: 'Facebook', social_tiktok: 'TikTok', social_youtube: 'YouTube', social_x: 'X',
      social_ph: '@اسم_الحساب أو الرابط (اختياري)', social_title: 'حسابات التواصل الاجتماعي',
      social_invalid: 'رابط {name} غير صالح. اكتب اسم الحساب أو رابطًا يبدأ بـ https://' },
    en: { social_instagram: 'Instagram', social_facebook: 'Facebook', social_tiktok: 'TikTok', social_youtube: 'YouTube', social_x: 'X',
      social_ph: '@handle or link (optional)', social_title: 'Social media accounts',
      social_invalid: 'The {name} link is not valid. Type the account name or a link starting with https://' }
  };
  if (window.appSettings && window.appSettings.extend) window.appSettings.extend(MSG);
})();
