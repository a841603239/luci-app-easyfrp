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

var CSS = [
	'.frpc-map, .frpc-map .cbi-section, .frpc-map .cbi-section-node { text-align: left }',
	'.frpc-map .cbi-tabmenu { justify-content: flex-start !important; text-align: left !important }',
	'i.frpc-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; vertical-align: middle; font-style: normal }',
	'i.frpc-dot-ok { background: #16a34a }',
	'i.frpc-dot-err { background: #dc2626 }',
	'i.frpc-dot-off { background: #9ca3af }',
	'.frpc-empty-box { padding: 14px; text-align: left }',
	'.frpc-log-wrap { padding: 12px 14px 14px; text-align: left }',
	'.frpc-log-body { box-sizing: border-box; width: 100%; height: 440px; min-height: 200px; resize: vertical; overflow: auto;' +
		' padding: 8px 0; border: 1px solid var(--border-color-medium, #ccc); border-radius: 4px; text-align: left;' +
		' background: var(--background-color-high, transparent);' +
		' font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace; font-size: 12.5px; line-height: 1.6 }',
	'.frpc-log-line { display: flex; gap: 12px; padding: 0 12px; white-space: pre; text-align: left }',
	'.frpc-log-line > .t, .frpc-log-line > .src { flex: none; opacity: .65 }',
	'.frpc-log-line > .lv { flex: none; width: 5ch }',
	'.frpc-log-line > .msg { flex: 1 1 auto; min-width: 0 }',
	'.frpc-log-line.lv-I > .lv { color: var(--primary-color-high, #2563eb) }',
	'.frpc-log-line.lv-D > .lv, .frpc-log-line.lv-T > .lv { opacity: .65 }',
	'.frpc-log-line.lv-W { background: rgba(245, 158, 11, .12) }',
	'.frpc-log-line.lv-W > .lv { color: #d97706; font-weight: 700 }',
	'.frpc-log-line.lv-E { background: rgba(220, 38, 38, .1) }',
	'.frpc-log-line.lv-E > .lv, .frpc-log-line.lv-E > .msg { color: #dc2626; font-weight: 700 }',
	'.frpc-log-empty { padding: 16px 12px; text-align: left; opacity: .7; white-space: normal }',
	'.frpc-log-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; margin-top: 10px }',
	'.frpc-log-meta { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 10px; font-size: 90%; opacity: .8 }',
	'.frpc-log-actions { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-left: auto }',
	'@media (max-width: 720px) { .frpc-log-line > .src { display: none } }'
].join('\n');

function getDotState(statusMap, sid, isEnabled) {
	var inst = statusMap && statusMap[CONF] && statusMap[CONF].instances,
	    i = inst ? inst[sid] : null;

	return (i && i.running) ? 'ok' : (isEnabled ? 'err' : 'off');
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
				E('div', { 'class': 'cbi-map frpc-map' }, [
					E('h2', {}, _('EasyFrpc')),
					E('div', { 'class': 'cbi-map-descr' }, _('View live logs of each frpc instance.')),
					E('div', { 'class': 'cbi-section' }, [
						E('div', { 'class': 'frpc-empty-box' }, [
							E('em', {}, _('No instances yet'))
						])
					])
				])
			]);
		}

		var initTarget = loadSavedTarget(),
		    currentTarget = sections.indexOf(initTarget) >= 0 ? initTarget : sections[0],
		    autoFollow = true;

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

		var tabMenuEl = E('ul', { 'class': 'cbi-tabmenu' }),
		    body = E('div', { 'class': 'frpc-log-body' }),
		    countEl = E('span'),
		    tagEl = E('code'),
		    clearBtn, copyBtn;

		body.addEventListener('scroll', function () {
			autoFollow = body.scrollTop + body.clientHeight >= body.scrollHeight - 6;
		});

		function renderTabs() {
			dom.content(tabMenuEl, sections.map(function (sid) {
				var dot = getDotState(statusMap, sid, isEnabled(sid)),
				    active = (currentTarget === sid);

				return E('li', { 'class': active ? 'cbi-tab' : 'cbi-tab-disabled' }, [
					E('a', {
						'href': '#',
						'click': function (ev) {
							ev.preventDefault();
							selectTarget(sid);
						}
					}, [
						E('i', { 'class': 'frpc-dot frpc-dot-' + dot, 'data-tab-dot': sid }),
						sid
					])
				]);
			}));
		}

		function renderBody() {
			var st = getState(currentTarget),
			    lines = st.lines;

			dom.content(body, lines.length ? lines.map(function (x) {
				return E('div', { 'class': 'frpc-log-line lv-' + x.lv }, [
					E('span', { 'class': 't' }, x.t),
					E('span', { 'class': 'lv' }, LEVEL_NAME[x.lv]),
					x.src ? E('span', { 'class': 'src' }, x.src) : '',
					E('span', { 'class': 'msg' }, x.msg)
				]);
			}) : E('div', { 'class': 'frpc-log-empty' },
				st.text == null ? _('Loading…')
					: st.clearedRaw ? _('Log view cleared') : _('No logs yet')));

			countEl.textContent = _('%d lines').format(lines.length);
			tagEl.textContent = 'frpc-' + currentTarget;
			clearBtn.disabled = !lines.length;
			if (autoFollow)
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
					tabMenuEl.querySelectorAll('[data-tab-dot]').forEach(function (el) {
						var sid = el.getAttribute('data-tab-dot');
						el.className = 'frpc-dot frpc-dot-' + getDotState(statusMap, sid, isEnabled(sid));
					});
				})
			]);
		}

		function selectTarget(sid) {
			currentTarget = sid;
			autoFollow = true;
			saveTarget(sid);
			if (window.location.hash) {
				try { window.history.replaceState(null, '', '#' + encodeURIComponent(sid)); } catch (e) {}
			}
			renderTabs();
			renderBody();
			refreshLog(sid);
		}

		clearBtn = E('button', {
			'type': 'button',
			'class': 'btn cbi-button cbi-button-remove',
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

		copyBtn = E('button', {
			'type': 'button',
			'class': 'btn cbi-button',
			'click': function (ev) {
				ev.preventDefault();
				var text = getState(currentTarget).lines.map(function (x) { return x.raw; }).join('\n');
				copyText(text, copyBtn, _('Copy'), _('Copied'));
			}
		}, _('Copy'));

		renderTabs();
		renderBody();

		poll.add(refreshAll, 3);
		window.setTimeout(function () { refreshLog(currentTarget); }, 0);

		return E([
			E('style', {}, CSS),
			E('div', { 'class': 'cbi-map frpc-map' }, [
				E('h2', {}, _('EasyFrpc')),
				E('div', { 'class': 'cbi-map-descr' }, _('View live logs of each frpc instance.')),
				E('div', { 'class': 'cbi-section' }, [
					tabMenuEl,
					E('div', { 'class': 'cbi-section-node' }, [
						E('div', { 'class': 'frpc-log-wrap' }, [
							body,
							E('div', { 'class': 'frpc-log-foot' }, [
								E('div', { 'class': 'frpc-log-meta' }, [
									tagEl,
									countEl
								]),
								E('div', { 'class': 'frpc-log-actions' }, [
									clearBtn,
									copyBtn,
									E('button', {
										'type': 'button',
										'class': 'btn cbi-button cbi-button-action',
										'click': function (ev) {
											ev.preventDefault();
											var text = getState(currentTarget).lines.map(function (x) { return x.raw; }).join('\n');
											downloadText(text, 'frpc-' + currentTarget + '.log');
										}
									}, _('Download'))
								])
							])
						])
					])
				])
			])
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
