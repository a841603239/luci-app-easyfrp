'use strict';
'require view';
'require uci';
'require rpc';
'require poll';
'require dom';
'require fs';

var callServiceList = rpc.declare({
	object: 'service',
	method: 'list',
	params: [ 'name' ],
	expect: { '': {} }
});

var CONF = 'easyfrpc';
var LOG_LINES = 500;
var CLEAR_STORE_KEY = 'easyfrpc-log-cleared';
var INST_STORE_KEY = 'easyfrpc-inst';

var SYSLOG_LEVEL = { emerg: 'E', alert: 'E', crit: 'E', err: 'E', warn: 'W', notice: 'I', info: 'I', debug: 'D' };
var LEVEL_NAME = { T: 'TRACE', D: 'DEBUG', I: 'INFO', W: 'WARN', E: 'ERROR' };
var LEVEL_RANK = { T: 0, D: 0, I: 1, W: 2, E: 3 };

var CSS = [
	/* === Base Layout & Card === */
	'.frpc-hidden { display: none !important }',
	'.frpc-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace }',
	'.frpc-shell { width: 100%; max-width: 920px; margin: 0 auto; box-sizing: border-box }',

	'.frpc-card { border: 1px solid var(--border-color-medium, #d4d4d8); border-radius: 8px;' +
		' margin: 0 0 12px; background: var(--background-color-high, #fff); overflow: hidden; box-sizing: border-box }',
	'.frpc-card-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap;' +
		' gap: 8px 12px; padding: 10px 14px; background: var(--background-color-medium, #f5f5f5);' +
		' border-bottom: 1px solid var(--border-color-low, #e5e5e5) }',
	'.frpc-card-head h3 { margin: 0; font-size: 14px; font-weight: 700; line-height: 1.4; word-break: break-all }',
	'.frpc-card-foot { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap;' +
		' gap: 8px 12px; padding: 8px 14px; background: var(--background-color-medium, #f5f5f5);' +
		' border-top: 1px solid var(--border-color-low, #e5e5e5); font-size: 12px; color: var(--text-color-medium, #6b7280) }',

	/* === Status Dots & Badges === */
	'.frpc-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; flex: none }',
	'.frpc-dot-ok { background: #16a34a; box-shadow: 0 0 0 2px color-mix(in srgb, #16a34a 20%, transparent) }',
	'.frpc-dot-err { background: var(--error-color-medium, #dc2626); box-shadow: 0 0 0 2px color-mix(in srgb, #dc2626 18%, transparent) }',
	'.frpc-dot-off { background: var(--text-color-medium, #9ca3af) }',

	'.frpc-badge { display: inline-flex; align-items: center; gap: 6px; padding: 2px 9px;' +
		' border-radius: 999px; font-size: 12px; font-weight: 600; line-height: 1.5; white-space: nowrap }',
	'.frpc-badge::before { content: ""; width: 7px; height: 7px; border-radius: 50%; flex: none }',
	'.frpc-badge-ok { color: #16a34a; background: color-mix(in srgb, #16a34a 15%, transparent) }',
	'.frpc-badge-ok::before { background: #16a34a }',
	'.frpc-badge-err { color: var(--error-color-high, #dc2626); background: color-mix(in srgb, var(--error-color-high, #dc2626) 14%, transparent) }',
	'.frpc-badge-err::before { background: var(--error-color-high, #dc2626) }',
	'.frpc-badge-off { color: var(--text-color-medium, #6b7280); background: color-mix(in srgb, var(--text-color-medium, #6b7280) 15%, transparent) }',
	'.frpc-badge-off::before { background: var(--text-color-medium, #6b7280) }',

	/* === Controls (Buttons, Inputs, Selects, Toggle Switch) === */
	'button.frpc-btn, a.frpc-btn {' +
		' display: inline-flex !important; align-items: center; justify-content: center; gap: 5px;' +
		' height: 32px !important; min-height: 32px !important; padding: 0 12px !important; margin: 0 !important;' +
		' box-sizing: border-box !important; border-radius: 6px !important;' +
		' border: 1px solid var(--border-color-medium, #d4d4d8) !important;' +
		' background: var(--background-color-high, #fff) !important; background-image: none !important;' +
		' color: var(--text-color-highest, inherit) !important; text-shadow: none !important;' +
		' box-shadow: none !important; text-decoration: none !important;' +
		' font-size: 13px !important; font-weight: 500 !important; line-height: 1 !important;' +
		' white-space: nowrap; cursor: pointer; vertical-align: middle;' +
		' transition: background-color .15s ease, border-color .15s ease, color .15s ease, opacity .15s ease }',
	'button.frpc-btn:not(:disabled):hover, a.frpc-btn:hover {' +
		' border-color: var(--primary-color-high, #2563eb) !important;' +
		' color: var(--primary-color-high, #2563eb) !important;' +
		' background: color-mix(in srgb, var(--primary-color-high, #2563eb) 6%, var(--background-color-high, #fff)) !important }',
	'button.frpc-btn:focus-visible, a.frpc-btn:focus-visible {' +
		' outline: 2px solid var(--primary-color-high, #2563eb); outline-offset: 2px }',
	'button.frpc-btn:disabled { opacity: .48 !important; cursor: not-allowed !important }',

	'button.frpc-btn-sm, a.frpc-btn-sm {' +
		' height: 28px !important; min-height: 28px !important; padding: 0 10px !important; font-size: 12.5px !important }',

	'button.frpc-btn-danger {' +
		' border-color: color-mix(in srgb, var(--error-color-high, #dc2626) 45%, transparent) !important;' +
		' background: color-mix(in srgb, var(--error-color-high, #dc2626) 8%, var(--background-color-high, #fff)) !important;' +
		' color: var(--error-color-high, #dc2626) !important }',
	'button.frpc-btn-danger:not(:disabled):hover {' +
		' border-color: var(--error-color-high, #dc2626) !important;' +
		' background: var(--error-color-high, #dc2626) !important;' +
		' color: #fff !important }',

	'input.frpc-input, select.frpc-select {' +
		' height: 30px !important; min-height: 30px !important; margin: 0 !important;' +
		' padding: 0 10px !important; line-height: 28px !important; box-sizing: border-box !important;' +
		' border: 1px solid var(--border-color-medium, #d4d4d8) !important; border-radius: 6px !important;' +
		' background: var(--background-color-high, #fff) !important;' +
		' color: var(--text-color-highest, inherit) !important;' +
		' font-size: 12.5px !important; box-shadow: none !important; vertical-align: middle }',
	'select.frpc-select { padding-right: 26px !important; line-height: 1.3 !important }',
	'input.frpc-input:focus, select.frpc-select:focus {' +
		' outline: none !important; border-color: var(--primary-color-high, #2563eb) !important;' +
		' box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary-color-high, #2563eb) 18%, transparent) !important }',

	'.frpc-switch { display: inline-flex; align-items: center; gap: 7px; margin: 0; padding: 0;' +
		' cursor: pointer; user-select: none; position: relative; font-size: 12.5px; line-height: 1 }',
	'.frpc-switch > input[type="checkbox"] {' +
		' position: absolute !important; opacity: 0 !important; width: 1px !important; height: 1px !important;' +
		' margin: 0 !important; padding: 0 !important; pointer-events: none }',
	'.frpc-switch-track { position: relative; display: inline-block; width: 34px; height: 19px; flex: none;' +
		' border-radius: 999px; background: var(--border-color-high, #cbd5e1); transition: background-color .18s ease }',
	'.frpc-switch-thumb { position: absolute; top: 2px; left: 2px; width: 15px; height: 15px;' +
		' border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0, 0, 0, .22); transition: transform .18s ease }',
	'.frpc-switch > input:checked + .frpc-switch-track { background: var(--primary-color-high, #2563eb) }',
	'.frpc-switch > input:checked + .frpc-switch-track .frpc-switch-thumb { transform: translateX(15px) }',
	'.frpc-switch > input:focus-visible + .frpc-switch-track {' +
		' outline: 2px solid var(--primary-color-high, #2563eb); outline-offset: 2px }',
	'.frpc-switch-label { font-size: 12.5px; font-weight: 500; color: var(--text-color-highest, inherit); white-space: nowrap }',

	/* === Top Capsule Instance Bar === */
	'.frpc-topbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap;' +
		' gap: 8px 12px; margin: 0 0 12px }',
	'.frpc-pills { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; flex: 1 1 auto; min-width: 0 }',
	'button.frpc-pill {' +
		' display: inline-flex !important; align-items: center; gap: 7px;' +
		' height: 32px !important; min-height: 32px !important; padding: 0 13px !important; margin: 0 !important;' +
		' box-sizing: border-box !important; border-radius: 999px !important;' +
		' border: 1px solid var(--border-color-medium, #d4d4d8) !important;' +
		' background: var(--background-color-high, #fff) !important; background-image: none !important;' +
		' color: var(--text-color-highest, inherit) !important; box-shadow: none !important; text-shadow: none !important;' +
		' font-size: 13px !important; font-weight: 500 !important; line-height: 1 !important;' +
		' cursor: pointer; white-space: nowrap;' +
		' transition: border-color .15s ease, background-color .15s ease, color .15s ease }',
	'button.frpc-pill:hover { border-color: var(--primary-color-high, #2563eb) !important }',
	'button.frpc-pill.active {' +
		' border-color: var(--primary-color-high, #2563eb) !important;' +
		' color: var(--primary-color-high, #2563eb) !important; font-weight: 600 !important;' +
		' background: color-mix(in srgb, var(--primary-color-high, #2563eb) 10%, var(--background-color-high, #fff)) !important }',

	/* === Page Specific: Log Card Header, Sub-toolbar, Stream & Empty === */
	'.frpc-log-title { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0 }',
	'.frpc-log-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-left: auto }',
	'.frpc-log-sep { width: 1px; height: 18px; margin: 0 2px; background: var(--border-color-medium, #d4d4d8); flex: none }',

	'.frpc-log-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;' +
		' gap: 8px 12px; padding: 8px 14px; background: var(--background-color-high, #fff);' +
		' border-bottom: 1px solid var(--border-color-low, #e5e5e5) }',
	'.frpc-log-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; flex: 1 1 260px; min-width: 0 }',
	'.frpc-log-filters select.frpc-select { width: auto !important; min-width: 118px; max-width: 190px }',
	'.frpc-log-filters input.frpc-input { width: auto !important; flex: 1 1 160px; min-width: 130px; max-width: 260px }',
	'.frpc-log-toggles { display: flex; flex-wrap: wrap; align-items: center; gap: 12px }',

	'.frpc-log-body { box-sizing: border-box; width: 100%; height: 340px; min-height: 200px; max-height: 620px;' +
		' resize: vertical; overflow: auto; padding: 8px 0; scrollbar-width: thin;' +
		' background: var(--background-color-high, #fff);' +
		' font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;' +
		' font-size: 12.5px; line-height: 1.65; color: var(--text-color-highest, #000) }',
	'.frpc-log-line { display: flex; gap: 12px; padding: 0 14px; white-space: pre }',
	'.frpc-log-body.wrap .frpc-log-line { white-space: pre-wrap; word-break: break-all }',
	'.frpc-log-line:hover { background: var(--background-color-medium, #f5f5f5) }',
	'.frpc-log-line > .t, .frpc-log-line > .src { flex: none; color: var(--text-color-medium, #6b7280) }',
	'.frpc-log-line > .lv { flex: none; width: 5ch }',
	'.frpc-log-line > .msg { flex: 1 1 auto; min-width: 0 }',
	'.frpc-log-line.lv-I > .lv { color: var(--primary-color-high, #2563eb) }',
	'.frpc-log-line.lv-D > .lv, .frpc-log-line.lv-T > .lv { color: var(--text-color-medium, #6b7280) }',
	'.frpc-log-line.lv-W { background: color-mix(in srgb, var(--warn-color-high, #efbd0b) 14%, transparent) }',
	'.frpc-log-line.lv-W > .lv { font-weight: 700 }',
	'.frpc-log-line.lv-E { background: color-mix(in srgb, var(--error-color-high, #f62b12) 10%, transparent) }',
	'.frpc-log-line.lv-E > .lv, .frpc-log-line.lv-E > .msg { color: var(--error-color-medium, #dc2626); font-weight: 700 }',
	'.frpc-log-line mark { background: color-mix(in srgb, var(--warn-color-high, #efbd0b) 45%, transparent); color: inherit; border-radius: 2px }',
	'.frpc-log-empty { padding: 56px 16px; text-align: center; color: var(--text-color-medium, #6b7280); white-space: normal }',

	'.frpc-log-foot-right { display: inline-flex; align-items: center; gap: 10px }',
	'.frpc-log-tag { opacity: .85 }',
	'button.frpc-log-link {' +
		' border: 0 !important; padding: 2px 6px !important; margin: 0 !important; height: auto !important; min-height: 0 !important;' +
		' background: transparent !important; border-radius: 4px !important; box-shadow: none !important;' +
		' color: var(--primary-color-high, #2563eb) !important; font-size: 12px !important; font-weight: 500 !important;' +
		' line-height: 1.4 !important; cursor: pointer }',
	'button.frpc-log-link:hover { background: color-mix(in srgb, var(--primary-color-high, #2563eb) 10%, transparent) !important }',

	'.frpc-empty { padding: 40px 20px; text-align: center; border-radius: 8px;' +
		' border: 1px dashed var(--border-color-medium, #d4d4d8);' +
		' background: var(--background-color-high, #fff); color: var(--text-color-medium, #6b7280) }',
	'.frpc-empty-title { margin: 0 0 12px; font-size: 15px; font-weight: 600; color: var(--text-color-highest, inherit) }',

	'@media (max-width: 720px) {',
	'  .frpc-log-line > .src { display: none }',
	'  .frpc-log-filters input.frpc-input { max-width: none; flex: 1 1 140px }',
	'  .frpc-log-actions { width: 100%; margin-left: 0; justify-content: flex-start }',
	'}'
].join('\n');

function getStatusInfo(statusMap, sid, isEnabled) {
	var inst = statusMap && statusMap[CONF] && statusMap[CONF].instances,
	    i = inst ? inst[sid] : null;

	if (i && i.running)
		return { state: 'ok', badgeText: _('Running') + ' · PID ' + i.pid };
	if (isEnabled)
		return { state: 'err', badgeText: _('Not running') };
	return { state: 'off', badgeText: _('Disabled') };
}

function copyText(text, btn, idleLabel, doneLabel) {
	var finish = function () {
		if (!btn)
			return;
		btn.textContent = doneLabel;
		window.setTimeout(function () { btn.textContent = idleLabel; }, 1500);
	};

	if (navigator.clipboard && window.isSecureContext)
		return navigator.clipboard.writeText(text).then(finish);

	var ta = E('textarea', { 'style': 'position:fixed; left:-9999px; opacity:0' }, text);
	document.body.appendChild(ta);
	ta.select();
	try { document.execCommand('copy'); } catch (e) {}
	document.body.removeChild(ta);
	finish();
	return Promise.resolve();
}

function loadClearedMap() {
	try {
		return JSON.parse(sessionStorage.getItem(CLEAR_STORE_KEY)) || {};
	} catch (e) {
		return {};
	}
}

function saveClearedMap(map) {
	try {
		sessionStorage.setItem(CLEAR_STORE_KEY, JSON.stringify(map));
	} catch (e) {}
}

function loadSavedTarget() {
	var h = '';
	try { h = decodeURIComponent((window.location.hash || '').replace(/^#/, '')); } catch (e) {}
	if (h)
		return h;
	try { return sessionStorage.getItem(INST_STORE_KEY) || ''; } catch (e) { return ''; }
}

function saveTarget(sid) {
	try {
		if (sid)
			sessionStorage.setItem(INST_STORE_KEY, sid);
	} catch (e) {}
}

function parseLogLine(l) {
	var m = l.match(/^\w+ (\w+ +\d+ [\d:]+) \d+ \w+\.(\w+) [^:]+: (.*)$/), msg, f;
	if (!m)
		return { t: '', lv: 'I', src: '', msg: l, raw: l };
	msg = m[3].replace(/\x1b?\[[0-9;]+m/g, '')
		.replace(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d+ /, '');
	f = msg.match(/^\[([TDIWE])\] (?:\[([^\]]+\.go:\d+)\] )?(.*)$/);
	return {
		t: m[1],
		lv: f ? f[1] : (SYSLOG_LEVEL[m[2]] || 'I'),
		src: f && f[2] ? f[2] : '',
		msg: f ? f[3] : msg,
		raw: m[1] + '  ' + msg
	};
}

// logd 是环形 FIFO 缓冲: 清空视图后, 找出 clearedRaw 的最长后缀与新日志前缀重叠处, 只显示其后的新日志
function sliceAfterClear(rawLines, clearedRaw) {
	var max = Math.min(rawLines.length, clearedRaw.length),
	    base = clearedRaw.length,
	    m, i, ok;
	for (m = max; m > 0; m--) {
		if (clearedRaw[base - m] !== rawLines[0])
			continue;
		ok = true;
		for (i = 1; i < m; i++) {
			if (clearedRaw[base - m + i] !== rawLines[i]) {
				ok = false;
				break;
			}
		}
		if (ok)
			return rawLines.slice(m);
	}
	return rawLines;
}

function highlight(text, q) {
	if (!q)
		return text;
	var out = [], lower = text.toLowerCase(), ql = q.toLowerCase(), i = 0, j;
	while ((j = lower.indexOf(ql, i)) >= 0) {
		out.push(text.substring(i, j), E('mark', {}, text.substr(j, q.length)));
		i = j + q.length;
	}
	out.push(text.substring(i));
	return out;
}

function downloadText(text, filename) {
	var blob = new Blob([ text + '\n' ], { type: 'text/plain' }),
	    a = E('a', { 'href': URL.createObjectURL(blob), 'download': filename });
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	URL.revokeObjectURL(a.href);
}

return view.extend({
	load: function () {
		return Promise.all([
			callServiceList(CONF),
			uci.load(CONF)
		]);
	},

	render: function (data) {
		var statusMap = data[0],
		    sections = uci.sections(CONF, 'instance').map(function (s) { return s['.name']; }),
		    clearedMap = loadClearedMap(),
		    states = {};

		if (!sections.length) {
			return E([
				E('style', {}, CSS),
				E('h2', {}, _('EasyFrpc')),
				E('div', { 'class': 'cbi-map-descr' }, _('View live logs of each frpc instance.')),
				E('div', { 'class': 'frpc-shell' }, [
					E('div', { 'class': 'frpc-empty' }, [
						E('div', { 'class': 'frpc-empty-title' }, _('No instances yet')),
						E('a', {
							'class': 'frpc-btn frpc-btn-primary',
							'href': L.url('admin/services/easyfrpc/config')
						}, _('Configuration'))
					])
				])
			]);
		}

		var initTarget = loadSavedTarget(),
		    currentTarget = sections.indexOf(initTarget) >= 0 ? initTarget : sections[0],
		    uiOpts = { level: 0, q: '', follow: true, wrap: false };

		saveTarget(currentTarget);

		function isEnabled(sid) {
			return uci.get(CONF, sid, 'enabled') == '1';
		}

		function getState(sid) {
			if (!states[sid]) {
				states[sid] = {
					lines: [],
					rawLines: [],
					clearedRaw: Array.isArray(clearedMap[sid]) && clearedMap[sid].length ? clearedMap[sid] : null,
					text: null
				};
			}
			return states[sid];
		}

		function setCleared(sid, rawLines) {
			var st = getState(sid);
			if (rawLines && rawLines.length) {
				st.clearedRaw = rawLines.slice();
				clearedMap[sid] = st.clearedRaw;
			} else {
				st.clearedRaw = null;
				delete clearedMap[sid];
			}
			saveClearedMap(clearedMap);
		}

		function visibleLines(st) {
			var q = uiOpts.q.toLowerCase();
			return st.lines.filter(function (x) {
				return LEVEL_RANK[x.lv] >= uiOpts.level && (!q || x.raw.toLowerCase().indexOf(q) >= 0);
			});
		}

		var pillsEl = E('div', { 'class': 'frpc-pills', 'role': 'tablist' }),
		    titleEl = E('h3'),
		    statusWrap = E('span'),
		    body = E('div', { 'class': 'frpc-log-body' }),
		    countEl = E('span'),
		    tagEl = E('span', { 'class': 'frpc-log-tag frpc-mono' }),
		    restoreBtn, clearBtn, copyBtn, followCb;

		function syncStatusUi() {
			sections.forEach(function (sid) {
				var info = getStatusInfo(statusMap, sid, isEnabled(sid)),
				    dot = pillsEl.querySelector('[data-pill-dot="' + sid + '"]');
				if (dot)
					dot.className = 'frpc-dot frpc-dot-' + info.state;
			});

			var curInfo = getStatusInfo(statusMap, currentTarget, isEnabled(currentTarget));
			dom.content(statusWrap, E('span', { 'class': 'frpc-badge frpc-badge-' + curInfo.state }, curInfo.badgeText));
		}

		function renderPills() {
			dom.content(pillsEl, sections.map(function (sid) {
				var info = getStatusInfo(statusMap, sid, isEnabled(sid)),
				    active = (currentTarget === sid);

				return E('button', {
					'type': 'button',
					'role': 'tab',
					'aria-selected': active ? 'true' : 'false',
					'class': 'frpc-pill' + (active ? ' active' : ''),
					'click': function (ev) {
						ev.preventDefault();
						selectTarget(sid);
					}
				}, [
					E('span', { 'class': 'frpc-dot frpc-dot-' + info.state, 'data-pill-dot': sid }),
					sid
				]);
			}));
		}

		function renderBody() {
			var st = getState(currentTarget),
			    lines = visibleLines(st);

			titleEl.textContent = currentTarget;
			syncStatusUi();

			body.classList.toggle('wrap', uiOpts.wrap);
			dom.content(body, lines.length ? lines.map(function (x) {
				return E('div', { 'class': 'frpc-log-line lv-' + x.lv }, [
					E('span', { 'class': 't' }, x.t),
					E('span', { 'class': 'lv' }, LEVEL_NAME[x.lv]),
					x.src ? E('span', { 'class': 'src' }, x.src) : '',
					E('span', { 'class': 'msg' }, highlight(x.msg, uiOpts.q))
				]);
			}) : E('div', { 'class': 'frpc-log-empty' },
				st.text == null ? _('Loading…')
					: st.lines.length ? _('No matching log lines')
					: st.clearedRaw ? _('Log view cleared') : _('No logs yet')));

			countEl.textContent = _('Showing %d of %d lines').format(lines.length, st.lines.length);
			tagEl.textContent = 'frpc-' + currentTarget;
			clearBtn.disabled = !st.lines.length;
			restoreBtn.classList.toggle('frpc-hidden', !st.clearedRaw);
			if (uiOpts.follow)
				body.scrollTop = body.scrollHeight;
		}

		function applyLines(sid) {
			var st = getState(sid), effective;
			if (st.clearedRaw && st.clearedRaw.length) {
				effective = sliceAfterClear(st.rawLines, st.clearedRaw);
				if (effective === st.rawLines)
					setCleared(sid, null);
			} else {
				effective = st.rawLines;
			}
			st.lines = effective.slice(-LOG_LINES).map(parseLogLine);
		}

		function refreshLog(sid) {
			return L.resolveDefault(fs.exec('/sbin/logread', [ '-e', '^frpc-' + sid + '\\[' ]), {}).then(function (res) {
				var st = getState(sid), text = res.stdout || '';
				if (text === st.text)
					return;
				st.text = text;
				st.rawLines = text.split('\n').filter(function (l) { return l; });
				applyLines(sid);
				if (sid === currentTarget)
					renderBody();
			});
		}

		function refreshAll() {
			return Promise.all([
				refreshLog(currentTarget),
				callServiceList(CONF).then(function (res) {
					statusMap = res;
					syncStatusUi();
				})
			]);
		}

		function selectTarget(sid) {
			currentTarget = sid;
			saveTarget(sid);
			if (window.location.hash) {
				try { window.history.replaceState(null, '', '#' + encodeURIComponent(sid)); } catch (e) {}
			}
			renderPills();
			renderBody();
			refreshLog(sid);
		}

		body.addEventListener('scroll', function () {
			uiOpts.follow = body.scrollTop + body.clientHeight >= body.scrollHeight - 4;
			followCb.checked = uiOpts.follow;
		});

		followCb = E('input', {
			'type': 'checkbox',
			'role': 'switch',
			'checked': uiOpts.follow ? '' : null,
			'change': function (ev) {
				uiOpts.follow = ev.target.checked;
				if (uiOpts.follow)
					body.scrollTop = body.scrollHeight;
			}
		});

		copyBtn = E('button', {
			'type': 'button',
			'class': 'frpc-btn frpc-btn-sm',
			'click': function (ev) {
				ev.preventDefault();
				var text = visibleLines(getState(currentTarget)).map(function (x) { return x.raw; }).join('\n');
				copyText(text, copyBtn, _('Copy'), _('Copied'));
			}
		}, _('Copy'));

		clearBtn = E('button', {
			'type': 'button',
			'class': 'frpc-btn frpc-btn-sm frpc-btn-danger',
			'title': _('Clear displayed logs without erasing router system log'),
			'disabled': '',
			'click': function (ev) {
				ev.preventDefault();
				var st = getState(currentTarget);
				if (!st.lines.length)
					return;
				setCleared(currentTarget, st.rawLines);
				st.lines = [];
				renderBody();
			}
		}, _('Clear log'));

		restoreBtn = E('button', {
			'type': 'button',
			'class': 'frpc-log-link frpc-hidden',
			'click': function (ev) {
				ev.preventDefault();
				setCleared(currentTarget, null);
				applyLines(currentTarget);
				renderBody();
			}
		}, _('Show full history'));

		renderPills();
		renderBody();

		poll.add(refreshAll, 3);
		window.setTimeout(function () { refreshLog(currentTarget); }, 0);

		return E([
			E('style', {}, CSS),
			E('h2', {}, _('EasyFrpc')),
			E('div', { 'class': 'cbi-map-descr' }, _('View live logs of each frpc instance.')),
			E('div', { 'class': 'frpc-shell' }, [
				E('div', { 'class': 'frpc-topbar' }, [ pillsEl ]),
				E('div', { 'class': 'frpc-card' }, [
					E('div', { 'class': 'frpc-card-head' }, [
						E('div', { 'class': 'frpc-log-title' }, [
							titleEl,
							statusWrap
						]),
						E('div', { 'class': 'frpc-log-actions' }, [
							E('button', {
								'type': 'button',
								'class': 'frpc-btn frpc-btn-sm',
								'click': function (ev) {
									ev.preventDefault();
									saveTarget(currentTarget);
									window.location.href = L.url('admin/services/easyfrpc/config') + '#' + encodeURIComponent(currentTarget);
								}
							}, _('Configuration')),
							E('span', { 'class': 'frpc-log-sep', 'aria-hidden': 'true' }),
							copyBtn,
							E('button', {
								'type': 'button',
								'class': 'frpc-btn frpc-btn-sm',
								'click': function (ev) {
									ev.preventDefault();
									var text = visibleLines(getState(currentTarget)).map(function (x) { return x.raw; }).join('\n');
									downloadText(text, 'frpc-' + currentTarget + '.log');
								}
							}, _('Download')),
							clearBtn
						])
					]),
					E('div', { 'class': 'frpc-log-bar' }, [
						E('div', { 'class': 'frpc-log-filters' }, [
							E('select', {
								'class': 'frpc-select',
								'change': function (ev) {
									uiOpts.level = +ev.target.value;
									renderBody();
								}
							}, [
								E('option', { 'value': '0', 'selected': '' }, _('All levels')),
								E('option', { 'value': '2' }, _('Warnings and above')),
								E('option', { 'value': '3' }, _('Errors only'))
							]),
							E('input', {
								'type': 'search',
								'class': 'frpc-input',
								'placeholder': _('Search'),
								'input': function (ev) {
									uiOpts.q = ev.target.value;
									renderBody();
								}
							})
						]),
						E('div', { 'class': 'frpc-log-toggles' }, [
							E('label', { 'class': 'frpc-switch' }, [
								followCb,
								E('span', { 'class': 'frpc-switch-track', 'aria-hidden': 'true' }, [
									E('span', { 'class': 'frpc-switch-thumb' })
								]),
								E('span', { 'class': 'frpc-switch-label' }, _('Follow'))
							]),
							E('label', { 'class': 'frpc-switch' }, [
								E('input', {
									'type': 'checkbox',
									'role': 'switch',
									'change': function (ev) {
										uiOpts.wrap = ev.target.checked;
										renderBody();
									}
								}),
								E('span', { 'class': 'frpc-switch-track', 'aria-hidden': 'true' }, [
									E('span', { 'class': 'frpc-switch-thumb' })
								]),
								E('span', { 'class': 'frpc-switch-label' }, _('Wrap lines'))
							])
						])
					]),
					body,
					E('div', { 'class': 'frpc-card-foot' }, [
						countEl,
						E('div', { 'class': 'frpc-log-foot-right' }, [ restoreBtn, tagEl ])
					])
				])
			])
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
