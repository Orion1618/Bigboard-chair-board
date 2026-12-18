/* Corkboard: vanilla JS, hash router, no external code. All page text is set with textContent. */
(function () {
  'use strict';

  var MAX_ITEMS = 8;
  var MAX_URL = 8000;
  var OTHER = '[M] Other change (describe)';
  var CANCEL_ACK = 'I understand this cancellation cannot be undone and this section will not automatically appear on future semesters\' schedules';
  var DAYS = [['M', 'Mon', 'Monday'], ['T', 'Tue', 'Tuesday'], ['W', 'Wed', 'Wednesday'], ['R', 'Thu', 'Thursday'], ['F', 'Fri', 'Friday']];
  var ALL_DAYS = DAYS.concat([['S', 'Sat', 'Saturday'], ['U', 'Sun', 'Sunday']]);
  var ICS_DAY = { M: 'MO', T: 'TU', W: 'WE', R: 'TH', F: 'FR', S: 'SA', U: 'SU' };
  var JS_DAY = { U: 0, M: 1, T: 2, W: 3, R: 4, F: 5, S: 6 };
  var MODES = [
    { code: 'P', plain: 'In person', form: 'In Person -- 0-25% online (P)' },
    { code: 'OA', plain: 'Online, all on your own time', form: 'Online All -- 100% asynchronous online (OA)' },
    { code: 'OI', plain: 'Online, with a required campus meeting', form: 'Online Interactive -- 76-99% online, 1+ required campus meeting (OI)' },
    { code: 'DO', plain: 'Live video class', form: 'Distance -- live video, 76-100% synchronous (DO)' },
    { code: 'HY', plain: 'Mix of campus and online', form: 'Hybrid -- on campus + online, 26-75% online (HY)' },
    { code: 'HD', plain: 'Mix of online and live video', form: 'Hybrid Distance -- online + live video, no campus (HD)' },
    { code: 'IS', plain: 'Independent or directed study', form: 'Independent / Directed Study (IS)' },
    { code: 'IN', plain: 'Internship or practicum', form: 'Internship / Practicum (IN)' }
  ];
  var CONSENT = [
    { code: 'D', plain: 'Department permission needed', form: 'Department consent required', why: 'Students need department permission to enroll.' },
    { code: 'I', plain: 'Instructor permission needed', form: 'Instructor consent required', why: 'Students need the instructor\'s permission to enroll.' },
    { code: 'N', plain: 'No permission needed (remove it)', form: 'Remove consent requirement (no consent)', why: 'Any eligible student can enroll.' }
  ];
  var ROLES = [
    { code: 'Prim Instr', plain: 'Primary instructor', form: 'Prim Instr (Primary Instructor)' },
    { code: 'Sec Instr', plain: 'Secondary instructor', form: 'Sec Instr (Secondary Instructor)' },
    { code: 'Asoc Instr', plain: 'Associate instructor', form: 'Asoc Instr (Associate Instructor)' },
    { code: 'Supv Instr', plain: 'Supervising instructor', form: 'Supv Instr (Supervising Instructor)' }
  ];
  var COMPONENTS = ['Lecture (LEC)', 'Laboratory (LAB)', 'Discussion (DIS)', 'Seminar (SEM)', 'Independent Study (IND)', 'Recitation (RCT)'];

  /* ---------- storage ---------- */
  var mem = {};
  var store = {
    get: function (k) { try { var v = window.localStorage.getItem(k); return v === null ? (mem[k] === undefined ? null : mem[k]) : v; } catch (e) { return mem[k] === undefined ? null : mem[k]; } },
    set: function (k, v) { mem[k] = v; try { window.localStorage.setItem(k, v); } catch (e) { /* private mode: memory only */ } },
    del: function (k) { delete mem[k]; try { window.localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };

  /* ---------- small pure helpers ---------- */
  function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function trunc(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '\u2026' : s; }
  function toMin(t) { var m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? (+m[1]) * 60 + (+m[2]) : null; }
  function minToHM(n) { return pad2(Math.floor(n / 60)) + ':' + pad2(n % 60); }
  function fmtTime(t) {
    var n = typeof t === 'number' ? t : toMin(t);
    if (n === null) { return ''; }
    var h = Math.floor(n / 60), m = n % 60, ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12; if (h === 0) { h = 12; }
    return h + ':' + pad2(m) + ' ' + ap;
  }
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  }
  function fmtDate(s) { var d = parseDate(s); return d ? MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear() : String(s || ''); }
  function fmtStamp(s) {
    var d = new Date(s);
    if (isNaN(d.getTime())) { return String(s || ''); }
    var h = d.getHours(), ap = h >= 12 ? 'pm' : 'am';
    h = h % 12; if (h === 0) { h = 12; }
    return MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + h + ':' + pad2(d.getMinutes()) + ' ' + ap;
  }
  function dayList(days) { return String(days || '').toUpperCase().replace(/TH/g, 'R').split('').filter(function (c) { return JS_DAY[c] !== undefined; }); }
  function dayLabel(days, idx) {
    return dayList(days).map(function (c) { for (var i = 0; i < ALL_DAYS.length; i++) { if (ALL_DAYS[i][0] === c) { return ALL_DAYS[i][idx]; } } return c; }).join(', ');
  }
  function dayKey(d) {
    if (typeof d === 'number') { return ['', 'M', 'T', 'W', 'R', 'F', 'S', 'U'][d] || ''; }
    var s = String(d).toLowerCase();
    if (/^th/.test(s) || s === 'r') { return 'R'; }
    if (/^mo/.test(s) || s === 'm') { return 'M'; }
    if (/^tu/.test(s) || s === 't') { return 'T'; }
    if (/^we/.test(s) || s === 'w') { return 'W'; }
    if (/^fr/.test(s) || s === 'f') { return 'F'; }
    if (/^sa/.test(s) || s === 's') { return 'S'; }
    if (/^su/.test(s) || s === 'u') { return 'U'; }
    return '';
  }
  function displayName(n) {
    n = String(n || '');
    var i = n.indexOf(',');
    return i > 0 ? (n.slice(i + 1).trim() + ' ' + n.slice(0, i).trim()).trim() : n;
  }
  function meetingText(m) {
    var d = dayLabel(m.days, 1), t = m.start && m.end ? fmtTime(m.start) + ' to ' + fmtTime(m.end) : '';
    return (d + (d && t ? ' \u2022 ' : '') + t) || 'No set meeting time';
  }
  function meetingsText(c) {
    if (!c.meetings || !c.meetings.length) { return 'Online or arranged, no set meeting time'; }
    return c.meetings.map(meetingText).join('; ');
  }
  function roomsText(c) {
    var r = (c.meetings || []).map(function (m) { return m.room; }).filter(Boolean);
    var u = r.filter(function (x, i) { return r.indexOf(x) === i; });
    return u.length ? u.join(', ') : 'Not assigned yet';
  }
  function roleInfo(r) {
    var s = String(r || '').toLowerCase();
    for (var i = 0; i < ROLES.length; i++) { if (s.indexOf(ROLES[i].code.toLowerCase()) === 0 || s === ROLES[i].plain.toLowerCase()) { return ROLES[i]; } }
    return null;
  }
  function roleText(r) { var i = roleInfo(r); return i ? i.plain : (r || 'Not listed'); }
  function modeCode(v) {
    if (!v) { return ''; }
    var m = /\(([A-Z]{1,2})\)\s*$/.exec(v), c = m ? m[1] : String(v).trim().toUpperCase();
    for (var i = 0; i < MODES.length; i++) { if (MODES[i].code === c) { return c; } }
    var low = String(v).trim().toLowerCase();
    for (i = 0; i < MODES.length; i++) {
      var nm = MODES[i].form.split(' -- ')[0].replace(/ \([A-Z]+\)$/, '').toLowerCase();
      if (low === nm || low === MODES[i].plain.toLowerCase()) { return MODES[i].code; }
    }
    return '';
  }
  function modeInfo(v) { var c = modeCode(v); for (var i = 0; i < MODES.length; i++) { if (MODES[i].code === c) { return MODES[i]; } } return null; }
  function consentInfo(v) {
    var s = String(v || '').toLowerCase();
    if (!s) { return null; }
    if (/^(d\b|dept|department)/.test(s)) { return CONSENT[0]; }
    if (/^(i\b|inst)/.test(s)) { return CONSENT[1]; }
    if (/^(n\b|no)/.test(s)) { return CONSENT[2]; }
    return null;
  }
  function statusInfo(c) {
    var raw = String((c.sis && c.sis.class_status) || c.status || '').toLowerCase();
    if (/cancel|^x$/.test(raw)) { return { text: 'Cancelled', cls: 'crit', form: 'Cancelled' }; }
    if (/stop|^s$/.test(raw)) { return { text: 'Stop enrollment', cls: 'warn', form: 'Stop Enrollment' }; }
    if (/tent|^t$/.test(raw)) { return { text: 'Tentative', cls: 'info', form: 'Tentative' }; }
    if (c.cap && c.enrolled >= c.cap) { return { text: 'Full', cls: 'warn', form: 'Active' }; }
    if (!raw) { return { text: 'Not listed', cls: 'info', form: '' }; }
    return { text: 'Open', cls: 'ok', form: 'Active' };
  }
  function normClass(c) {
    c.instructors = (c.instructors || []).map(function (i) { return typeof i === 'string' ? { name: i, role: '' } : { name: i.name || '', role: i.role || '' }; });
    c.sis = c.sis || {};
    c.meetings = c.meetings || [];
    c.combined_with = c.combined_with || c.sis.combined_with || [];
    return c;
  }
  function instNames(c) { return c.instructors.map(function (i) { return i.name; }); }
  function val(v) { return v === null || v === undefined || v === '' ? '' : String(v); }
  function listed(v) { return val(v) || 'Not listed'; }

  /* ---------- request list ---------- */
  function itemF(it) { return mergeKey(it.changes, 'f'); }
  function itemW(it) { return mergeKey(it.changes, 'w'); }
  function mergeKey(changes, which) {
    var out = {};
    changes.forEach(function (ch) {
      var src = ch[which] || {};
      Object.keys(src).forEach(function (k) {
        var v = trunc(src[k], which === 'w' ? 80 : 400);
        if (k === OTHER && out[k]) { out[k] += ' | ' + v; } else { out[k] = v; }
      });
    });
    return out;
  }
  function itemTitle(it) {
    if (it.kind === 'room') { return 'Room request: ' + (it.title || ''); }
    if (it.kind === 'new_section') { return 'Add a section of ' + (it.course || 'a course'); }
    if (it.kind === 'new_offering') { return 'New course: ' + (it.course || ''); }
    if (it.kind === 'other') { return 'Something else' + (it.title ? ': ' + it.title : ''); }
    var base = it.course + (it.section ? ' section ' + it.section : '');
    if (it.kind === 'cancel') { return (itemF(it)['[C] Acknowledgement'] ? 'Cancel ' : 'Stop enrollment for ') + base; }
    return base + (it.title ? ', ' + it.title : '');
  }
  function changeText(ch, arrow) {
    var old = ch.old, nw = ch.new;
    if (ch.noOld || old === undefined || old === null) { return ch.label + ': ' + nw; }
    return ch.label + ': ' + (old === '' ? 'Not listed' : old) + ' ' + arrow + ' ' + nw;
  }
  function buildText(items, level) {
    var lines = [];
    items.forEach(function (it, i) {
      var head = (i + 1) + '. ' + itemTitle(it) + (it.class_nbr ? ' (class number ' + it.class_nbr + ')' : '') + ' [' + (it.termLabel || it.term) + ']';
      if (level === 1) {
        lines.push(head + ': ' + it.changes.map(function (ch) { return changeText(ch, '->'); }).join('; '));
        return;
      }
      lines.push(head);
      it.changes.forEach(function (ch) { lines.push('   - ' + changeText(ch, '->')); });
    });
    return lines.join('\n');
  }
  function wireItem(it) {
    var o = { k: it.kind, t: it.term };
    if (it.course) { o.c = it.course; }
    if (it.section) { o.s = it.section; }
    if (it.class_nbr) { o.n = it.class_nbr; }
    o.f = itemF(it);
    var w = itemW(it);
    if (Object.keys(w).length) { o.w = w; }
    if (it.asOf) { o.a = it.asOf; }
    return o;
  }
  function b64url(str) {
    var bytes = new TextEncoder().encode(str), bin = '';
    for (var i = 0; i < bytes.length; i++) { bin += String.fromCharCode(bytes[i]); }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64url(s) {
    var b = s.replace(/-/g, '+').replace(/_/g, '/'); while (b.length % 4) { b += '='; }
    var bin = atob(b), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) { bytes[i] = bin.charCodeAt(i); }
    return new TextDecoder().decode(bytes);
  }
  function encodeData(items) { return 'CORKBOARD-DATA v1 ' + b64url(JSON.stringify(items.map(wireItem))); }
  function decodeData(line) { return JSON.parse(unb64url(line.replace(/^CORKBOARD-DATA v1 /, ''))); }
  function listBox(items, level) {
    var body = level === 2 ? items.length + ' change' + (items.length === 1 ? '' : 's') + ' (details are in the data line below)' : buildText(items, level);
    return body + '\n' + encodeData(items);
  }
  function termFor(items) {
    var labels = items.map(function (i) { return i.termLabel || i.term; });
    return labels.every(function (l) { return l === labels[0]; }) ? labels[0] : 'Several terms';
  }
  function fill(tpl, name, term, list) {
    return tpl.split('{name}').join(encodeURIComponent(name)).split('{term}').join(encodeURIComponent(term)).split('{list}').join(encodeURIComponent(list));
  }
  /* Longest readable text that still fits the URL; then fewer items; never a truncated data line. */
  function buildPrefill(tpl, name, items) {
    for (var n = items.length; n >= 1; n--) {
      var part = items.slice(0, n);
      for (var level = 0; level <= 2; level++) {
        var url = fill(tpl, name, termFor(part), listBox(part, level));
        if (!validFormUrl(url)) { return { url: '', sent: 0, level: 2, length: 0 }; }
        if (url.length <= MAX_URL) { return { url: url, sent: n, level: level, length: url.length }; }
      }
    }
    return { url: '', sent: 0, level: 2, length: 0 };
  }
  var MAILTO_MAX = 1900;
  function buildMailto(email, name, items) {
    var head = 'Corkboard request' + (name ? ' from ' + name : '');
    var pre = 'mailto:' + email + '?subject=' + encodeURIComponent(head) + '&body=';
    var from = name ? 'From: ' + name + '\n\n' : '';
    var tries = [from + buildText(items, 0) + '\n\n' + encodeData(items), from + buildText(items, 0), from + buildText(items, 1)];
    for (var i = 0; i < tries.length; i++) {
      var url = pre + encodeURIComponent(tries[i]);
      if (url.length <= MAILTO_MAX) { return url; }
    }
    return '';
  }
  var FORM_PREFIX = 'https://docs.google.com/forms/';
  function validFormUrl(u) {
    if (typeof u !== 'string' || u.indexOf(FORM_PREFIX) !== 0 || /[\\\s\u0000-\u001f]/.test(u)) { return false; }
    try {
      var x = new URL(u);
      return x.protocol === 'https:' && x.host === 'docs.google.com' && x.pathname.indexOf('/forms/') === 0 && !x.username && !x.password;
    } catch (e) { return false; }
  }
  function validTemplate(tpl) {
    if (typeof tpl !== 'string' || !validFormUrl(tpl.replace(/\{(name|term|list)\}/g, 'x'))) { return false; }
    return ['{name}', '{term}', '{list}'].every(function (p) { return tpl.split(p).length === 2; });
  }
  function daysSince(iso, now) {
    var d = parseDate(iso);
    return d ? Math.floor((now.getTime() - d.getTime()) / 86400000) : null;
  }
  var GRADING = { GR1: 'Graded (A\u2013F)', GRD: 'Graded (A\u2013F)', GR2: 'Graded with research option (Graded R)', SUS: 'Satisfactory / Unsatisfactory', PNP: 'Pass / No Pass' };
  var COMPONENT_WORDS = { LEC: 'Lecture', LAB: 'Laboratory', DIS: 'Discussion', SEM: 'Seminar', IND: 'Independent study', RCT: 'Recitation', STU: 'Studio', PRA: 'Practicum' };
  function plainCode(map, v) { var k = String(v || '').trim().toUpperCase(); return map[k] ? map[k] + ' (' + k + ')' : val(v); }

  /* ---------- calendar ---------- */
  function approxStart(code) {
    var m = /^([A-Z]+)-(\d{4})$/.exec(code || ''), y = m ? +m[2] : new Date().getFullYear(), p = m ? m[1] : '';
    if (p === 'SP') { return { d: new Date(y, 0, 10), weeks: 15 }; }
    if (p === 'SU') { return { d: new Date(y, 4, 10), weeks: 8 }; }
    if (p === 'FA') { return { d: new Date(y, 7, 23), weeks: 15 }; }
    return { d: new Date(), weeks: 15 };
  }
  function icsEscape(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
  function ymd(d) { return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()); }
  var TZID = 'America/Indiana/Indianapolis';
  var VTIMEZONE = ['BEGIN:VTIMEZONE', 'TZID:' + TZID,
    'BEGIN:STANDARD', 'DTSTART:19701101T020000', 'TZOFFSETFROM:-0400', 'TZOFFSETTO:-0500', 'TZNAME:EST', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU', 'END:STANDARD',
    'BEGIN:DAYLIGHT', 'DTSTART:19700308T020000', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0400', 'TZNAME:EDT', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'END:DAYLIGHT', 'END:VTIMEZONE'];
  function nthSunday(y, m, n) { var d = new Date(Date.UTC(y, m, 1)); var off = (7 - d.getUTCDay()) % 7; return 1 + off + (n - 1) * 7; }
  function easternOffset(y, m, d) {
    var k = y * 10000 + m * 100 + d;
    return k >= y * 10000 + 2 * 100 + nthSunday(y, 2, 2) && k < y * 10000 + 10 * 100 + nthSunday(y, 10, 1) ? 4 : 5;
  }
  function icsUntil(d) {
    var off = easternOffset(d.getFullYear(), d.getMonth(), d.getDate());
    var u = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 23 + off, 59, 59));
    return u.getUTCFullYear() + pad2(u.getUTCMonth() + 1) + pad2(u.getUTCDate()) + 'T' + pad2(u.getUTCHours()) + pad2(u.getUTCMinutes()) + pad2(u.getUTCSeconds()) + 'Z';
  }
  function buildIcs(c, termCode, now) {
    var s = parseDate(c.sis && c.sis.start_date), e = parseDate(c.sis && c.sis.end_date), approx = false, weeks = 15;
    if (!s) { var a = approxStart(termCode); s = a.d; weeks = a.weeks; approx = true; }
    var stamp = now.getUTCFullYear() + pad2(now.getUTCMonth() + 1) + pad2(now.getUTCDate()) + 'T' + pad2(now.getUTCHours()) + pad2(now.getUTCMinutes()) + '00Z';
    var out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Corkboard//Biology scheduling//EN', 'CALSCALE:GREGORIAN'].concat(VTIMEZONE);
    var any = false;
    c.meetings.forEach(function (m, idx) {
      var days = dayList(m.days), st = toMin(m.start), en = toMin(m.end);
      if (!days.length || st === null || en === null) { return; }
      var first = new Date(s.getFullYear(), s.getMonth(), s.getDate());
      for (var g = 0; g < 7 && days.indexOf(['U', 'M', 'T', 'W', 'R', 'F', 'S'][first.getDay()]) < 0; g++) { first.setDate(first.getDate() + 1); }
      var rule = 'FREQ=WEEKLY;BYDAY=' + days.map(function (d) { return ICS_DAY[d]; }).join(',');
      rule += e ? ';UNTIL=' + icsUntil(e) : ';COUNT=' + (weeks * days.length);
      any = true;
      out.push('BEGIN:VEVENT', 'UID:corkboard-' + (termCode || 'x') + '-' + c.class_nbr + '-' + idx + '@corkboard',
        'DTSTAMP:' + stamp, 'DTSTART;TZID=' + TZID + ':' + ymd(first) + 'T' + pad2(Math.floor(st / 60)) + pad2(st % 60) + '00',
        'DTEND;TZID=' + TZID + ':' + ymd(first) + 'T' + pad2(Math.floor(en / 60)) + pad2(en % 60) + '00', 'RRULE:' + rule,
        'SUMMARY:' + icsEscape(c.course + ' ' + c.title + (c.component ? ' (' + c.component + ')' : '')));
      if (m.room) { out.push('LOCATION:' + icsEscape(m.room)); }
      out.push('DESCRIPTION:' + icsEscape('Class number ' + c.class_nbr + ', section ' + c.section), 'END:VEVENT');
    });
    out.push('END:VCALENDAR');
    return { text: out.join('\r\n') + '\r\n', approx: approx, any: any };
  }

  /* ---------- free rooms ---------- */
  function freeRooms(index, q) {
    var s = toMin(q.start), e = toMin(q.end), days = q.days.map(dayKey).filter(Boolean);
    var res = { free: [], close: [] };
    if (s === null || e === null || e <= s || !days.length) { return res; }
    (index.rooms || []).forEach(function (r) {
      if (q.seats && r.seats < q.seats) { return; }
      if (q.building && r.building !== q.building) { return; }
      var busy = [];
      days.forEach(function (d) {
        var hit = ((index.busy || {})[r.id] || []).some(function (b) { return dayKey(b[0]) === d && b[1] < e && b[2] > s; });
        if (hit) { busy.push(d); }
      });
      if (!busy.length) { res.free.push(r); } else if (busy.length === 1 && days.length > 1) { res.close.push({ room: r, busyDay: busy[0] }); }
    });
    res.free.sort(function (a, b) { return (a.seats - b.seats) || a.label.localeCompare(b.label); });
    res.close.sort(function (a, b) { return (a.room.seats - b.room.seats) || a.room.label.localeCompare(b.room.label); });
    return res;
  }

  /* ---------- request list store ---------- */
  function getList() {
    try {
      var l = JSON.parse(store.get('cork.list') || '[]');
      return Array.isArray(l) ? l.filter(function (i) { return i && Array.isArray(i.changes) && i.kind; }) : [];
    } catch (e) { return []; }
  }
  function saveList(l) { store.set('cork.list', JSON.stringify(l)); paintListBar(); }
  /* One list holds one term, because the form has a single term answer that decides routing. */
  function upsertChange(base, change) {
    var list = getList(), id = base.id || (base.kind + '|' + base.term + '|' + base.class_nbr), it = null;
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) { it = list[i]; } }
    if (!it) {
      if (list.length >= MAX_ITEMS) { return { ok: false, reason: 'full' }; }
      if (list.length && list[0].term !== base.term) { return { ok: false, reason: 'term', term: list[0].termLabel || list[0].term }; }
      it = { id: id, kind: base.kind, term: base.term, termLabel: base.termLabel, course: base.course || '', title: base.title || '', section: base.section || '', class_nbr: base.class_nbr || '', asOf: base.asOf || '', draft: base.draft || null, changes: [] };
      list.push(it);
    }
    it.changes = it.changes.filter(function (c) { return c.key !== change.key; });
    it.changes.push(change);
    saveList(list);
    return { ok: true, item: it };
  }
  function failText(res) {
    return res.reason === 'term'
      ? 'Your list is for ' + res.term + '. Send it first, then start a new list for this term.'
      : 'Your list is full (' + MAX_ITEMS + ' items). Send these first, then start a new list.';
  }
  function removeChange(id, key) {
    var list = getList().filter(function (it) {
      if (it.id !== id) { return true; }
      if (key !== undefined) { it.changes = it.changes.filter(function (c) { return c.key !== key; }); }
      return key !== undefined && it.changes.length > 0;
    });
    saveList(list);
  }
  function pendingAll(termCode, nbr, key) {
    var out = [];
    getList().forEach(function (it) {
      if (it.term === termCode && it.class_nbr === nbr && (it.kind === 'modify' || it.kind === 'cancel')) {
        it.changes.forEach(function (c) { if (c.key === key || c.key.indexOf(key + '#') === 0) { out.push({ item: it, change: c }); } });
      }
    });
    return out;
  }

  /* A restored list may point at a term or class that no longer exists; drop those items and say so. */
  var lastDropped = [];
  function takeDropped() { var d = lastDropped; lastDropped = []; return d; }
  function sanitizeList() {
    var list = getList(), dropped = [], first = null;
    var kept = list.filter(function (it) {
      var ti = manifest ? termInfo(it.term) : null;
      if (!ti || ti.state !== 'open') { dropped.push({ item: it, reason: 'its term is no longer open for changes' }); return false; }
      if (first === null) { first = it.term; }
      if (it.term !== first) { dropped.push({ item: it, reason: 'it was for a different term than the rest of your list' }); return false; }
      return true;
    });
    if (dropped.length) { lastDropped = lastDropped.concat(dropped); saveList(kept); }
    return { list: kept };
  }
  function reconcileList() {
    var res = sanitizeList(), want = {};
    res.list.forEach(function (it) { if (it.class_nbr && (it.kind === 'modify' || it.kind === 'cancel')) { want[it.term] = 1; } });
    return Promise.all(Object.keys(want).map(function (code) { return loadTerm(code).catch(function () { return null; }); })).then(function (ts) {
      var by = {};
      ts.forEach(function (t) { if (t) { by[t.code] = t; } });
      var kept = res.list.filter(function (it) {
        var t = by[it.term];
        if ((it.kind === 'modify' || it.kind === 'cancel') && t && !findClass(t, it.class_nbr)) { lastDropped.push({ item: it, reason: 'that class is no longer on the ' + t.label + ' schedule' }); return false; }
        return true;
      });
      if (kept.length !== res.list.length) { saveList(kept); }
      return { list: kept, dropped: takeDropped() };
    });
  }
  function droppedNote(dropped) {
    if (!dropped.length) { return null; }
    return noteBox('We took ' + dropped.length + ' item' + (dropped.length === 1 ? '' : 's') + ' off your list: ' + dropped.map(function (d) { return itemTitle(d.item) + ' (' + d.reason + ')'; }).join('; ') + '.', null, 'status');
  }

  /* ---------- DOM helpers ---------- */
  function h(tag, attrs) {
    var e = document.createElement(tag), i;
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) { return; }
        if (k === 'class') { e.className = v; }
        else if (k === 'text') { e.textContent = v; }
        else if (k === 'value') { e.value = v; }
        else if (k === 'checked') { e.checked = !!v; }
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') { e.addEventListener(k.slice(2), v); }
        else { e.setAttribute(k, v === true ? '' : v); }
      });
    }
    for (i = 2; i < arguments.length; i++) { add(e, arguments[i]); }
    return e;
  }
  function add(e, k) {
    if (k === null || k === undefined || k === false) { return; }
    if (Array.isArray(k)) { k.forEach(function (x) { add(e, x); }); }
    else if (typeof k === 'string' || typeof k === 'number') { e.appendChild(document.createTextNode(String(k))); }
    else { e.appendChild(k); }
  }
  var idn = 0;
  function uid(p) { idn += 1; return p + idn; }
  function announce(msg) {
    var l = document.getElementById('live');
    if (!l) { return; }
    l.textContent = '';
    window.setTimeout(function () { l.textContent = msg; }, 30);
  }
  function btn(text, onclick, cls, extra) {
    var a = { type: 'button', class: 'btn' + (cls ? ' ' + cls : ''), onclick: onclick };
    if (extra) { Object.keys(extra).forEach(function (k) { a[k] = extra[k]; }); }
    return h('button', a, text);
  }
  function link(text, href, cls, extra) {
    var a = { href: href, class: 'btn' + (cls ? ' ' + cls : '') };
    if (extra) { Object.keys(extra).forEach(function (k) { a[k] = extra[k]; }); }
    return h('a', a, text);
  }
  function noteBox(text, kind, role) { return h('p', { class: 'note-box' + (kind ? ' ' + kind : ''), role: role || null }, text); }
  function backBtn() { return link('\u2190 Back to the board', '#/', 'back big'); }
  function go(hash) { window.location.hash = hash; }
  function qs(o) {
    var p = [];
    Object.keys(o).forEach(function (k) { if (o[k] !== undefined && o[k] !== null && o[k] !== '') { p.push(encodeURIComponent(k) + '=' + encodeURIComponent(o[k])); } });
    return p.length ? '?' + p.join('&') : '';
  }

  function typeahead(o) {
    var input = h('input', { type: 'search', id: o.id, autocomplete: 'off', placeholder: o.placeholder || '', role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': o.id + '-list', value: o.value || '', maxlength: 80 });
    var list = h('ul', { id: o.id + '-list', class: 'ta-list', role: 'listbox', hidden: true });
    var opts = [], active = -1;
    function close() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; input.removeAttribute('aria-activedescendant'); }
    function mark() {
      Array.prototype.forEach.call(list.children, function (li, i) { li.setAttribute('aria-selected', i === active ? 'true' : 'false'); });
      if (active >= 0) { input.setAttribute('aria-activedescendant', list.children[active].id); }
    }
    function render() {
      opts = o.getOptions(input.value) || [];
      list.textContent = '';
      opts.forEach(function (op, i) {
        var li = h('li', { role: 'option', id: o.id + '-o' + i, 'aria-selected': 'false' }, h('span', { text: op.label }), op.sub ? h('span', { class: 'sub', text: op.sub }) : null);
        li.addEventListener('mousedown', function (ev) { ev.preventDefault(); pick(op); });
        list.appendChild(li);
      });
      list.hidden = !opts.length;
      input.setAttribute('aria-expanded', opts.length ? 'true' : 'false');
      active = -1;
    }
    function pick(op) { close(); o.onPick(op, input); }
    input.addEventListener('input', render);
    input.addEventListener('focus', function () { if (input.value) { render(); } });
    input.addEventListener('blur', function () { window.setTimeout(close, 120); });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown') { ev.preventDefault(); if (list.hidden) { render(); } active = Math.min(opts.length - 1, active + 1); mark(); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); active = Math.max(0, active - 1); mark(); }
      else if (ev.key === 'Escape') { close(); }
      else if (ev.key === 'Enter') {
        if (active >= 0 && opts[active]) { ev.preventDefault(); pick(opts[active]); }
        else if (o.onSubmit) { ev.preventDefault(); close(); o.onSubmit(input.value); }
      }
    });
    var wrap = h('div', { class: 'ta' }, h('label', { class: 'field', for: o.id, text: o.label }), input, list);
    return { el: wrap, input: input };
  }

  /* ---------- data ---------- */
  var manifest = null, termCache = {};
  function fetchJson(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) { if (!r.ok) { throw new Error(url + ' ' + r.status); } return r.json(); });
  }
  function loadManifest() { return manifest ? Promise.resolve(manifest) : fetchJson('data/manifest.json').then(function (m) { manifest = m; return m; }); }
  function loadTerm(code) {
    if (!termCache[code]) {
      termCache[code] = fetchJson('data/term-' + encodeURIComponent(code) + '.json').then(function (t) {
        t.classes = (t.classes || []).map(normClass);
        t.history = t.history || {}; t.room_week = t.room_week || {}; t.free_index = t.free_index || { rooms: [], busy: {} };
        return t;
      }, function (e) { delete termCache[code]; throw e; });
    }
    return termCache[code];
  }
  function openTerms() { return manifest.terms.filter(function (t) { return t.state === 'open'; }); }
  function pastTerms() { return manifest.terms.filter(function (t) { return t.state !== 'open'; }); }
  function defaultTerm() {
    var d = manifest.terms.filter(function (t) { return t.default; })[0] || openTerms()[0] || manifest.terms[0];
    return d ? d.code : '';
  }
  function termInfo(code) { return manifest.terms.filter(function (t) { return t.code === code; })[0] || null; }
  function termLabel(code) { var t = termInfo(code); return t ? t.label : code; }
  function findClass(t, nbr) { return t.classes.filter(function (c) { return String(c.class_nbr) === String(nbr); })[0] || null; }
  function contactEmail() { return manifest && manifest.contact_email ? manifest.contact_email : ''; }
  function loadProblem() { return noteBox('We could not load that term\'s data. Please check your connection and try again.', 'bad', 'alert'); }

  /* ---------- shell ---------- */
  var main = document.getElementById('main'), token = 0;
  function show(title, nodes, focusId) {
    main.textContent = '';
    add(main, nodes);
    document.title = title + ' \u2013 Corkboard';
    announce('Now showing: ' + title);
    var f = focusId ? document.getElementById(focusId) : main.querySelector('h1');
    if (f) { f.setAttribute('tabindex', '-1'); f.focus(); }
  }
  function parseHash() {
    var raw = window.location.hash.replace(/^#/, '') || '/', q = {}, path = raw, i = raw.indexOf('?');
    if (i >= 0) { path = raw.slice(0, i); new URLSearchParams(raw.slice(i + 1)).forEach(function (v, k) { q[k] = v; }); }
    return { parts: path.split('/').filter(Boolean).map(function (p) { try { return decodeURIComponent(p); } catch (e) { return p; } }), q: q };
  }
  function route() {
    var r = parseHash(), my = ++token;
    window.scrollTo(0, 0);
    loadManifest().then(function () {
      if (my !== token) { return; }
      sanitizeList();
      document.body.classList.toggle('is-home', !r.parts.length);
      paintListBar();
      var screens = { '': screenHome, classes: screenClasses, 'class': screenClass, ask: screenAsk, rooms: screenRooms, free: screenFree, dates: screenDates, help: screenHelp };
      var fn = screens[r.parts[0] || ''] || screenHome;
      return fn(r, function () { return my === token; });
    }).catch(function (e) {
      if (my !== token) { return; }
      if (window.console && console.warn) { console.warn(e); }
      show('Problem', [backBtn(), h('h1', { text: 'The board could not load' }), noteBox('Something went wrong while loading the schedule. Please refresh the page. If it keeps happening, tell Ryan.', 'bad', 'alert')]);
    });
  }

  function paintListBar() {
    var el = document.getElementById('listbar');
    if (!el) { return; }
    var n = getList().length, hash = window.location.hash;
    el.textContent = '';
    el.hidden = !n || /step=(list|review)|mode=/.test(hash);
    document.body.classList.toggle('has-listbar', !el.hidden);
    if (!el.hidden) {
      el.appendChild(h('strong', { text: 'Your list: ' + n + ' item' + (n === 1 ? '' : 's') }));
      el.appendChild(link('Review and send', '#/ask?step=list', 'primary'));
    }
  }

  function termTabs(selected, hrefFor, openOnly) {
    var tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': 'Choose a term' });
    openTerms().forEach(function (t) {
      tabs.appendChild(link(t.label, hrefFor(t.code), 'big', { 'aria-current': t.code === selected ? 'true' : null }));
    });
    var past = pastTerms();
    if (past.length && !openOnly) {
      var sel = h('select', { id: 'past-terms', 'aria-label': 'Past terms' }, h('option', { value: '', text: 'Past terms \u25BE' }));
      past.forEach(function (t) { sel.appendChild(h('option', { value: t.code, text: t.label, selected: t.code === selected })); });
      if (past.some(function (t) { return t.code === selected; })) { sel.classList.add('cur'); }
      sel.addEventListener('change', function () { if (sel.value) { go(hrefFor(sel.value)); } });
      tabs.appendChild(sel);
    }
    return tabs;
  }

  /* ---------- classes (search + cards) ---------- */
  function instructorMatches(text) {
    var toks = String(text).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    if (!toks.length) { return []; }
    return manifest.instructors.filter(function (n) {
      var nn = norm(n);
      return toks.every(function (t) { return nn.indexOf(t) >= 0; });
    });
  }
  function classMatches(classes, text) {
    var n = norm(text);
    if (!n) { return []; }
    return classes.filter(function (c) { return norm(c.course + c.title).indexOf(n) >= 0 || String(c.class_nbr) === text.trim(); });
  }
  function pinned() { return store.get('cork.pin') || ''; }
  function badge(c) { var s = statusInfo(c); return h('span', { class: 'badge ' + s.cls, text: s.text }); }
  function fillBar(c) {
    var pct = c.cap ? Math.min(100, Math.round(100 * c.enrolled / c.cap)) : 0, bar = h('span');
    bar.style.width = pct + '%';
    return h('span', { class: 'fill' + (c.cap && c.enrolled >= c.cap ? ' full' : ''), role: 'img', 'aria-label': pct + ' percent full' }, bar);
  }
  function historyList(t, c) {
    var ev = (t.history[c.class_nbr] || []).slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    if (!ev.length) { return h('p', { class: 'muted', text: 'No changes recorded since May 2026.' }); }
    return h('ul', { class: 'timeline' }, ev.map(function (e) { return h('li', null, h('span', { class: 'when', text: fmtDate(e.date) }), e.text); }));
  }
  function downloadIcs(c, termCode, noteEl) {
    var r = buildIcs(c, termCode, new Date());
    if (!r.any) { noteEl.textContent = 'This class has no set meeting times, so there is nothing to add to a calendar.'; return; }
    var a = h('a', { href: URL.createObjectURL(new Blob([r.text], { type: 'text/calendar' })), download: norm(c.course) + '-' + c.section + '.ics' });
    document.body.appendChild(a); a.click(); a.remove();
    noteEl.textContent = r.approx ? 'Calendar file saved. The first week is approximate because the exact term dates are not published here. Please check the dates after you open it.' : 'Calendar file saved. Open it to add the class to your calendar.';
    announce(noteEl.textContent);
  }
  function classHref(termCode, nbr) { return '#/class/' + encodeURIComponent(termCode) + '/' + encodeURIComponent(nbr); }
  function classCard(c, t, who) {
    var isOpen = termInfo(t.code) && termInfo(t.code).state === 'open';
    var hist = h('div', { hidden: true }), note = h('p', { class: 'muted', role: 'status' }), hb;
    var others = who ? instNames(c).filter(function (n) { return n !== who; }) : instNames(c);
    hb = btn('See history', function () {
      var open = hist.hidden;
      hist.hidden = !open; hb.setAttribute('aria-expanded', open ? 'true' : 'false'); hb.textContent = open ? 'Hide history' : 'See history';
      if (open && !hist.firstChild) { hist.appendChild(historyList(t, c)); }
    }, null, { 'aria-expanded': 'false' });
    return h('li', { class: 'paper card s-schedule' }, h('span', { class: 'glue' }),
      h('h3', null, h('a', { href: classHref(t.code, c.class_nbr), text: c.course }), ' ', badge(c)),
      h('p', { class: 'title', text: c.title }),
      h('ul', { class: 'chips' }, h('li', { text: 'Section ' + c.section }), h('li', { text: 'Class number ' + c.class_nbr }), c.component ? h('li', { text: c.component }) : null),
      h('p', { class: 'meet' }, h('strong', { text: meetingsText(c) }), h('br'), 'Room: ' + roomsText(c)),
      h('p', { class: 'meet' }, c.enrolled + ' of ' + c.cap + ' seats filled', fillBar(c)),
      others.length ? h('p', { class: 'meet', text: (who ? 'Taught with: ' : 'Taught by: ') + others.map(displayName).join(', ') }) : null,
      c.combined_with.length ? h('p', { class: 'meet', text: 'Shared with: ' + c.combined_with.join(', ') }) : null,
      h('div', { class: 'actions' }, hb,
        isOpen ? link('Change this class', classHref(t.code, c.class_nbr)) : null,
        isOpen ? btn('Add to calendar', function () { downloadIcs(c, t.code, note); }) : null),
      note, hist);
  }
  function searchBox(id, value) {
    return typeahead({
      id: id, label: 'Look up classes: type a name or a course like K322', value: value || '', placeholder: 'For example: Hartwell, or K322',
      getOptions: function (v) { return searchOptions(v); },
      onPick: function (op) { go('#/classes' + qs({ who: op.value })); },
      onSubmit: function (v) { if (v.trim()) { go('#/classes' + qs({ who: v.trim() })); } }
    });
  }
  var courseIndex = [];
  function buildCourseIndex() {
    return Promise.all(openTerms().map(function (t) { return loadTerm(t.code).catch(function () { return null; }); })).then(function (ts) {
      var seen = {};
      courseIndex = [];
      ts.forEach(function (t) { if (t) { t.classes.forEach(function (c) { if (!seen[c.course]) { seen[c.course] = 1; courseIndex.push({ course: c.course, title: c.title }); } }); } });
    });
  }
  function searchOptions(v) {
    var n = norm(v), out = [];
    if (!n) { return out; }
    instructorMatches(v).slice(0, 5).forEach(function (name) { out.push({ label: displayName(name), sub: 'Person: see their classes', value: name }); });
    courseIndex.filter(function (c) { return norm(c.course + c.title).indexOf(n) >= 0; }).slice(0, 5).forEach(function (c) { out.push({ label: c.course + ' ' + c.title, sub: 'Course: see all sections', value: c.course }); });
    return out;
  }

  function stripForPin(name, t) {
    var mine = t.classes.filter(function (c) { return instNames(c).indexOf(name) >= 0; });
    var sec = h('section', { class: 'strip', 'aria-labelledby': 'strip-h' }, h('h2', { id: 'strip-h', text: 'Your classes this term (' + t.label + ')' }));
    if (!mine.length) { sec.appendChild(h('p', { class: 'muted', text: 'No classes are listed for you in ' + t.label + '.' })); }
    else {
      sec.appendChild(h('ul', { class: 'strip-list' }, mine.map(function (c) {
        return h('li', { class: 'mini' }, h('a', { href: classHref(t.code, c.class_nbr), text: c.course + ' section ' + c.section }), h('br'), meetingsText(c), h('br'), 'Room: ' + roomsText(c));
      })));
    }
    sec.appendChild(link('See all my classes', '#/classes' + qs({ who: name })));
    return sec;
  }

  function screenHome(r, live) {
    var pin = pinned(), count = getList().length;
    var sb = searchBox('home-search');
    var tiles = [
      ['s-schedule', '\uD83D\uDD0D', 'Look up classes', 'See anyone\'s classes, in any term.', '#/classes'],
      ['s-requests', '\u270D\uFE0F', 'Ask for a change', 'Change a room, time, cap, instructor and more.', '#/ask'],
      ['s-rooms', '\uD83D\uDCC5', 'Book a room', 'See the department rooms and ask for a time.', '#/rooms'],
      ['s-free', '\uD83C\uDFEB', 'Find a free room', 'Search campus for an open room.', '#/free'],
      (manifest.key_dates || []).length ? ['s-people', '\uD83D\uDCCC', 'Key dates', 'Deadlines and term dates.', '#/dates'] : null,
      ['s-admin', '\u2753', 'Help & contact Ryan', 'Plain answers, and a way to reach Ryan.', '#/help']
    ].filter(Boolean).map(function (t) {
      return h('a', { class: 'tile ' + t[0], href: t[4] }, h('span', { class: 'glue' }), h('span', { class: 'icon', 'aria-hidden': 'true', text: t[1] }), h('h2', { text: t[2] }), h('p', { text: t[3] }));
    });
    var strip = h('div', { id: 'strip' });
    show('Corkboard', [
      h('div', { class: 'home-head' }, h('h1', { id: 'page-h', text: 'Corkboard: Biology scheduling' }), h('p', { class: 'muted', text: 'Updated ' + fmtStamp(manifest.generated_at) })),
      h('div', { class: 'note s-requests search-note' }, h('span', { class: 'glue' }), sb.el),
      count ? h('div', { class: 'note s-requests reminder' }, h('span', { class: 'glue' }), h('p', null, h('strong', { text: 'You have ' + count + ' change' + (count === 1 ? '' : 's') + ' not sent yet. ' }), h('a', { href: '#/ask?step=list', text: 'Review and send' }))) : null,
      droppedNote(takeDropped()),
      strip,
      h('div', { class: 'tile-grid tilt' }, tiles)
    ], 'page-h');
    buildCourseIndex();
    if (pin) {
      return loadTerm(defaultTerm()).then(function (t) { if (live()) { strip.appendChild(stripForPin(pin, t)); } }, function () { /* the strip is optional */ });
    }
  }

  function screenClasses(r, live) {
    var who = (r.q.who || '').trim(), code = r.q.term || defaultTerm();
    if (!termInfo(code)) { code = defaultTerm(); }
    var href = function (c) { return '#/classes' + qs({ who: who, term: c }); };
    return loadTerm(code).then(function (t) {
      if (!live()) { return; }
      var kids = [backBtn()], title = 'Look up classes', people = [], mode = 'none';
      var sb = searchBox('cls-search', who);
      if (who) {
        people = /\d/.test(who) ? [] : instructorMatches(who);
        if (people.length) { mode = people.length === 1 ? 'person' : 'many'; } else if (classMatches(t.classes, who).length) { mode = 'course'; }
      }
      var person = mode === 'person' ? people[0] : '';
      if (mode === 'person') { title = 'Classes for ' + displayName(person); }
      else if (mode === 'course') { title = 'Sections matching ' + who; }
      else if (mode === 'many') { title = 'Who did you mean?'; }
      else if (who) { title = 'No match for ' + who; }
      kids.push(h('h1', { id: 'page-h', text: title }));
      kids.push(h('div', { class: 'print-head', text: title + ' \u2013 ' + t.label }));
      kids.push(h('div', { class: 'no-print' }, sb.el));
      if (who) { kids.push(termTabs(code, href)); kids.push(pastBanner(t)); }
      if (!who) { kids.push(noteBox('Type a name or a course above to see classes.')); }
      else if (mode === 'many') {
        kids.push(h('ul', { class: 'picklist' }, people.map(function (n) { return h('li', null, link(displayName(n), '#/classes' + qs({ who: n, term: code }))); })));
      } else if (mode === 'none') {
        kids.push(noteBox('We could not find "' + who + '" in ' + t.label + '. Try just a last name, or a course such as K322, or try another term above.'));
      } else {
        var list = mode === 'person' ? t.classes.filter(function (c) { return instNames(c).indexOf(person) >= 0; }) : classMatches(t.classes, who);
        if (mode === 'person') {
          var isMe = pinned() === person;
          var pinBtn = btn(isMe ? '\u2605 This is me (tap to undo)' : '\u2606 This is me', function () {
            if (pinned() === person) { store.del('cork.pin'); } else { store.set('cork.pin', person); }
            isMe = pinned() === person;
            pinBtn.setAttribute('aria-pressed', isMe ? 'true' : 'false');
            pinBtn.textContent = isMe ? '\u2605 This is me (tap to undo)' : '\u2606 This is me';
            announce(isMe ? 'Saved on this device. Your classes will show first on the home page.' : 'Removed.');
          }, null, { 'aria-pressed': isMe ? 'true' : 'false' });
          kids.push(h('div', { class: 'person-bar' }, pinBtn, btn('Print my schedule', function () { window.print(); })));
        }
        if (!list.length) { kids.push(noteBox('No classes are listed for ' + (mode === 'person' ? displayName(person) : who) + ' in ' + t.label + '. Try another term above.')); }
        else { kids.push(h('ul', { class: 'cards tilt' }, list.map(function (c) { return classCard(c, t, mode === 'person' ? person : ''); }))); }
      }
      show(title, kids, 'page-h');
      buildCourseIndex();
    }, function () { if (live()) { show('Problem', [backBtn(), loadProblem()]); } });
  }

  /* ---------- form toolkit ---------- */
  function fld(label, control, hint, id) {
    return h('div', { class: 'field-wrap' }, h('label', { class: 'field', for: id, text: label }), control, hint ? h('p', { class: 'hint', text: hint }) : null);
  }
  function grp(legend, control, hint) {
    return h('fieldset', null, h('legend', { text: legend }), control, hint ? h('p', { class: 'hint', text: hint }) : null);
  }
  function daysPicker(sel) {
    var on = {}, el = h('div', { class: 'days', role: 'group', 'aria-label': 'Days of the week' });
    dayList(sel.join('')).forEach(function (d) { on[d] = true; });
    DAYS.forEach(function (d) {
      var b = btn(d[1], function () { on[d[0]] = !on[d[0]]; b.setAttribute('aria-pressed', on[d[0]] ? 'true' : 'false'); }, null, { 'aria-pressed': on[d[0]] ? 'true' : 'false', 'aria-label': d[2] });
      el.appendChild(b);
    });
    return { el: el, get: function () { return DAYS.filter(function (d) { return on[d[0]]; }).map(function (d) { return d[0]; }); } };
  }
  function choices(opts, selected, col, onChange) {
    var cur = selected, el = h('div', { class: 'opt-grid' + (col ? ' col' : ''), role: 'group' }), bs = [];
    function paint() { bs.forEach(function (b, i) { b.setAttribute('aria-pressed', opts[i].value === cur ? 'true' : 'false'); }); }
    opts.forEach(function (o) {
      var b = btn(o.label, function () { cur = o.value; paint(); if (onChange) { onChange(cur); } });
      bs.push(b); el.appendChild(b);
    });
    paint();
    return { el: el, get: function () { return cur; }, set: function (v) { cur = v; paint(); } };
  }
  function stepper(id, value, min, max) {
    var input = h('input', { type: 'number', id: id, min: min, max: max, value: value === '' || value === null ? '' : String(value), inputmode: 'numeric' });
    function bump(n) { var v = parseInt(input.value, 10); if (isNaN(v)) { v = 0; } input.value = String(Math.max(min, Math.min(max, v + n))); }
    return { el: h('div', { class: 'stepper' }, btn('\u2212', function () { bump(-1); }, null, { 'aria-label': 'One less' }), input, btn('+', function () { bump(1); }, null, { 'aria-label': 'One more' })), input: input };
  }
  function textIn(id, value, max, type) { return h('input', { type: type || 'text', id: id, value: value || '', maxlength: max || 80 }); }
  function selectIn(id, opts, value) {
    var s = h('select', { id: id });
    opts.forEach(function (o) { s.appendChild(h('option', { value: o.value, text: o.label, selected: o.value === value })); });
    return s;
  }
  function fullDays(codes) { return codes.map(function (c) { return dayLabel(c, 2); }).join(', '); }

  /* ---------- class detail page ---------- */
  function viewMode() { return store.get('cork.view') === 'advanced' ? 'advanced' : 'simple'; }
  function consentNow(c) {
    var ci = consentInfo(c.sis.consent);
    return ci ? ci.plain : listed(c.sis.consent);
  }
  function rowDefs(c, t, view) {
    var s = c.sis, mi = modeInfo(s.instruction_mode), st = statusInfo(c), ci = consentInfo(s.consent);
    var simple = [
      { key: 'meeting', label: 'Days and times', sis: 'Meeting pattern', now: c.meetings.length ? meetingsText(c) : 'Not listed', editor: 'meeting' },
      { key: 'room', label: 'Room', sis: 'Facility', now: c.meetings.some(function (m) { return m.room; }) ? roomsText(c) : 'Not listed', editor: 'room' },
      { key: 'instructor', label: 'Instructor(s)', sis: 'Instructor', now: c.instructors.length ? c.instructors.map(function (i) { return displayName(i.name); }).join(', ') : 'Not listed', editor: 'instructor' },
      { key: 'cap', label: 'Enrollment cap', sis: 'Enrollment capacity', now: c.cap + ' seats, ' + c.enrolled + ' enrolled', editor: 'cap' },
      { key: 'mode', label: 'In person or online', sis: 'Instruction mode', now: mi ? mi.plain + ' (' + mi.code + ')' : listed(s.instruction_mode), editor: 'mode' },
      { key: 'status', label: 'Status', sis: 'Class status', now: st.text, editor: 'status', why: 'Open means students can enroll. Stop enrollment closes it to new students. Cancel removes the class.' },
      { key: 'notes', label: 'Class notes', sis: 'Class notes', now: listed(s.notes), editor: 'notes' }
    ];
    if (view !== 'advanced') { return [{ id: 'g-sched', title: '', rows: simple }]; }
    var roleRows = c.instructors.map(function (i) {
      return { key: 'role:' + i.name, label: 'Role: ' + displayName(i.name), sis: 'Instructor role', now: roleText(i.role), editor: 'role', who: i.name, cur: i.role };
    });
    roleRows.push({ key: 'coteacher', label: 'Add or remove a co-teacher', sis: 'Instructor', now: c.instructors.length > 1 ? 'Teaching with ' + (c.instructors.length - 1) + ' other' + (c.instructors.length > 2 ? 's' : '') : 'No co-teacher listed', editor: 'instructor', co: true });
    function tx(key, label, sis, now, why, type, disp) { return { key: key, label: label, sis: sis, now: disp ? disp : type === 'date' && now ? fmtDate(now) : listed(now), why: why, editor: 'text', type: type || 'text', cur: val(now) }; }
    return [
      { id: 'g-sched', title: 'Schedule', rows: simple },
      {
        id: 'g-enroll', title: 'Enrollment controls', rows: [
          { key: 'consent', label: 'Consent', sis: 'Consent', now: consentNow(c), why: ci ? ci.why : 'Who must give permission before a student can enroll.', editor: 'consent' },
          tx('waitcap', 'Wait list cap', 'Wait list capacity', s.wait_cap, 'How many students may wait for a seat if the class is full.', 'number'),
          { key: 'combined', label: 'Combined or reserved sections', sis: 'Combined sections', now: c.combined_with.length ? c.combined_with.join(', ') : 'None listed', why: 'Sections that share one room and one teacher.', editor: 'text', type: 'text', cur: c.combined_with.join(', ') }
        ]
      },
      {
        id: 'g-ident', title: 'Section identity', rows: [
          tx('number', 'Class number', 'Class Nbr', c.class_nbr, 'The 4 or 5 digit number students use to enroll.'),
          tx('section', 'Section', 'Class Section', c.section, 'The section number, such as 0001.'),
          tx('component', 'Component', 'Component', c.component, 'Lecture, lab, seminar and so on.', 'text', plainCode(COMPONENT_WORDS, c.component)),
          tx('session', 'Session', 'Session', s.session, 'The part of the term the class runs in.'),
          tx('start', 'First meeting date', 'Meeting start date', s.start_date, 'The day the class begins.', 'date'),
          tx('end', 'Last meeting date', 'Meeting end date', s.end_date, 'The day the class ends.', 'date')
        ]
      },
      { id: 'g-people', title: 'Instructor roles', rows: roleRows },
      {
        id: 'g-academic', title: 'Academic setup', rows: [
          tx('topic', 'Topic title', 'Course topic', s.topic, 'The title shown for special-topics courses.'),
          tx('grading', 'Grading basis', 'Grading basis', s.grading_basis, 'How the class is graded.', 'text', s.grading_basis ? plainCode(GRADING, s.grading_basis) : ''),
          tx('credits', 'Credit hours', 'Units', s.credits, 'How many credit hours the class carries.', 'number', s.credits ? String(parseFloat(s.credits)) : ''),
          tx('gcomp', 'Graded component', 'Graded component', s.graded_component, 'Which part of the class carries the grade.', 'text', s.graded_component ? plainCode(COMPONENT_WORDS, s.graded_component) : '')
        ]
      }
    ];
  }

  function baseFor(c, t, kind) {
    return { kind: kind, term: t.code, termLabel: t.label, course: c.course, title: c.title, section: c.section, class_nbr: String(c.class_nbr), asOf: t.sis_as_of || '' };
  }
  function otherChange(row, nw, old) {
    return { key: row.key, label: row.label, old: old, new: nw, f: pair(OTHER, row.label + ': ' + nw + (old ? ' (now: ' + old + ')' : '')), w: old ? pair(OTHER, row.label + ': ' + old) : {} };
  }
  function pair(k, v) { var o = {}; o[k] = v; return o; }

  function buildEditor(row, c, t, done) {
    var err = h('p', { class: 'error', role: 'alert', hidden: true });
    var body = [], collect, p = uid('ed');
    function fail(m) { err.textContent = m; err.hidden = false; announce(m); return null; }
    var meetIdx = null;
    function meetPick() {
      if (c.meetings.length < 2) { return null; }
      var sel = selectIn(p + '-m', c.meetings.map(function (m, i) { return { value: String(i), label: meetingText(m) + (m.room ? ' in ' + m.room : '') }; }), '0');
      meetIdx = sel;
      return fld('Which meeting are you changing?', sel, null, p + '-m');
    }
    function curMeet() { return c.meetings[meetIdx ? +meetIdx.value : 0] || {}; }
    var st = statusInfo(c);

    if (row.editor === 'meeting') {
      var mp = meetPick(), m0 = c.meetings[0] || {}, dp = daysPicker(dayList(m0.days)), s1 = textIn(p + '-s', m0.start || '', 5, 'time'), e1 = textIn(p + '-e', m0.end || '', 5, 'time');
      body = [mp, grp('Which days?', dp.el, 'Tap each day the class meets.'), fld('Start time', s1, null, p + '-s'), fld('End time', e1, null, p + '-e')];
      collect = function () {
        var m = curMeet(), days = dp.get(), a = toMin(s1.value), b = toMin(e1.value);
        if (!days.length) { return fail('Please tap at least one day.'); }
        if (a === null || b === null) { return fail('Please pick a start time and an end time.'); }
        if (b <= a) { return fail('The end time must be after the start time.'); }
        var f = { '[M] New meeting days': fullDays(days), '[M] New start time': fmtTime(a), '[M] New end time': fmtTime(b) };
        var od = dayList(m.days), w = {};
        if (od.length) { w = { '[M] New meeting days': fullDays(od), '[M] New start time': fmtTime(m.start), '[M] New end time': fmtTime(m.end) }; }
        return { kind: 'modify', change: { key: 'meeting', label: 'Days and times', old: od.length ? meetingText(m) : '', new: meetingText({ days: days.join(''), start: minToHM(a), end: minToHM(b) }), f: f, w: w } };
      };
    } else if (row.editor === 'room') {
      var mp2 = meetPick(), rin = textIn(p + '-r', (c.meetings[0] || {}).room || '', 30);
      body = [mp2, fld('Room you would like', rin, 'For example JH 124. Leave a note in "Other" if you do not mind which room.', p + '-r')];
      collect = function () {
        var nw = rin.value.trim(), old = val(curMeet().room);
        if (!nw) { return fail('Please type the room you would like.'); }
        return { kind: 'modify', change: { key: 'room', label: 'Room', old: old, new: nw, f: pair('[M] REQUESTED NEW ROOM', nw), w: old ? pair('[M] REQUESTED NEW ROOM', old) : {} } };
      };
    } else if (row.editor === 'cap') {
      var sp = stepper(p + '-c', c.cap, 0, 999);
      body = [fld('New enrollment cap (number of seats)', sp.el, 'There are ' + c.enrolled + ' students enrolled now.', p + '-c')];
      collect = function () {
        var n = parseInt(sp.input.value, 10);
        if (isNaN(n) || n < 0) { return fail('Please enter a number of seats.'); }
        return { kind: 'modify', change: { key: 'cap', label: 'Enrollment cap', old: String(c.cap), new: String(n), f: pair('[M] New enrollment cap', String(n)), w: pair('[M] New enrollment cap', String(c.cap)) } };
      };
    } else if (row.editor === 'consent') {
      var cur = consentInfo(c.sis.consent), ch = choices(CONSENT.map(function (o) { return { value: o.form, label: o.plain }; }), cur ? cur.form : '', true);
      body = [grp('Who must approve enrollment?', ch.el)];
      collect = function () {
        if (!ch.get()) { return fail('Please choose one.'); }
        var old = cur ? cur.form : val(c.sis.consent);
        return { kind: 'modify', change: { key: 'consent', label: 'Consent', old: old, new: ch.get(), f: pair('[M] Consent: who must approve enrollment?', ch.get()), w: old ? pair('[M] Consent: who must approve enrollment?', old) : {} } };
      };
    } else if (row.editor === 'mode') {
      var mi = modeInfo(c.sis.instruction_mode), mc = choices(MODES.map(function (o) { return { value: o.form, label: o.plain + ' (' + o.code + ')' }; }), mi ? mi.form : '', true);
      body = [grp('How is the class taught?', mc.el)];
      collect = function () {
        if (!mc.get()) { return fail('Please choose one.'); }
        var old = mi ? mi.form : val(c.sis.instruction_mode);
        return { kind: 'modify', change: { key: 'mode', label: 'Instruction mode', old: old ? (mi ? mi.plain : old) : '', new: modeInfo(mc.get()).plain, f: pair('[M] New instruction mode', mc.get()), w: old ? pair('[M] New instruction mode', old) : {} } };
      };
    } else if (row.editor === 'notes') {
      var ta = h('textarea', { id: p + '-n', maxlength: 100 }, '');
      ta.value = val(c.sis.notes);
      body = [fld('Class notes (students may see these)', ta, 'Up to 100 characters.', p + '-n')];
      collect = function () {
        var nw = ta.value.trim(), old = val(c.sis.notes);
        if (!nw) { return fail('Please type the note you would like.'); }
        return { kind: 'modify', change: { key: 'notes', label: 'Class notes', old: old, new: nw, f: pair('[M] New class notes', nw), w: old ? pair('[M] New class notes', old) : {} } };
      };
    } else if (row.editor === 'status') {
      var sc = choices([{ value: 'active', label: 'Open it (Active)' }, { value: 'tentative', label: 'Mark tentative' }, { value: 'stop', label: 'Stop enrollment' }, { value: 'cancel', label: 'Cancel the whole class' }], '', true, sync);
      var ok = h('input', { type: 'checkbox', id: p + '-ok' }), why = h('textarea', { id: p + '-why', maxlength: 100 });
      var warnP = h('p'), warn = h('div', { class: 'warnbox', hidden: true }, warnP, h('label', { for: p + '-ok' }, ok, 'Yes, I am sure'));
      var whyWrap = h('div', { hidden: true }, fld('Why is the class being cancelled?', why, 'A short reason, up to 100 characters.', p + '-why'));
      body = [grp('What should the status be?', sc.el), whyWrap, warn];
      collect = function () {
        var v = sc.get(), old = st.form;
        if (!v) { return fail('Please choose one.'); }
        if ((v === 'stop' || v === 'cancel') && !ok.checked) { return fail('Please tick "Yes, I am sure" to continue.'); }
        var w = old ? pair('[M] New class status', old) : {};
        if (v === 'cancel' && !why.value.trim()) { return fail('Please give a short reason for cancelling.'); }
        if (v === 'active' || v === 'tentative') {
          var form = v === 'active' ? 'Active' : 'Tentative';
          return { kind: 'modify', clearStatus: true, change: { key: 'status', label: 'Status', old: st.text, new: v === 'active' ? 'Open' : 'Tentative', f: pair('[M] New class status', form), w: w } };
        }
        if (v === 'stop') { return { kind: 'cancel', clearStatus: true, change: { key: 'status', label: 'Status', old: st.text, new: 'Stop enrollment', f: pair('[M] New class status', 'Stop Enrollment'), w: w } }; }
        return { kind: 'cancel', clearStatus: true, change: { key: 'status', label: 'Status', old: st.text, new: 'Cancel the whole class', f: { '[C] Reason for cancelling': why.value.trim(), '[C] Acknowledgement': CANCEL_ACK, '[M] New class status': 'Stop Enrollment' }, w: w } };
      };
    } else if (row.editor === 'instructor') {
      var names = instNames(c), acts = row.co ? ['Add', 'Remove'] : ['Replace', 'Add', 'Remove'];
      if (!names.length) { acts = ['Add']; }
      var ac = choices(acts.map(function (a) { return { value: a, label: a === 'Replace' ? 'Replace an instructor' : a === 'Add' ? 'Add an instructor' : 'Remove an instructor' }; }), acts[0], false, sync);
      var who = selectIn(p + '-w', names.map(function (n) { return { value: n, label: displayName(n) }; }), names[0]);
      var nm = textIn(p + '-nm', '', 60), rl = selectIn(p + '-rl', ROLES.map(function (r) { return { value: r.form, label: r.plain }; }), ROLES[row.co ? 1 : 0].form);
      var whoW = fld('Which instructor?', who, null, p + '-w'), nmW = fld('New instructor\'s name', nm, 'Last name, first name works best.', p + '-nm'), rlW = fld('Their role', rl, null, p + '-rl');
      body = [grp('What do you want to do?', ac.el), whoW, nmW, rlW];
      collect = function () {
        var a = ac.get(), nn = nm.value.trim(), f = { '[M] Instructor change action': a }, w = {}, txt;
        if (a !== 'Add' && !names.length) { return fail('No instructor is listed to ' + a.toLowerCase() + '.'); }
        if (a !== 'Remove' && !nn) { return fail('Please type the instructor\'s name.'); }
        if (a === 'Remove') { f['[M] Instructor name'] = who.value; txt = 'Remove ' + displayName(who.value); }
        else { f['[M] Instructor name'] = nn; f['[M] Instructor role'] = rl.value; txt = (a === 'Replace' ? 'Replace ' + displayName(who.value) + ' with ' : 'Add ') + nn + ' (' + roleText(rl.value) + ')'; }
        if (a === 'Add') { if (names.length) { w['[M] Instructor name'] = names.join('; '); } } else { w['[M] Instructor name'] = who.value; }
        return { kind: 'modify', unique: true, change: { key: row.key + '#' + Date.now(), label: 'Instructor', noOld: true, new: txt, f: f, w: w } };
      };
    } else if (row.editor === 'role') {
      var rs = selectIn(p + '-r', ROLES.map(function (r) { return { value: r.form, label: r.plain }; }), (roleInfo(row.cur) || ROLES[0]).form);
      body = [fld('Role for ' + displayName(row.who), rs, null, p + '-r')];
      collect = function () {
        var nw = roleInfo(rs.value).plain, old = row.cur ? roleText(row.cur) : '';
        return { kind: 'modify', change: otherChange(row, nw, old) };
      };
    } else {
      var inp = row.type === 'number' ? stepper(p + '-t', row.cur === '' ? '' : row.cur, 0, 9999) : null;
      var tin = inp ? inp.input : textIn(p + '-t', row.cur, row.type === 'date' ? 10 : 80, row.type === 'date' ? 'date' : 'text');
      body = [fld('New value', inp ? inp.el : tin, row.cur ? null : 'This is not listed yet. Tell us what it should be.', p + '-t')];
      collect = function () {
        var nw = tin.value.trim();
        if (!nw) { return fail('Please enter the new value.'); }
        return { kind: 'modify', change: otherChange(row, row.type === 'date' ? fmtDate(nw) : nw, row.type === 'date' && row.cur ? fmtDate(row.cur) : row.cur) };
      };
    }
    function sync() {
      if (row.editor === 'status') {
        var v = sc.get(), risky = v === 'stop' || v === 'cancel';
        warn.hidden = !risky; whyWrap.hidden = v !== 'cancel';
        warnP.textContent = v === 'cancel'
          ? 'Are you sure? Cancelling a class cannot be undone, and it will not come back on its own next term.'
          : 'Are you sure? Stopping enrollment closes the class to new students. It is hard to undo once it is saved.';
      } else if (row.editor === 'instructor') {
        var a = ac.get();
        whoW.hidden = a === 'Add'; nmW.hidden = a === 'Remove'; rlW.hidden = a === 'Remove';
      }
    }
    sync();
    var wrap = h('div', { class: 'editor', role: 'group', 'aria-label': 'Change: ' + row.label }, h('h4', { text: 'Change: ' + row.label }), err, body,
      h('div', { class: 'row' }, btn('Save change', function () {
        err.hidden = true;
        var got = collect();
        if (!got) { return; }
        var snapshot = store.get('cork.list') || '[]', base = baseFor(c, t, got.kind);
        if (got.clearStatus) {
          removeChange('modify|' + t.code + '|' + c.class_nbr, 'status');
          removeChange('cancel|' + t.code + '|' + c.class_nbr, 'status');
        }
        if (got.unique) { base.id = 'modify|' + t.code + '|' + c.class_nbr + '|' + got.change.key; }
        var res = upsertChange(base, got.change);
        if (!res.ok) { store.set('cork.list', snapshot); paintListBar(); fail(failText(res)); return; }
        done(true, 'Added to your list: ' + changeText(got.change, '\u2192'));
      }, 'primary'), btn('Cancel', function () { done(false); })));
    return wrap;
  }

  function rowEl(row, c, t, onChange, canChange) {
    var li = h('li', { class: 'paper drow s-schedule' }), open = false;
    function paint() {
      li.textContent = '';
      var pend = pendingAll(t.code, String(c.class_nbr), row.key);
      var cb = canChange ? btn(pend.length && row.editor !== 'instructor' ? 'Edit change' : 'Change', function () { open = !open; paint(); if (open) { var f = li.querySelector('.editor input,.editor select,.editor textarea,.editor button'); if (f) { f.focus(); } } }, null, { 'aria-expanded': open ? 'true' : 'false', 'aria-label': (pend.length ? 'Edit change to ' : 'Change ') + row.label }) : null;
      li.appendChild(h('div', { class: 'rh' }, h('div', { class: 'rmain' }, h('span', { class: 'rl', text: row.label }),
        h('p', { class: 'now' }, h('span', { class: 'lbl', text: 'Now: ' }), row.now),
        h('p', { class: 'why', text: '\u24D8 ' + (row.why ? row.why + ' ' : '') + 'Registrar name: ' + row.sis + '.' })), h('div', { class: 'rbtn' }, cb)));
      pend.forEach(function (pd) {
        li.appendChild(h('p', { class: 'pending' }, 'On your list: ' + changeText(pd.change, '\u2192') + ' ',
          btn('Remove', function () { removeChange(pd.item.id, pd.change.key); announce('Removed from your list.'); paint(); onChange(); }, null, { 'aria-label': 'Remove ' + row.label + ' change from my list' })));
      });
      if (open) {
        li.appendChild(buildEditor(row, c, t, function (saved, msg) {
          open = false; paint(); onChange();
          if (saved) { announce(msg); }
          var again = li.querySelector('.rh .btn'); if (again) { again.focus(); }
        }));
      }
    }
    paint();
    return li;
  }

  function roomConflict(entries, days, a, b) {
    var hit = '';
    entries.forEach(function (e) {
      var es = toMin(e.start), ee = toMin(e.end);
      if (!hit && es !== null && ee !== null && es < b && ee > a && days.some(function (d) { return dayList(e.days).indexOf(d) >= 0; })) { hit = e.label || 'Reserved'; }
    });
    return hit;
  }
  function stepbar(n) {
    var names = ['Pick the class', 'Make your changes', 'Send'];
    return h('ol', { class: 'stepbar no-print', 'aria-label': 'Steps' }, names.map(function (x, i) { return h('li', { 'aria-current': i + 1 === n ? 'step' : null, text: (i + 1) + '. ' + x }); }));
  }
  function pastBanner(t) {
    return termInfo(t.code) && termInfo(t.code).state !== 'open' ? noteBox('This term is over. Changes can\'t be requested.', null, 'status') : null;
  }
  function staleNote(t) {
    var d = daysSince(t.sis_as_of, new Date());
    return d !== null && d > 21 ? noteBox('Last checked with the Registrar: ' + fmtDate(t.sis_as_of) + ' (' + d + ' days ago). Some details may be out of date.', null, 'status') : null;
  }

  function screenClass(r, live) {
    var code = r.parts[1], nbr = r.parts[2];
    if (!termInfo(code)) { show('Not found', [backBtn(), h('h1', { id: 'page-h', text: 'We could not find that class' })], 'page-h'); return; }
    return loadTerm(code).then(function (t) {
      if (!live()) { return; }
      var c = findClass(t, nbr), isOpen = termInfo(code).state === 'open';
      if (!c) { show('Not found', [backBtn(), h('h1', { id: 'page-h', text: 'We could not find that class' }), noteBox('That class is not on the ' + t.label + ' schedule. Try looking it up again.')], 'page-h'); return; }
      var rowsHost = h('div'), view = viewMode(), note = h('p', { class: 'muted', role: 'status' });
      var jump = h('nav', { class: 'jump no-print', 'aria-label': 'Jump to a section', hidden: true });
      [['Schedule', 'g-sched'], ['Enrollment', 'g-enroll'], ['People', 'g-people'], ['Academic', 'g-academic']].forEach(function (j) {
        jump.appendChild(btn(j[0], function () { var el = document.getElementById(j[1]); if (el) { el.scrollIntoView({ block: 'start' }); el.focus(); } }));
      });
      function paintRows() {
        rowsHost.textContent = '';
        jump.hidden = view !== 'advanced';
        rowDefs(c, t, view).forEach(function (g) {
          if (g.title) { rowsHost.appendChild(h('h2', { class: 'group-h', id: g.id, tabindex: '-1', text: g.title })); }
          rowsHost.appendChild(h('ul', { class: 'rows' }, g.rows.map(function (row) { return rowEl(row, c, t, function () { /* list bar repaints itself */ }, isOpen); })));
        });
      }
      var simpleB = btn('Simple', function () { setView('simple'); }), advB = btn('Advanced', function () { setView('advanced'); });
      function setView(v) {
        view = v; store.set('cork.view', v); paintRows(); paintToggle();
        announce(v === 'advanced' ? 'Showing every detail the registrar lists.' : 'Showing the everyday details.');
      }
      function paintToggle() { simpleB.setAttribute('aria-pressed', view === 'simple' ? 'true' : 'false'); advB.setAttribute('aria-pressed', view === 'advanced' ? 'true' : 'false'); }
      paintToggle(); paintRows();
      var title = c.course + ' ' + c.title;
      show(title, [
        backBtn(),
        isOpen ? stepbar(2) : null,
        h('h1', { id: 'page-h', text: title }),
        h('ul', { class: 'chips' }, h('li', { text: t.label }), h('li', { text: 'Section ' + c.section }), h('li', { text: 'Class number ' + c.class_nbr }), h('li', null, badge(c))),
        pastBanner(t),
        h('p', { class: 'asof', text: t.sis_as_of ? 'As listed in SIS on ' + fmtDate(t.sis_as_of) : 'As listed in SIS' }),
        staleNote(t),
        isOpen ? h('p', { text: 'This is what the registrar lists for this class. Tap Change next to anything you want different. Your changes go on a list, and you send the whole list to Ryan at the end.' }) : null,
        h('div', { class: 'viewtoggle no-print', role: 'group', 'aria-label': 'How much detail to show' }, simpleB, advB),
        jump,
        rowsHost,
        h('h2', { class: 'group-h', text: 'What has changed so far' }),
        h('div', { class: 'paper s-schedule' }, historyList(t, c)),
        h('div', { class: 'row no-print' }, isOpen ? btn('Add to calendar', function () { downloadIcs(c, t.code, note); }) : null, btn('Print this page', function () { window.print(); })),
        note
      ], 'page-h');
    }, function () { if (live()) { show('Problem', [backBtn(), loadProblem()]); } });
  }

  /* ---------- ask for a change: start, forms, list, review ---------- */
  function normCourse(text) {
    var m = /^\s*([A-Za-z]{2,5})?\s*-?\s*([A-Za-z])\s*(\d{3})\s*$/.exec(text || '');
    return m ? (m[1] || 'BIOL').toUpperCase() + '-' + m[2].toUpperCase() + ' ' + m[3] : '';
  }
  var MODE_OPTS = MODES.map(function (o) { return { value: o.form, label: o.plain + ' (' + o.code + ')' }; });
  var ROLE_OPTS = ROLES.map(function (o) { return { value: o.form, label: o.plain }; });
  var COMP_OPTS = COMPONENTS.map(function (o) { return { value: o, label: o }; });
  var FORMS = {
    new_section: {
      title: 'Add a section of a course that is already on the schedule', k: 'new_section', fields: [
        { id: 'course', t: 'text', label: 'Course (for example BIOL-K 322)', title: '[E] Course abbreviation', req: 1, max: 20, course: 1 },
        { id: 'name', t: 'text', label: 'Course name', title: '[E] Course name', req: 1, max: 60 },
        { id: 'topic', t: 'text', label: 'Topic title (only for special-topics courses)', title: '[E] Topic title (if a special-topics course)', max: 60 },
        { id: 'comp', t: 'select', label: 'Type of class', title: '[E] Component type', req: 1, opts: COMP_OPTS },
        { id: 'days', t: 'days', label: 'Meeting days', title: '[E] Proposed meeting days' },
        { id: 'start', t: 'time', label: 'Start time', title: '[E] Proposed start time' },
        { id: 'end', t: 'time', label: 'End time', title: '[E] Proposed end time' },
        { id: 'room', t: 'text', label: 'Room you would like (optional)', title: '[E] Requested room preference (optional)', max: 30 },
        { id: 'inst', t: 'text', label: 'Instructor name', title: '[E] Instructor name', req: 1, max: 60 },
        { id: 'role', t: 'select', label: 'Instructor role', title: '[E] Instructor role', opts: ROLE_OPTS },
        { id: 'cap', t: 'number', label: 'Enrollment cap (seats)', title: '[E] Proposed enrollment cap', req: 1 },
        { id: 'mode', t: 'select', label: 'In person or online', title: '[E] Instruction mode', req: 1, opts: MODE_OPTS },
        { id: 'why', t: 'area', label: 'Why is the section needed? (optional)', title: '[E] Justification (optional)', max: 120 }
      ]
    },
    new_offering: {
      title: 'A course that is not on the schedule this term', k: 'new_offering', fields: [
        { id: 'course', t: 'text', label: 'Course (for example BIOL-K 322)', title: '[N] Course abbreviation', req: 1, max: 20, course: 1 },
        { id: 'name', t: 'text', label: 'Course name', title: '[N] Course name', req: 1, max: 60 },
        { id: 'comp', t: 'select', label: 'Type of class', title: '[N] Component type', req: 1, opts: COMP_OPTS },
        { id: 'credits', t: 'number', label: 'Credit hours', title: '[N] Credit hours', req: 1 },
        { id: 'days', t: 'days', label: 'Meeting days', title: '[N] Proposed meeting days' },
        { id: 'start', t: 'time', label: 'Start time', title: '[N] Proposed start time' },
        { id: 'end', t: 'time', label: 'End time', title: '[N] Proposed end time' },
        { id: 'room', t: 'text', label: 'Room you would like (optional)', title: '[N] Requested room preference (optional)', max: 30 },
        { id: 'inst', t: 'text', label: 'Instructor name', title: '[N] Instructor name', req: 1, max: 60 },
        { id: 'role', t: 'select', label: 'Instructor role', title: '[N] Instructor role', opts: ROLE_OPTS },
        { id: 'cap', t: 'number', label: 'Enrollment cap (seats)', title: '[N] Proposed enrollment cap', req: 1 },
        { id: 'mode', t: 'select', label: 'In person or online', title: '[N] Instruction mode', req: 1, opts: MODE_OPTS },
        { id: 'desc', t: 'area', label: 'What is the course about?', title: '[N] Course or topic description', req: 1, max: 120 },
        { id: 'why', t: 'area', label: 'Why should it be offered?', title: '[N] Justification', req: 1, max: 120 }
      ]
    },
    other: {
      title: 'Something else', k: 'other', fields: [
        { id: 'subject', t: 'text', label: 'In a few words, what is this about?', title: '[S] Subject', req: 1, max: 60 },
        { id: 'req', t: 'area', label: 'What would you like us to do?', title: '[S] Your request', req: 1, max: 200 },
        { id: 'cnum', t: 'text', label: 'Course (optional)', title: '[S] Course number (optional)', max: 20 },
        { id: 'nbr', t: 'text', label: 'Class number (optional)', title: '[S] Class Number (optional)', max: 8 },
        { id: 'inst', t: 'text', label: 'Instructor (optional)', title: '[S] Instructor (optional)', max: 60 }
      ]
    },
    room: {
      title: 'Ask for a room', k: 'room', fields: [
        { id: 'room', t: 'select', label: 'Which room?', title: 'room', req: 1 },
        { id: 'repeat', t: 'repeat', label: 'How often?', title: 'repeat' },
        { id: 'date', t: 'date', label: 'Which day?', title: 'date' },
        { id: 'days', t: 'days', label: 'Which days each week?', title: 'days' },
        { id: 'start', t: 'time', label: 'Start time', title: 'start', req: 1 },
        { id: 'end', t: 'time', label: 'End time', title: 'end', req: 1 },
        { id: 'headcount', t: 'number', label: 'How many people?', title: 'headcount', req: 1 },
        { id: 'purpose', t: 'text', label: 'What is it for?', title: 'purpose', req: 1, max: 100 }
      ]
    }
  };

  function screenStart(r, live) {
    var code = r.q.term && termInfo(r.q.term) && termInfo(r.q.term).state === 'open' ? r.q.term : (openTerms()[0] || {}).code;
    var href = function (c) { return '#/ask' + qs({ term: c }); };
    return loadTerm(code).then(function (t) {
      if (!live()) { return; }
      var n = getList().length;
      var ta = typeahead({
        id: 'ask-class', label: 'Find the class you want to change', placeholder: 'A name, a course like K322, or a class number',
        getOptions: function (v) {
          var q = norm(v);
          if (!q) { return []; }
          return t.classes.filter(function (c) { return norm(c.course + c.title + instNames(c).join('') + c.class_nbr).indexOf(q) >= 0; }).slice(0, 8).map(function (c) {
            return { label: c.course + ' section ' + c.section + ': ' + c.title, sub: instNames(c).map(displayName).join(', ') + ' \u2022 ' + meetingsText(c), value: c };
          });
        },
        onPick: function (op) { go(classHref(t.code, op.value.class_nbr)); }
      });
      show('Ask for a change', [
        backBtn(),
        stepbar(1),
        h('h1', { id: 'page-h', text: 'Ask for a change' }),
        n ? h('div', { class: 'note s-requests reminder' }, h('span', { class: 'glue' }), h('p', null, h('strong', { text: 'Your list has ' + n + ' item' + (n === 1 ? '' : 's') + '. ' }), h('a', { href: '#/ask?step=list', text: 'Review and send' }))) : null,
        h('p', { text: 'Pick the class. You will see what the registrar lists now, and can change anything you like. Then add more changes if you need to, and send them all together.' }),
        termTabs(t.code, href, true),
        h('div', { class: 'note s-requests search-note' }, h('span', { class: 'glue' }), ta.el),
        h('h2', { text: 'Or ask for something else' }),
        h('div', { class: 'tile-grid tilt' },
          [['s-requests', 'Add a section of a course that is already on the schedule', 'new_section'], ['s-schedule', 'A course that is not on the schedule this term', 'new_offering'], ['s-admin', 'Something else', 'other']].map(function (x) {
            return h('a', { class: 'tile ' + x[0], href: '#/ask' + qs({ mode: x[2], term: t.code }) }, h('span', { class: 'glue' }), h('h2', { text: x[1] }));
          }),
          h('a', { class: 'tile s-rooms', href: '#/rooms' }, h('span', { class: 'glue' }), h('h2', { text: 'Book a room' }), h('p', { text: 'Pick a time on the room calendar.' })))
      ], 'page-h');
    }, function () { if (live()) { show('Problem', [backBtn(), loadProblem()]); } });
  }

  function screenForm(r, live) {
    var mode = FORMS[r.q.mode] ? r.q.mode : 'other', def = FORMS[mode], editId = r.q.edit || '';
    var list = getList(), editing = null;
    list.forEach(function (it) { if (it.id === editId) { editing = it; } });
    var draft = editing && editing.draft ? editing.draft : { vals: {} };
    var code = (editing && editing.term) || (r.q.term && termInfo(r.q.term) ? r.q.term : (list[0] && list[0].term) || defaultTerm());
    var preset = { room: r.q.room || '', start: r.q.start || '', end: r.q.end || '', days: r.q.day || '' };
    var roomLabelQ = r.q.rl || '';
    var vals = draft.vals || {}, ctl = {}, err = h('p', { class: 'error', role: 'alert', hidden: true });
    var termPick = choices(openTerms().map(function (t) { return { value: t.code, label: t.label }; }), code, false);
    var fields = def.fields.map(function (f) {
      var id = 'f-' + f.id, c, wrap, v = vals[f.id];
      if (f.t === 'text') { c = textIn(id, v || '', f.max); ctl[f.id] = { get: function () { return c.value.trim(); }, el: c }; wrap = fld(f.label, c, null, id); }
      else if (f.t === 'area') { c = h('textarea', { id: id, maxlength: f.max }); c.value = v || ''; ctl[f.id] = { get: function () { return c.value.trim(); }, el: c }; wrap = fld(f.label, c, 'Up to ' + f.max + ' characters.', id); }
      else if (f.t === 'select') {
        var opts = f.opts || manifest.rooms.map(function (x) { return { value: x.id, label: x.label }; });
        if (f.id === 'room' && mode === 'room' && preset.room && !opts.some(function (o) { return o.value === preset.room; })) { opts = opts.concat([{ value: preset.room, label: roomLabelQ || preset.room }]); }
        c = selectIn(id, [{ value: '', label: 'Choose one' }].concat(opts), v || (f.id === 'room' ? preset.room : ''));
        ctl[f.id] = { get: function () { return c.value; }, el: c }; wrap = fld(f.label, c, null, id);
      }
      else if (f.t === 'number') { var sp = stepper(id, v === undefined ? '' : v, 0, 999); ctl[f.id] = { get: function () { return sp.input.value.trim(); }, el: sp.input }; wrap = fld(f.label, sp.el, null, id); }
      else if (f.t === 'time') { c = textIn(id, v || preset[f.id] || '', 5, 'time'); ctl[f.id] = { get: function () { return c.value; }, el: c }; wrap = fld(f.label, c, null, id); }
      else if (f.t === 'date') { c = textIn(id, v || '', 10, 'date'); ctl[f.id] = { get: function () { return c.value; }, el: c }; wrap = fld(f.label, c, null, id); }
      else if (f.t === 'days') { var dp = daysPicker(v || (preset.days ? [preset.days] : [])); ctl[f.id] = { get: dp.get }; wrap = grp(f.label, dp.el); }
      else if (f.t === 'repeat') { var rc = choices([{ value: 'One day', label: 'Just one day' }, { value: 'Every week', label: 'Every week' }], v || (preset.days ? 'Every week' : 'One day'), false, syncRoom); ctl[f.id] = rc; wrap = grp(f.label, rc.el); }
      ctl[f.id].wrap = wrap; ctl[f.id].spec = f;
      return wrap;
    });
    function roomLabel(id) { return (manifest.rooms.filter(function (x) { return x.id === id; })[0] || {}).label || (id === preset.room && roomLabelQ ? roomLabelQ : id); }
    function syncRoom() {
      if (mode !== 'room') { return; }
      var weekly = ctl.repeat.get() === 'Every week';
      ctl.date.wrap.hidden = weekly; ctl.days.wrap.hidden = !weekly;
    }
    syncRoom();
    function submit() {
      err.hidden = true;
      var f = {}, saved = {}, parts = [], bad = null;
      def.fields.forEach(function (s) {
        var cv = ctl[s.id], v = cv.get();
        if (mode === 'room' && ((s.id === 'date' && ctl.repeat.get() === 'Every week') || (s.id === 'days' && ctl.repeat.get() !== 'Every week'))) { return; }
        saved[s.id] = v;
        var empty = Array.isArray(v) ? !v.length : v === '';
        if (mode === 'room' && s.id === 'date' && empty) { bad = bad || 'Please pick the day.'; }
        if (mode === 'room' && s.id === 'days' && empty) { bad = bad || 'Please tap at least one day.'; }
        if (s.req && empty) { bad = bad || 'Please fill in: ' + s.label.replace(/ \(.*\)$/, '') + '.'; }
        if (empty) { return; }
        var out = v;
        if (s.course) { out = normCourse(v); if (!out) { bad = bad || 'Please type the course like BIOL-K 322.'; return; } }
        else if (s.t === 'days') { out = fullDays(v); }
        else if (s.t === 'time') { out = fmtTime(v); }
        else if (s.t === 'date') { out = fmtDate(v); }
        else if (s.id === 'room' && mode === 'room') { out = roomLabel(v); }
        f[s.title] = out;
        parts.push(s.label.replace(/ \(.*\)$/, '').replace(/\?$/, '') + ': ' + out);
      });
      if (!bad && mode === 'room' && toMin(saved.end) <= toMin(saved.start)) { bad = 'The end time must be after the start time.'; }
      if (!bad && mode !== 'room' && saved.start && saved.end && toMin(saved.end) <= toMin(saved.start)) { bad = 'The end time must be after the start time.'; }
      if (!bad && mode === 'room' && preset.days.length === 1 && ctl.repeat.get() === 'One day' && saved.date) {
        var wd = parseDate(saved.date), key = wd ? ['U', 'M', 'T', 'W', 'R', 'F', 'S'][wd.getDay()] : '';
        if (key !== preset.days) { bad = 'That date is not a ' + dayLabel(preset.days, 2) + ', which is the day of the slot you tapped. Pick a ' + dayLabel(preset.days, 2) + ', or choose Every week.'; }
      }
      if (bad) { err.textContent = bad; err.hidden = false; announce(bad); return; }
      var tc = termPick.get();
      function commit() {
        var id = editId || (mode + '|' + Date.now()), snap = store.get('cork.list') || '[]';
        if (editing) { removeChange(editId); }
        var title = mode === 'room' ? f.room : mode === 'other' ? f['[S] Subject'] : f['[' + (mode === 'new_section' ? 'E' : 'N') + '] Course name'];
        var res = upsertChange({ id: id, kind: def.k, term: tc, termLabel: termLabel(tc), course: f['[E] Course abbreviation'] || f['[N] Course abbreviation'] || '', title: title || '', draft: { vals: saved } },
          { key: 'all', label: def.title, noOld: true, new: parts.join('; '), f: f, w: {} });
        if (!res.ok) { store.set('cork.list', snap); paintListBar(); err.textContent = failText(res); err.hidden = false; return; }
        go('#/ask?step=list');
      }
      if (mode !== 'room') { commit(); return; }
      loadTerm(tc).then(function (tt) {
        var days = ctl.repeat.get() === 'Every week' ? saved.days : [dayKey(['U', 'M', 'T', 'W', 'R', 'F', 'S'][parseDate(saved.date).getDay()])];
        var hit = roomConflict(tt.room_week[saved.room] || [], days, toMin(saved.start), toMin(saved.end));
        if (hit) { err.textContent = 'That time overlaps ' + hit + ' in ' + roomLabel(saved.room) + '. Pick a free time.'; err.hidden = false; announce(err.textContent); return; }
        commit();
      }, commit);
    }
    var slotInfo = mode === 'room' && preset.room && preset.days && preset.start && preset.end
      ? h('p', { class: 'note-box good', text: 'You picked: ' + dayLabel(preset.days, 1) + ' ' + fmtTime(preset.start) + '\u2013' + fmtTime(preset.end) + ' in ' + roomLabel(preset.room) }) : null;
    show(def.title, [
      backBtn(),
      stepbar(2),
      h('h1', { id: 'page-h', text: def.title }),
      slotInfo,
      h('p', { text: 'Answer the questions, then add it to your list.' }),
      grp('Which term?', termPick.el),
      err, fields,
      h('div', { class: 'row' }, btn('Add to my list', submit, 'primary big'), link('Cancel', '#/ask', 'big'))
    ], 'page-h');
    return null;
  }

  function screenList() { return reconcileList().then(renderList); }
  function renderList(rec) {
    var list = rec.list, n = list.length;
    var kids = [backBtn(), stepbar(2), h('h1', { id: 'page-h', text: 'Your list of changes' }), droppedNote(rec.dropped)];
    if (!n) {
      kids.push(noteBox('Your list is empty. Pick a class to start.'), link('Ask for a change', '#/ask', 'primary big'));
      show('Your list', kids, 'page-h');
      return;
    }
    kids.push(h('p', { text: 'Check your changes. You can remove or edit anything. When it looks right, press Review and send.' }));
    if (n >= MAX_ITEMS) { kids.push(noteBox('Your list is full (' + MAX_ITEMS + ' items). Send these first, then start a new list.', null, 'status')); }
    kids.push(h('ul', { class: 'items tilt' }, list.map(function (it) {
      var edit = it.draft ? link('Edit', '#/ask' + qs({ mode: it.kind, edit: it.id }), null, { 'aria-label': 'Edit ' + itemTitle(it) }) : (it.class_nbr ? link('Open this class', classHref(it.term, it.class_nbr)) : null);
      return h('li', { class: 'paper item s-requests' }, h('span', { class: 'glue' }), h('h3', { text: itemTitle(it) }), h('p', { class: 'muted', text: it.termLabel || it.term }),
        h('ul', { class: 'chg' }, it.changes.map(function (ch) {
          return h('li', null, h('span', { text: changeText(ch, '\u2192') }), it.draft ? null : btn('Remove', function () { removeChange(it.id, ch.key); announce('Removed.'); screenList(); }, null, { 'aria-label': 'Remove ' + ch.label }));
        })),
        h('div', { class: 'row' }, edit, btn('Remove this item', function () { removeChange(it.id); announce('Removed.'); screenList(); }, 'danger', { 'aria-label': 'Remove ' + itemTitle(it) + ' from my list' })));
    })));
    var clear = btn('Clear my whole list', function () {
      if (clear.dataset.sure) { saveList([]); announce('List cleared.'); screenList(); return; }
      clear.dataset.sure = '1'; clear.textContent = 'Tap again to clear it'; announce('Tap again to clear the whole list.');
    }, 'danger');
    kids.push(h('div', { class: 'row' }, link('Review and send', '#/ask?step=review', 'primary big'), n < MAX_ITEMS ? link('Add another change', '#/ask', 'big') : null, clear));
    show('Your list', kids, 'page-h');
  }

  function copyText(text, done) {
    function fallback() {
      var ta = h('textarea', { 'aria-hidden': 'true' }); ta.value = text; document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; } ta.remove(); done(ok);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(function () { done(true); }, fallback); } else { fallback(); }
  }

  function screenReview() { return reconcileList().then(renderReview); }
  function downloadText(text, fname) {
    var a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: fname });
    document.body.appendChild(a); a.click(); a.remove();
  }
  function renderReview(rec) {
    var list = rec.list;
    if (!list.length) { return renderList(rec); }
    var name = store.get('cork.name') || '', frm = manifest.form || {};
    var tpl = validTemplate(frm.prefill_template) ? frm.prefill_template : '', fbUrl = validFormUrl(frm.fallback_url) ? frm.fallback_url : '';
    var nameIn = textIn('rv-name', name, 60), sendHost = h('div'), sentNote = h('div', { role: 'status' });
    var errBox = h('p', { class: 'error', role: 'alert', hidden: true });
    function summary() {
      return h('ul', { class: 'items' }, list.map(function (it) {
        return h('li', { class: 'paper item s-requests' }, h('h3', { text: itemTitle(it) }), h('ul', { class: 'chg' }, it.changes.map(function (ch) { return h('li', null, changeText(ch, '\u2192')); })));
      }));
    }
    function finish(n) {
      var clear = btn(n >= list.length ? 'Clear my list' : 'Remove the ' + n + ' I just sent', function () {
        saveList(getList().slice(n)); announce('Done.'); go('#/'); }, 'primary');
      sentNote.textContent = '';
      sentNote.appendChild(h('div', { class: 'note-box good' }, h('p', null, h('strong', { text: 'Last step: press Submit on the Google page that just opened.' }), ' You may need to sign in with your IU account. You will get a receipt email.'), h('div', { class: 'row' }, clear, btn('Keep my list for now', function () { go('#/'); }))));
      announce('Last step: press Submit on the Google page that just opened.');
    }
    function needName() {
      if (nameIn.value.trim()) { return false; }
      errBox.textContent = 'Please type your name first.'; errBox.hidden = false; announce(errBox.textContent); nameIn.focus();
      return true;
    }
    function paintFallback(nm, tooLong) {
      var em = contactEmail(), full = listBox(list, 0), note = h('p', { class: 'muted', role: 'status' });
      var ready = !!nm, aria = ready ? null : 'true';
      var copyRow = h('div', { class: 'row' },
        btn('Copy my list', function () { if (needName()) { return; } copyText(full, function (ok) { note.textContent = ok ? 'Copied. Now paste it into an email to Ryan.' : 'Copy did not work. Use Download, or select the text below and copy it by hand.'; announce(note.textContent); }); }, 'primary', { 'aria-disabled': aria }),
        btn('Download my list', function () { if (needName()) { return; } downloadText(full, 'corkboard-list.txt'); announce('Your list was downloaded.'); }, null, { 'aria-disabled': aria }));
      if (em) {
        // Until the one-page Corkboard form exists, email is the honest route: the old form has
        // no box for a list, so pasting into it would mean re-entering every change by hand.
        var mail = ready ? buildMailto(em, nm, list) : '';
        var fits = !ready || !!mail;
        sendHost.appendChild(noteBox(tooLong || !fits ? 'Your list is long, so copy it and paste it into an email to Ryan.' : 'Your list goes to Ryan by email. Two short steps.'));
        sendHost.appendChild(h('ol', { class: 'steps' },
          h('li', null, 'Type your name above.'),
          fits
            ? h('li', null, 'Press the button. Your email opens with your list already written. Press Send there.', h('div', { class: 'row' },
                h('a', { class: 'btn primary big', href: mail || '#/ask?step=review', 'aria-disabled': aria, onclick: function (ev) { if (needName()) { ev.preventDefault(); } } }, 'Email my list to Ryan')))
            : h('li', null, 'Copy your list, then paste it into an email to ' + em + '.', copyRow)));
        if (fits) { sendHost.appendChild(h('p', null, 'If no email opens, copy your list and send it to ' + em + ' yourself.', copyRow)); }
      } else {
        sendHost.appendChild(noteBox('Sending straight from Corkboard is not switched on yet.'));
        sendHost.appendChild(h('ol', { class: 'steps' },
          h('li', null, 'Type your name above.'),
          h('li', null, 'Copy your list, or download it as a file.', copyRow),
          h('li', null, 'Open the request form and copy each change into it.', fbUrl ? h('div', { class: 'row' }, link('Open the request form', fbUrl, 'big', { target: '_blank', rel: 'noopener' })) : h('p', { class: 'muted', text: 'The request form link is not available right now.' }))));
      }
      sendHost.appendChild(note);
      sendHost.appendChild(h('label', { class: 'field', for: 'rv-copy', text: 'Your list as text' }));
      var ta = h('textarea', { id: 'rv-copy', class: 'copybox', readonly: true }); ta.value = buildText(list, 0); sendHost.appendChild(ta);
      var dt = h('textarea', { id: 'rv-data', class: 'copybox', readonly: true, 'aria-label': 'Data line that is copied with your list' }); dt.value = encodeData(list);
      sendHost.appendChild(h('details', null, h('summary', { text: 'Technical details (copied with your list, you do not need to read this)' }), dt));
      sendHost.appendChild(h('div', { class: 'row' }, btn('I have sent it, clear my list', function () { saveList([]); go('#/'); }, 'danger')));
    }
    function paintSend() {
      sendHost.textContent = '';
      var nm = nameIn.value.trim();
      if (tpl) {
        var pre = buildPrefill(tpl, nm || 'Name', list);
        if (pre.sent === 0) { paintFallback(nm, true); return; }
        if (pre.sent < list.length) { sendHost.appendChild(noteBox('Your list is long, so only the first ' + pre.sent + ' will go in this send. Send those, then start a new list for the rest.', null, 'status')); }
        var a = h('a', { class: 'btn primary big', href: nm ? pre.url : '#/ask?step=review', target: nm ? '_blank' : null, rel: 'noopener', 'aria-disabled': nm ? null : 'true' }, 'Send to Ryan');
        a.addEventListener('click', function (ev) { if (needName()) { ev.preventDefault(); return; } finish(pre.sent); });
        sendHost.appendChild(h('p', { class: 'muted', text: 'This opens a Google page in a new tab with your list already filled in.' }));
        sendHost.appendChild(a);
      } else { paintFallback(nm, false); }
    }
    nameIn.addEventListener('input', function () { store.set('cork.name', nameIn.value.trim()); errBox.hidden = true; paintSend(); });
    paintSend();
    show('Review and send', [
      backBtn(), stepbar(3),
      h('h1', { id: 'page-h', text: 'Review and send' }),
      droppedNote(rec.dropped),
      h('p', { text: 'These are the changes you are asking Ryan to make. Nothing changes until Ryan has looked at your request.' }),
      summary(),
      h('div', { class: 'paper s-requests' }, fld('Your name', nameIn, 'We remember this on this device.', 'rv-name'), errBox, sendHost, sentNote),
      h('div', { class: 'row' }, link('\u2190 Back to my list', '#/ask?step=list'))
    ], 'page-h');
  }

  function screenAsk(r, live) {
    if (r.q.step === 'list') { return screenList(); }
    if (r.q.step === 'review') { return screenReview(); }
    if (r.q.mode) { return screenForm(r, live); }
    return screenStart(r, live);
  }

  /* ---------- rooms ---------- */
  var G_START = 420, G_END = 1320;
  function gridRow(min) { return (min - G_START) + 2; }
  function weekGrid(entries, termCode, room, curDay) {
    var grid = h('div', { class: 'week', role: 'group', 'aria-label': 'Week calendar for ' + room.label });
    grid.appendChild(h('div', { class: 'corner', 'aria-hidden': 'true' }));
    DAYS.forEach(function (d) { var e = h('div', { class: 'dayhead' + (d[0] === curDay ? ' cur' : ''), 'data-day': d[0], text: d[1] }); e.style.gridRow = '1'; grid.appendChild(e); });
    for (var hr = 7; hr < 22; hr++) {
      var l = h('div', { class: 'hour', 'aria-hidden': 'true', text: fmtTime(hr * 60).replace(':00', '') }); l.style.gridRow = gridRow(hr * 60) + ' / span 60'; grid.appendChild(l);
    }
    DAYS.forEach(function (d) {
      var segs = entries.filter(function (e) { return dayList(e.days).indexOf(d[0]) >= 0 && toMin(e.start) !== null && toMin(e.end) !== null; }).map(function (e) {
        return { s: Math.max(G_START, toMin(e.start)), e: Math.min(G_END, toMin(e.end)), label: e.label };
      }).filter(function (s) { return s.e > s.s; }).sort(function (a, b) { return a.s - b.s; });
      var cursor = G_START, cls = d[0] === curDay ? ' cur' : '';
      function free(a, b) {
        if (b - a < 20) { return; }
        var end = b;
        var el = h('button', { type: 'button', class: 'slot' + cls, 'data-day': d[0], 'aria-label': 'Free on ' + d[2] + ' from ' + fmtTime(a) + ' to ' + fmtTime(b) + '. Request this time.',
          onclick: function () { go('#/ask' + qs({ mode: 'room', term: termCode, room: room.id, day: d[0], start: minToHM(a), end: minToHM(end) })); } }, b - a >= 45 ? 'Free: tap to request' : 'Free');
        el.style.gridRow = gridRow(a) + ' / ' + gridRow(b); grid.appendChild(el);
      }
      segs.forEach(function (s) {
        if (s.s < cursor) { s.s = cursor; }
        if (s.e <= s.s) { return; }
        free(cursor, s.s);
        var lab = s.label || 'Reserved';
        var el = h('div', { class: 'busy' + cls + (lab === 'Reserved' ? ' reserved' : ''), 'data-day': d[0], role: 'img', 'aria-label': lab + ' on ' + d[2] + ' from ' + fmtTime(s.s) + ' to ' + fmtTime(s.e) }, lab);
        el.style.gridRow = gridRow(s.s) + ' / ' + gridRow(s.e); grid.appendChild(el);
        cursor = s.e;
      });
      free(cursor, G_END);
    });
    return grid;
  }
  function screenRooms(r, live) {
    var opens = openTerms(), code = r.q.term && opens.some(function (t) { return t.code === r.q.term; }) ? r.q.term : (opens.filter(function (t) { return t.default; })[0] || opens[0] || {}).code;
    var href = function (c) { return '#/rooms' + qs({ term: c }); };
    return loadTerm(code).then(function (t) {
      if (!live()) { return; }
      var sel = r.q.room, rooms = manifest.rooms, room = rooms.filter(function (x) { return x.id === sel; })[0] || null;
      var today = ['U', 'M', 'T', 'W', 'R', 'F', 'S'][new Date().getDay()], curDay = 'MTWRF'.indexOf(today) >= 0 ? today : 'M';
      var kids = [backBtn(), h('h1', { id: 'page-h', text: 'Book a room' }), h('p', { text: 'Pick a room to see when it is taken. Tap a green slot to ask for it.' }), termTabs(t.code, href, true),
        h('ul', { class: 'room-cards tilt' }, rooms.map(function (x) {
          return h('li', { class: 'paper room-card s-rooms' }, h('span', { class: 'glue' }), h('a', { class: 'btn', href: '#/rooms' + qs({ term: t.code, room: x.id }), 'aria-current': x.id === sel ? 'true' : null }, h('strong', { text: x.label }), h('small', { text: (x.type ? x.type.charAt(0).toUpperCase() + x.type.slice(1) + ', ' : '') + (x.seats_est ? 'about ' : '') + x.seats + ' seats' })));
        }))];
      if (room) {
        var entries = t.room_week[room.id] || [];
        var tabs = h('div', { class: 'daytabs', role: 'group', 'aria-label': 'Choose a day' });
        var grid = weekGrid(entries, t.code, room, curDay);
        DAYS.forEach(function (d) {
          var b = btn(d[1], function () {
            curDay = d[0];
            Array.prototype.forEach.call(grid.querySelectorAll('[data-day]'), function (e) { e.classList.toggle('cur', e.getAttribute('data-day') === curDay); });
            Array.prototype.forEach.call(tabs.children, function (x, i) { x.setAttribute('aria-current', DAYS[i][0] === curDay ? 'true' : 'false'); });
          }, null, { 'aria-current': d[0] === curDay ? 'true' : 'false', 'aria-label': d[2] });
          tabs.appendChild(b);
        });
        kids.push(h('h2', { id: 'room-h', text: room.label + ' (' + t.label + ')' }),
          h('ul', { class: 'legend' }, h('li', null, h('span', { class: 'sw free' }), 'Free: tap to ask'), h('li', null, h('span', { class: 'sw taken' }), 'Taken: a course code, or "Reserved"')),
          tabs, grid);
      } else { kids.push(noteBox('Pick a room above to see its week.')); }
      show('Book a room', kids, room ? 'room-h' : 'page-h');
    }, function () { if (live()) { show('Problem', [backBtn(), loadProblem()]); } });
  }

  /* ---------- free room ---------- */
  function screenFree(r, live) {
    var opens = openTerms(), code = r.q.term && opens.some(function (t) { return t.code === r.q.term; }) ? r.q.term : (opens.filter(function (t) { return t.default; })[0] || opens[0] || {}).code;
    return loadTerm(code).then(function (t) {
      if (!live()) { return; }
      var idx = t.free_index, buildings = idx.rooms.map(function (x) { return x.building; }).filter(function (b, i, a) { return b && a.indexOf(b) === i; }).sort();
      var dp = daysPicker([]), s = textIn('fr-s', '09:00', 5, 'time'), e = textIn('fr-e', '10:00', 5, 'time'), seats = stepper('fr-seats', 20, 0, 500);
      var bsel = selectIn('fr-b', [{ value: '', label: 'Any building' }].concat(buildings.map(function (b) { return { value: b, label: b }; })), '');
      var out = h('div', { id: 'fr-out', role: 'status', 'aria-live': 'polite' }), err = h('p', { class: 'error', role: 'alert', hidden: true });
      function search() {
        err.hidden = true; out.textContent = '';
        var days = dp.get(), a = toMin(s.value), b = toMin(e.value), msg = '';
        var sn = parseInt(seats.input.value, 10);
        if (!days.length) { msg = 'Please tap at least one day.'; } else if (a === null || b === null || b <= a) { msg = 'Please choose a start time, and an end time after it.'; }
        else if (!/^\d+$/.test(seats.input.value.trim()) || sn < 1 || sn > 500) { msg = 'Enter a number from 1 to 500 for the seats you need.'; }
        if (msg) { err.textContent = msg; err.hidden = false; announce(msg); return; }
        var res = freeRooms(idx, { days: days, start: s.value, end: e.value, seats: sn, building: bsel.value });
        var when = fullDays(days) + ', ' + fmtTime(a) + ' to ' + fmtTime(b);
        out.appendChild(h('h2', { text: res.free.length ? res.free.length + ' room' + (res.free.length === 1 ? ' is' : 's are') + ' free' : 'No room is free for all of those times' }));
        out.appendChild(h('p', { class: 'muted', text: when + (t.sis_as_of ? '. Room data as of ' + fmtDate(t.sis_as_of) + '.' : '') }));
        function seatText(x) { return (x.seats_est ? 'about ' : '') + x.seats + ' seats'; }
        function ask(x) {
          return link('Ask for this room', '#/ask' + qs({ mode: 'room', term: t.code, room: x.id, rl: x.label, day: days.join(''), start: minToHM(a), end: minToHM(b) }), null, { 'aria-label': 'Ask for ' + x.label });
        }
        if (res.free.length) {
          out.appendChild(h('ul', { class: 'result-list' }, res.free.map(function (x) { return h('li', null, h('strong', { text: x.label }), h('br'), x.building + ' \u2022 ' + seatText(x), h('div', { class: 'row' }, ask(x))); })));
        }
        if (res.close.length) {
          out.appendChild(h('h2', { text: 'Close calls' }));
          out.appendChild(h('p', { class: 'muted', text: 'Free on every day you chose except one.' }));
          out.appendChild(h('ul', { class: 'result-list close' }, res.close.map(function (x) { return h('li', null, h('strong', { text: x.room.label }), h('br'), x.room.building + ' \u2022 ' + seatText(x.room), h('br'), 'Busy on ' + dayLabel(x.busyDay, 2)); })));
        }
        announce(res.free.length + ' rooms free, ' + res.close.length + ' close calls.');
      }
      show('Find a free room', [
        backBtn(), h('h1', { id: 'page-h', text: 'Find a free room' }),
        h('p', { text: 'Search the whole campus for a room that is open at your time.' }),
        termTabs(t.code, function (c) { return '#/free' + qs({ term: c }); }, true),
        h('form', { class: 'paper s-free', onsubmit: function (ev) { ev.preventDefault(); search(); } },
          grp('Which days?', dp.el), fld('Start time', s, null, 'fr-s'), fld('End time', e, null, 'fr-e'),
          fld('How many seats do you need?', seats.el, null, 'fr-seats'), fld('Building (optional)', bsel, null, 'fr-b'), err,
          h('button', { type: 'submit', class: 'btn primary big' }, 'Find rooms')),
        out
      ], 'page-h');
    }, function () { if (live()) { show('Problem', [backBtn(), loadProblem()]); } });
  }

  /* ---------- dates + help ---------- */
  function screenDates() {
    var d = new Date(), today = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    var dates = (manifest.key_dates || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    show('Key dates', [
      backBtn(), h('h1', { id: 'page-h', text: 'Key dates' }),
      dates.length ? h('ul', { class: 'dates tilt' }, dates.map(function (k) {
        var past = k.date < today;
        return h('li', { class: 'note ' + (past ? 's-admin past' : 's-people') }, h('span', { class: 'glue' }), h('span', { class: 'd', text: fmtDate(k.date) + (past ? ' (past)' : '') }), k.label, k.term ? h('span', { class: 'muted' }, ' \u2022 ' + termLabel(k.term)) : null);
      })) : noteBox('No key dates have been posted yet.')
    ], 'page-h');
  }
  var FAQ = [
    ['How do I find my classes?', 'Type your last name (or a course like K322) in the box on the home page. Tap "\u2606 This is me" on your page and your classes will show first next time on this device.'],
    ['How do I ask for a change?', 'Open one of your classes and tap Change next to the thing you want different. You will see what the registrar lists now. Add as many changes as you need, then review your list and press Send to Ryan.'],
    ['What happens after I press Send?', 'A Google page opens with your list already filled in. Press Submit there. You will get a receipt email, and Ryan will look at each change and make it in the registrar\'s system.'],
    ['Does my change happen right away?', 'No. Only Ryan can make changes in the registrar\'s system, so your request goes to him first. This board shows the new value after the registrar has it and the board has been refreshed. The time at the top of the home page tells you how fresh the board is.'],
    ['Why do I have to sign in and press Submit on a Google page?', 'It proves the request really came from you, and it gives you the receipt email. Use your IU account.'],
    ['Where is my list kept?', 'Only on the device and browser you are using. It is not sent anywhere until you press Send. A list can hold up to 8 items for one term.'],
    ['How do I book a room?', 'Choose Book a room, pick the room, and tap a green slot. Fill in the details and add it to the same list as your class changes.'],
    ['What if something is wrong or missing?', 'Email Ryan using the button below and say which class and what looks wrong.']
  ];
  function screenHelp() {
    var em = contactEmail();
    show('Help and contact', [
      backBtn(), h('h1', { id: 'page-h', text: 'Help & contact Ryan' }),
      h('div', null, FAQ.map(function (q) { return h('details', { class: 'faq' }, h('summary', { text: q[0] }), h('div', null, h('p', { text: q[1] }))); })),
      em ? h('div', { class: 'note s-admin search-note' }, h('span', { class: 'glue' }), h('h2', { text: 'Still stuck?' }), link('Email Ryan', 'mailto:' + em, 'primary big')) : null
    ], 'page-h');
  }

  /* ---------- start ---------- */
  window.Cork = {
    norm: norm, buildText: buildText, encodeData: encodeData, decodeData: decodeData, buildPrefill: buildPrefill, buildMailto: buildMailto,
    buildIcs: buildIcs, freeRooms: freeRooms, dayKey: dayKey, normCourse: normCourse, upsertChange: upsertChange, getList: getList,
    saveList: saveList, listBox: listBox, validTemplate: validTemplate, validFormUrl: validFormUrl, icsUntil: icsUntil, roomConflict: roomConflict, sanitizeList: sanitizeList, MAX_ITEMS: MAX_ITEMS, MAX_URL: MAX_URL, CANCEL_ACK: CANCEL_ACK, fmtTime: fmtTime
  };
  window.addEventListener('hashchange', route);
  route();
})();
