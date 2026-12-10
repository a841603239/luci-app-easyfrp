'use strict';
'require view';
'require uci';
'require rpc';
'require poll';
'require dom';
'require fs';
'require ui';

var callServiceList = rpc.declare({
	object: 'service',
	method: 'list',
	params: [ 'name' ],
	expect: { '': {} }
});

var CONF = 'easyfrpc';
var CONFDIR = '/etc/easyfrpc/';
var CTL = '/usr/libexec/easyfrpc/ctl';
var NAME_RE = /^[A-Za-z0-9_]+$/;
var INST_STORE_KEY = 'easyfrpc-inst';

var EXAMPLE_TOML = [
	'# https://github.com/fatedier/frp/blob/dev/conf/frpc_full_example.toml',
	'serverAddr = "x.x.x.x"',
	'serverPort = 7000',
	'auth.token = "change-me"',
	'log.disablePrintColor = true',
	'',
	'[[proxies]]',
	'name = "ssh"',
	'type = "tcp"',
	'localIP = "127.0.0.1"',
	'localPort = 22',
	'remotePort = 6000'
].join('\n');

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
	'.frpc-badge-warn { color: var(--warn-color-high, #d97706); background: color-mix(in srgb, var(--warn-color-high, #f59e0b) 18%, transparent) }',
	'.frpc-badge-warn::before { background: var(--warn-color-high, #f59e0b) }',

	/* === Controls (Buttons, Inputs, Toggle Switch) === */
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

	'button.frpc-btn-primary, a.frpc-btn-primary {' +
		' border-color: var(--primary-color-high, #2563eb) !important;' +
		' background: var(--primary-color-high, #2563eb) !important;' +
		' color: #fff !important }',
	'button.frpc-btn-primary:not(:disabled):hover, a.frpc-btn-primary:hover {' +
		' border-color: var(--primary-color-medium, #1d4ed8) !important;' +
		' background: var(--primary-color-medium, #1d4ed8) !important;' +
		' color: #fff !important }',

	'button.frpc-btn-danger, a.frpc-btn-danger {' +
		' border-color: color-mix(in srgb, var(--error-color-high, #dc2626) 45%, transparent) !important;' +
		' background: color-mix(in srgb, var(--error-color-high, #dc2626) 8%, var(--background-color-high, #fff)) !important;' +
		' color: var(--error-color-high, #dc2626) !important }',
	'button.frpc-btn-danger:not(:disabled):hover, a.frpc-btn-danger:hover {' +
		' border-color: var(--error-color-high, #dc2626) !important;' +
		' background: var(--error-color-high, #dc2626) !important;' +
		' color: #fff !important }',

	'input.frpc-input {' +
		' height: 32px !important; min-height: 32px !important; margin: 0 !important;' +
		' padding: 0 10px !important; line-height: 30px !important; box-sizing: border-box !important;' +
		' border: 1px solid var(--border-color-medium, #d4d4d8) !important; border-radius: 6px !important;' +
		' background: var(--background-color-high, #fff) !important;' +
		' color: var(--text-color-highest, inherit) !important;' +
		' font-size: 13px !important; box-shadow: none !important; vertical-align: middle }',
	'input.frpc-input:focus {' +
		' outline: none !important; border-color: var(--primary-color-high, #2563eb) !important;' +
		' box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary-color-high, #2563eb) 18%, transparent) !important }',
	'input.frpc-input.frpc-input-err {' +
		' border-color: var(--error-color-medium, #dc2626) !important;' +
		' box-shadow: 0 0 0 2px color-mix(in srgb, var(--error-color-medium, #dc2626) 15%, transparent) !important }',

	'.frpc-switch { display: inline-flex; align-items: center; gap: 7px; margin: 0; padding: 0;' +
		' cursor: pointer; user-select: none; position: relative; font-size: 13px; line-height: 1 }',
	'.frpc-switch.is-disabled { opacity: .5; cursor: not-allowed }',
	'.frpc-switch > input[type="checkbox"] {' +
		' position: absolute !important; opacity: 0 !important; width: 1px !important; height: 1px !important;' +
		' margin: 0 !important; padding: 0 !important; pointer-events: none }',
	'.frpc-switch-track { position: relative; display: inline-block; width: 36px; height: 20px; flex: none;' +
		' border-radius: 999px; background: var(--border-color-high, #cbd5e1); transition: background-color .18s ease }',
	'.frpc-switch-thumb { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px;' +
		' border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0, 0, 0, .22); transition: transform .18s ease }',
	'.frpc-switch > input:checked + .frpc-switch-track { background: var(--primary-color-high, #2563eb) }',
	'.frpc-switch > input:checked + .frpc-switch-track .frpc-switch-thumb { transform: translateX(16px) }',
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
	'.frpc-pill-dirty { width: 6px; height: 6px; border-radius: 50%; flex: none; background: var(--warn-color-high, #f59e0b) }',

	/* === Page Specific: Banner, Header, Editor, Empty & Modal === */
	'.frpc-cfg-warn { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap;' +
		' width: 100%; box-sizing: border-box; gap: 10px; padding: 10px 14px; margin: 0 0 12px; border-radius: 8px;' +
		' border: 1px solid color-mix(in srgb, var(--warn-color-high, #f59e0b) 40%, transparent);' +
		' background: color-mix(in srgb, var(--warn-color-high, #f59e0b) 10%, transparent);' +
		' color: var(--text-color-highest, inherit); font-size: 13px; line-height: 1.5 }',
	'.frpc-cfg-warn-msg { flex: 1 1 260px; min-width: 0 }',

	'.frpc-cfg-title { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0 }',
	'.frpc-cfg-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-left: auto }',
	'.frpc-cfg-sep { width: 1px; height: 18px; margin: 0 4px; background: var(--border-color-medium, #d4d4d8); flex: none }',

	'textarea.frpc-cfg-editor {' +
		' display: block !important; width: 100% !important; max-width: none !important; box-sizing: border-box !important;' +
		' height: 340px; min-height: 200px; max-height: 620px; margin: 0 !important; padding: 12px 14px !important;' +
		' border: 0 !important; border-radius: 0 !important; box-shadow: none !important;' +
		' background: var(--background-color-high, #fff) !important; color: var(--text-color-highest, inherit) !important;' +
		' resize: vertical !important; overflow: auto; tab-size: 2; scrollbar-width: thin;' +
		' font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace !important;' +
		' font-size: 13px !important; line-height: 1.65 !important }',
	'textarea.frpc-cfg-editor:focus { outline: none !important; border: 0 !important; box-shadow: none !important }',

	'.frpc-cfg-foot-left, .frpc-cfg-foot-right { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0 }',
	'.frpc-cfg-path { word-break: break-all; font-size: 12px }',
	'button.frpc-cfg-link {' +
		' border: 0 !important; padding: 2px 6px !important; margin: 0 !important; height: auto !important; min-height: 0 !important;' +
		' background: transparent !important; border-radius: 4px !important; box-shadow: none !important;' +
		' color: var(--primary-color-high, #2563eb) !important; font-size: 12px !important; font-weight: 500 !important;' +
		' line-height: 1.4 !important; cursor: pointer }',
	'button.frpc-cfg-link:hover { background: color-mix(in srgb, var(--primary-color-high, #2563eb) 10%, transparent) !important }',

	'.frpc-empty { padding: 40px 20px; text-align: center; border-radius: 8px;' +
		' border: 1px dashed var(--border-color-medium, #d4d4d8);' +
		' background: var(--background-color-high, #fff); color: var(--text-color-medium, #6b7280) }',
	'.frpc-empty-title { margin: 0 0 6px; font-size: 15px; font-weight: 600; color: var(--text-color-highest, inherit) }',
	'.frpc-empty-desc { margin: 0 0 16px; font-size: 13px; line-height: 1.6 }',

	'.frpc-modal-desc { margin: 0 0 12px; font-size: 13px; line-height: 1.6; color: var(--text-color-high, inherit) }',
	'.frpc-modal-label { display: block; margin: 0 0 6px; font-size: 13px; font-weight: 600 }',
	'.frpc-modal-field { display: flex; align-items: center; gap: 8px; margin: 0 0 6px }',
	'.frpc-modal-field > input { flex: 1 1 auto; min-width: 0; width: 100% }',
	'.frpc-modal-check { display: inline-flex; align-items: center; gap: 7px; margin: 8px 0 2px;' +
		' font-size: 13px; cursor: pointer; user-select: none }',
	'.frpc-modal-check > input { margin: 0 !important }',
	'.frpc-modal-note { margin: 8px 0 0; font-size: 12.5px; line-height: 1.5; color: var(--text-color-medium, #6b7280) }',
	'.frpc-modal-err { color: var(--error-color-medium, #dc2626); font-size: 12.5px; min-height: 18px; margin: 4px 0 0 }',
	'.frpc-modal-btns { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px }',

	'@media (max-width: 640px) {',
	'  .frpc-cfg-actions { width: 100%; margin-left: 0; justify-content: flex-start }',
	'  .frpc-cfg-sep { display: none }',
	'  textarea.frpc-cfg-editor { height: 280px }',
	'}'
].join('\n');

function instDir(sid) {
	return CONFDIR + sid;
}

function confPath(sid) {
	return instDir(sid) + '/frpc.toml';
}

function normContent(c) {
	return (c || '').replace(/\r\n/g, '\n').trim();
}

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

function notifyError(err) {
	ui.addNotification(null, E('p', {}, err instanceof Error ? err.message : String(err)), 'error');
}

function commitUci() {
	return uci.save().then(function () {
		return uci.apply().catch(function (code) {
			if (code === 4)
				return;
			throw new Error(typeof code === 'number'
				? _('Operation failed') + ' (' + code + ')'
				: (code && code.message ? code.message : String(code)));
		});
	}).then(function () {
		uci.unload(CONF);
		return uci.load(CONF);
	});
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
		else
			sessionStorage.removeItem(INST_STORE_KEY);
	} catch (e) {}
}

return view.extend({
	load: function () {
		return Promise.all([
			callServiceList(CONF),
			uci.load(CONF).then(function () {
				var secs = uci.sections(CONF, 'instance');
				return Promise.all(secs.map(function (s) {
					var sid = s['.name'];
					return L.resolveDefault(fs.trimmed(confPath(sid)), '').then(function (c) {
						return {
							sid: sid,
							enabled: s.enabled == '1',
							conf: normContent(c)
						};
					});
				}));
			}),
			L.resolveDefault(fs.exec(CTL, [ 'info' ]), null)
		]);
	},

	render: function (data) {
		var readonly = typeof L.hasViewPermission === 'function' ? !L.hasViewPermission() : false,
		    statusMap = data[0],
		    loadedList = data[1] || [],
		    infoRes = data[2],
		    binaryMissing = infoRes && infoRes.code === 0 && !/^version=\S+/m.test(infoRes.stdout || ''),
		    sids = [],
		    states = {},
		    currentSid = '',
		    saving = false,
		    savedTimer = null;

		loadedList.forEach(function (item) {
			sids.push(item.sid);
			states[item.sid] = {
				savedEnabled: item.enabled,
				enabled: item.enabled,
				savedConf: item.conf,
				conf: item.conf,
				scrollTop: 0
			};
		});

		var initTarget = loadSavedTarget();
		currentSid = sids.indexOf(initTarget) >= 0 ? initTarget : (sids[0] || '');
		saveTarget(currentSid);

		function isDirty(sid) {
			var st = states[sid];
			return !!st && (st.enabled !== st.savedEnabled || normContent(st.conf) !== st.savedConf);
		}

		var pillsEl = E('div', { 'class': 'frpc-pills', 'role': 'tablist' }),
		    topBarEl, emptyEl, cardEl,
		    titleEl = E('h3'),
		    statusWrap = E('span'),
		    dirtyBadge = E('span', { 'class': 'frpc-badge frpc-badge-warn frpc-hidden' }, _('Unsaved')),
		    enableCb, restartBtn, renameBtn, deleteBtn,
		    ta, pathEl = E('span', { 'class': 'frpc-cfg-path frpc-mono' }),
		    copyPathBtn, tplBtn, lineCountEl = E('span'),
		    resetBtn, saveBtn;

		function updateLineMeta() {
			var text = ta.value || '',
			    lines = text ? text.split('\n').length : 0;
			lineCountEl.textContent = _('%d lines').format(lines);
			tplBtn.classList.toggle('frpc-hidden', readonly || text.trim().length > 0);
		}

		function renderPills() {
			dom.content(pillsEl, sids.map(function (sid) {
				var st = states[sid],
				    info = getStatusInfo(statusMap, sid, st.savedEnabled),
				    active = (sid === currentSid),
				    dirty = isDirty(sid);

				return E('button', {
					'type': 'button',
					'role': 'tab',
					'aria-selected': active ? 'true' : 'false',
					'class': 'frpc-pill' + (active ? ' active' : ''),
					'click': function (ev) {
						ev.preventDefault();
						selectInstance(sid);
					}
				}, [
					E('span', { 'class': 'frpc-dot frpc-dot-' + info.state, 'data-pill-dot': sid }),
					sid,
					E('span', {
						'class': 'frpc-pill-dirty' + (dirty ? '' : ' frpc-hidden'),
						'data-pill-dirty': sid,
						'title': _('Unsaved')
					})
				]);
			}));
		}

		function syncDirtyUi(sid) {
			var dirty = isDirty(sid),
			    pillDot = pillsEl.querySelector('[data-pill-dirty="' + sid + '"]');

			if (pillDot)
				pillDot.classList.toggle('frpc-hidden', !dirty);

			if (sid !== currentSid)
				return;

			dirtyBadge.classList.toggle('frpc-hidden', !dirty);
			resetBtn.classList.toggle('frpc-hidden', !dirty || readonly);
			resetBtn.disabled = !dirty || saving || readonly;

			if (!saving && savedTimer === null)
				saveBtn.textContent = _('Save & Apply');
			saveBtn.disabled = !dirty || saving || readonly;
		}

		function syncStatusUi() {
			sids.forEach(function (sid) {
				var st = states[sid],
				    info = getStatusInfo(statusMap, sid, st.savedEnabled),
				    dot = pillsEl.querySelector('[data-pill-dot="' + sid + '"]');
				if (dot)
					dot.className = 'frpc-dot frpc-dot-' + info.state;
			});

			if (currentSid && states[currentSid]) {
				var cur = states[currentSid],
				    curInfo = getStatusInfo(statusMap, currentSid, cur.savedEnabled);
				dom.content(statusWrap, E('span', { 'class': 'frpc-badge frpc-badge-' + curInfo.state }, curInfo.badgeText));
				restartBtn.disabled = readonly || saving || !cur.savedEnabled;
				restartBtn.title = !cur.savedEnabled ? _('Enable and save this instance before restarting') : '';
			}
		}

		function syncShellVisibility() {
			var hasAny = sids.length > 0;
			topBarEl.classList.toggle('frpc-hidden', !hasAny);
			cardEl.classList.toggle('frpc-hidden', !hasAny);
			emptyEl.classList.toggle('frpc-hidden', hasAny);
		}

		function loadCard(sid) {
			syncShellVisibility();
			if (!sid || !states[sid])
				return;

			var st = states[sid];
			if (savedTimer !== null) {
				window.clearTimeout(savedTimer);
				savedTimer = null;
			}
			saveBtn.textContent = _('Save & Apply');

			titleEl.textContent = sid;
			pathEl.textContent = confPath(sid);
			enableCb.checked = st.enabled;
			enableCb.setAttribute('aria-checked', st.enabled ? 'true' : 'false');
			ta.value = st.conf;
			ta.scrollTop = st.scrollTop || 0;

			updateLineMeta();
			syncStatusUi();
			syncDirtyUi(sid);
		}

		function selectInstance(sid) {
			if (!states[sid])
				return;
			if (currentSid && states[currentSid])
				states[currentSid].scrollTop = ta.scrollTop;

			currentSid = sid;
			saveTarget(sid);
			renderPills();
			loadCard(sid);
		}

		function refreshStatus() {
			return callServiceList(CONF).then(function (res) {
				statusMap = res;
				syncStatusUi();
			});
		}

		function saveInstance(sid) {
			var st = states[sid];
			if (!st || readonly || saving || !isDirty(sid))
				return Promise.resolve();

			var nextConf = normContent(st.conf),
			    nextEn = st.enabled,
			    confChanged = (nextConf !== st.savedConf),
			    enChanged = (nextEn !== st.savedEnabled),
			    p = Promise.resolve();

			if (savedTimer !== null) {
				window.clearTimeout(savedTimer);
				savedTimer = null;
			}

			saving = true;
			saveBtn.disabled = true;
			resetBtn.disabled = true;
			renameBtn.disabled = true;
			deleteBtn.disabled = true;
			restartBtn.disabled = true;
			saveBtn.textContent = _('Saving…');

			if (confChanged) {
				p = p.then(function () {
					return fs.exec(CTL, [ 'mkdir', sid ]);
				}).then(function (res) {
					if (res && res.code !== 0)
						throw new Error((res.stderr || '').trim() || _('Operation failed'));
					return fs.write(confPath(sid), nextConf ? nextConf + '\n' : '', 384);
				}).then(function () {
					st.savedConf = nextConf;
					st.conf = nextConf;
					if (currentSid === sid && normContent(ta.value) === nextConf) {
						ta.value = nextConf;
						updateLineMeta();
					}
				});
			}

			if (enChanged) {
				p = p.then(function () {
					uci.set(CONF, sid, 'enabled', nextEn ? '1' : '0');
					return commitUci();
				}).then(function () {
					st.savedEnabled = nextEn;
				});
			}

			return p.then(function () {
				return fs.exec('/etc/init.d/' + CONF, [ 'reload' ]);
			}).then(function () {
				return new Promise(function (resolve) { window.setTimeout(resolve, 800); });
			}).then(refreshStatus).then(function () {
				saving = false;
				renameBtn.disabled = readonly;
				deleteBtn.disabled = readonly;
				syncStatusUi();
				saveBtn.textContent = _('Saved');
				savedTimer = window.setTimeout(function () {
					savedTimer = null;
					if (!saving)
						saveBtn.textContent = _('Save & Apply');
				}, 1500);
				syncDirtyUi(sid);
			}).catch(function (err) {
				saving = false;
				renameBtn.disabled = readonly;
				deleteBtn.disabled = readonly;
				saveBtn.textContent = _('Save & Apply');
				syncStatusUi();
				syncDirtyUi(sid);
				notifyError(err);
			});
		}

		function resetInstance(sid) {
			var st = states[sid];
			if (!st || readonly || saving)
				return;
			st.enabled = st.savedEnabled;
			st.conf = st.savedConf;
			loadCard(sid);
		}

		function restartInstance(sid) {
			var st = states[sid];
			if (!st || readonly || !st.savedEnabled)
				return;
			restartBtn.disabled = true;
			restartBtn.textContent = _('Restarting…');
			return fs.exec('/etc/init.d/' + CONF, [ 'restart', sid ]).then(function () {
				return new Promise(function (resolve) { window.setTimeout(resolve, 1000); });
			}).then(refreshStatus).catch(notifyError).then(function () {
				restartBtn.textContent = _('Restart');
				syncStatusUi();
			});
		}

		function openAddModal() {
			var input, errEl, exampleCb, submitBtn, cancelBtn;

			function validate(name) {
				if (!name)
					return _('Please enter an instance name.');
				if (!NAME_RE.test(name))
					return _('Instance names may only contain letters, digits and underscores');
				if (states[name] || uci.get(CONF, name))
					return _('Instance %s already exists').format(name);
				return '';
			}

			function setErr(msg) {
				errEl.textContent = msg || '';
				input.classList.toggle('frpc-input-err', !!msg);
			}

			function submit(ev) {
				if (ev)
					ev.preventDefault();
				var name = input.value.trim(),
				    msg = validate(name);

				if (msg) {
					setErr(msg);
					input.focus();
					return;
				}

				var withExample = exampleCb.checked,
				    initConf = '';

				submitBtn.disabled = true;
				cancelBtn.disabled = true;
				setErr('');

				var step = withExample
					? fs.exec(CTL, [ 'mkdir', name ]).then(function (res) {
						if (res && res.code !== 0)
							throw new Error((res.stderr || '').trim() || _('Operation failed'));
						initConf = EXAMPLE_TOML;
						return fs.write(confPath(name), EXAMPLE_TOML + '\n', 384);
					})
					: L.resolveDefault(fs.trimmed(confPath(name)), '').then(function (c) {
						initConf = normContent(c);
					});

				step.then(function () {
					uci.add(CONF, 'instance', name);
					uci.set(CONF, name, 'enabled', '0');
					return commitUci();
				}).then(function () {
					sids.push(name);
					states[name] = {
						savedEnabled: false,
						enabled: false,
						savedConf: initConf,
						conf: initConf,
						scrollTop: 0
					};
					ui.hideModal();
					selectInstance(name);
					return refreshStatus();
				}).catch(function (err) {
					submitBtn.disabled = false;
					cancelBtn.disabled = false;
					setErr(err instanceof Error ? err.message : String(err));
				});
			}

			input = E('input', {
				'type': 'text',
				'class': 'frpc-input',
				'placeholder': _('Instance name, e.g. office'),
				'input': function () {
					var val = input.value.trim();
					setErr(val ? validate(val) : '');
				},
				'keydown': function (ev) { if (ev.key === 'Enter') submit(ev); }
			});
			exampleCb = E('input', { 'type': 'checkbox', 'checked': '' });
			errEl = E('div', { 'class': 'frpc-modal-err' });
			cancelBtn = E('button', { 'type': 'button', 'class': 'frpc-btn', 'click': ui.hideModal }, _('Cancel'));
			submitBtn = E('button', { 'type': 'button', 'class': 'frpc-btn frpc-btn-primary', 'click': submit }, _('Add instance'));

			ui.showModal(_('Add instance'), [
				E('label', { 'class': 'frpc-modal-label' }, _('Instance name')),
				E('div', { 'class': 'frpc-modal-field' }, [ input ]),
				errEl,
				E('label', { 'class': 'frpc-modal-check' }, [
					exampleCb,
					_('Fill with example frpc.toml configuration')
				]),
				E('p', { 'class': 'frpc-modal-note' },
					_('New instances start disabled until you enable and save them.')),
				E('div', { 'class': 'frpc-modal-btns' }, [ cancelBtn, submitBtn ])
			]);
			window.setTimeout(function () { input.focus(); }, 0);
		}

		function openRenameModal(sid) {
			var input, errEl, submitBtn, cancelBtn;

			function setErr(msg) {
				errEl.textContent = msg || '';
				input.classList.toggle('frpc-input-err', !!msg);
			}

			function submit(ev) {
				if (ev)
					ev.preventDefault();
				var next = input.value.trim();
				if (next === sid) {
					ui.hideModal();
					return;
				}
				if (!NAME_RE.test(next)) {
					setErr(_('Instance names may only contain letters, digits and underscores'));
					input.focus();
					return;
				}
				if (isDirty(sid)) {
					setErr(_('There are unapplied changes, save and apply them before renaming.'));
					return;
				}

				submitBtn.disabled = true;
				cancelBtn.disabled = true;
				setErr('');

				fs.exec(CTL, [ 'rename', sid, next ]).then(function (res) {
					if (res.code !== 0) {
						throw new Error({
							2: _('Instance names may only contain letters, digits and underscores'),
							3: _('Instance %s does not exist').format(sid),
							4: _('Instance %s already exists').format(next),
							5: _('%s already exists').format(instDir(next)),
							6: _('Failed to rename the UCI section')
						}[res.code] || (res.stderr || '').trim() || _('Rename failed'));
					}

					var idx = sids.indexOf(sid);
					if (idx >= 0)
						sids[idx] = next;
					states[next] = states[sid];
					delete states[sid];

					uci.unload(CONF);
					return uci.load(CONF).then(refreshStatus).then(function () {
						ui.hideModal();
						selectInstance(next);
					});
				}).catch(function (err) {
					submitBtn.disabled = false;
					cancelBtn.disabled = false;
					setErr(err instanceof Error ? err.message : String(err));
					input.focus();
				});
			}

			input = E('input', {
				'type': 'text',
				'class': 'frpc-input',
				'value': sid,
				'input': function () { setErr(''); },
				'keydown': function (ev) { if (ev.key === 'Enter') submit(ev); }
			});
			errEl = E('div', { 'class': 'frpc-modal-err' });
			cancelBtn = E('button', { 'type': 'button', 'class': 'frpc-btn', 'click': ui.hideModal }, _('Cancel'));
			submitBtn = E('button', { 'type': 'button', 'class': 'frpc-btn frpc-btn-primary', 'click': submit }, _('Rename'));

			ui.showModal(_('Rename instance'), [
				E('p', { 'class': 'frpc-modal-desc' }, _('Renaming takes effect immediately and renames the config directory too.')),
				E('label', { 'class': 'frpc-modal-label' }, _('New instance name')),
				E('div', { 'class': 'frpc-modal-field' }, [ input ]),
				errEl,
				E('div', { 'class': 'frpc-modal-btns' }, [ cancelBtn, submitBtn ])
			]);
			window.setTimeout(function () {
				input.focus();
				input.select();
			}, 0);
		}

		function openDeleteModal(sid) {
			var cancelBtn, delBtn;

			function confirmDelete() {
				cancelBtn.disabled = true;
				delBtn.disabled = true;

				uci.remove(CONF, sid);
				commitUci().then(function () {
					return fs.exec('/etc/init.d/' + CONF, [ 'reload' ]);
				}).then(function () {
					var idx = sids.indexOf(sid);
					if (idx >= 0)
						sids.splice(idx, 1);
					delete states[sid];

					currentSid = sids.length ? sids[Math.min(Math.max(idx, 0), sids.length - 1)] : '';
					saveTarget(currentSid);
					renderPills();
					loadCard(currentSid);
					ui.hideModal();
					return refreshStatus();
				}).catch(function (err) {
					ui.hideModal();
					notifyError(err);
				});
			}

			cancelBtn = E('button', { 'type': 'button', 'class': 'frpc-btn', 'click': ui.hideModal }, _('Cancel'));
			delBtn = E('button', { 'type': 'button', 'class': 'frpc-btn frpc-btn-danger', 'click': confirmDelete }, _('Delete'));

			ui.showModal(_('Delete instance'), [
				E('p', { 'class': 'frpc-modal-desc' },
					_('Delete instance "%s"? Its config directory %s will be kept on disk.').format(sid, instDir(sid))),
				E('div', { 'class': 'frpc-modal-btns' }, [ cancelBtn, delBtn ])
			]);
		}

		/* === Build View DOM === */
		enableCb = E('input', {
			'type': 'checkbox',
			'role': 'switch',
			'disabled': readonly ? '' : null,
			'change': function (ev) {
				if (!currentSid || !states[currentSid])
					return;
				var on = ev.target.checked;
				ev.target.setAttribute('aria-checked', on ? 'true' : 'false');
				states[currentSid].enabled = on;
				syncDirtyUi(currentSid);
			}
		});

		restartBtn = E('button', {
			'type': 'button',
			'class': 'frpc-btn frpc-btn-sm',
			'disabled': readonly ? '' : null,
			'click': function (ev) {
				ev.preventDefault();
				if (currentSid)
					restartInstance(currentSid);
			}
		}, _('Restart'));

		renameBtn = E('button', {
			'type': 'button',
			'class': 'frpc-btn frpc-btn-sm',
			'disabled': readonly ? '' : null,
			'click': function (ev) {
				ev.preventDefault();
				if (currentSid)
					openRenameModal(currentSid);
			}
		}, _('Rename'));

		deleteBtn = E('button', {
			'type': 'button',
			'class': 'frpc-btn frpc-btn-sm frpc-btn-danger',
			'disabled': readonly ? '' : null,
			'click': function (ev) {
				ev.preventDefault();
				if (currentSid)
					openDeleteModal(currentSid);
			}
		}, _('Delete'));

		copyPathBtn = E('button', {
			'type': 'button',
			'class': 'frpc-cfg-link',
			'click': function (ev) {
				ev.preventDefault();
				if (currentSid)
					copyText(confPath(currentSid), copyPathBtn, _('Copy path'), _('Copied'));
			}
		}, _('Copy path'));

		tplBtn = E('button', {
			'type': 'button',
			'class': 'frpc-cfg-link',
			'click': function (ev) {
				ev.preventDefault();
				if (!currentSid || !states[currentSid] || readonly)
					return;
				ta.value = EXAMPLE_TOML;
				states[currentSid].conf = ta.value;
				updateLineMeta();
				syncDirtyUi(currentSid);
				ta.focus();
			}
		}, _('Insert example'));

		ta = E('textarea', {
			'class': 'frpc-cfg-editor',
			'wrap': 'off',
			'spellcheck': 'false',
			'autocomplete': 'off',
			'autocapitalize': 'off',
			'readonly': readonly ? '' : null,
			'placeholder': 'serverAddr = "x.x.x.x"\nserverPort = 7000\nauth.token = "change-me"\n...',
			'input': function () {
				if (!currentSid || !states[currentSid])
					return;
				states[currentSid].conf = ta.value;
				updateLineMeta();
				syncDirtyUi(currentSid);
			},
			'keydown': function (ev) {
				if ((ev.ctrlKey || ev.metaKey) && (ev.key === 's' || ev.key === 'S')) {
					ev.preventDefault();
					if (currentSid && isDirty(currentSid) && !saving && !readonly)
						saveInstance(currentSid);
					return;
				}
				if (ev.key === 'Tab' && !readonly) {
					ev.preventDefault();
					var start = ta.selectionStart,
					    end = ta.selectionEnd;
					ta.value = ta.value.substring(0, start) + '  ' + ta.value.substring(end);
					ta.selectionStart = ta.selectionEnd = start + 2;
					if (currentSid && states[currentSid]) {
						states[currentSid].conf = ta.value;
						updateLineMeta();
						syncDirtyUi(currentSid);
					}
				}
			}
		});

		resetBtn = E('button', {
			'type': 'button',
			'class': 'frpc-btn frpc-btn-sm frpc-hidden',
			'click': function (ev) {
				ev.preventDefault();
				if (currentSid)
					resetInstance(currentSid);
			}
		}, _('Reset'));

		saveBtn = E('button', {
			'type': 'button',
			'class': 'frpc-btn frpc-btn-primary frpc-btn-sm',
			'disabled': '',
			'click': function (ev) {
				ev.preventDefault();
				if (currentSid)
					saveInstance(currentSid);
			}
		}, _('Save & Apply'));

		topBarEl = E('div', { 'class': 'frpc-topbar' }, [
			pillsEl,
			E('button', {
				'type': 'button',
				'class': 'frpc-btn frpc-btn-primary frpc-btn-sm',
				'disabled': readonly ? '' : null,
				'click': function (ev) {
					ev.preventDefault();
					openAddModal();
				}
			}, '+ ' + _('Add instance'))
		]);

		emptyEl = E('div', { 'class': 'frpc-empty' }, [
			E('div', { 'class': 'frpc-empty-title' }, _('No instances yet')),
			E('p', { 'class': 'frpc-empty-desc' },
				_('Create an instance to configure an independent frpc process and its frpc.toml file.')),
			E('button', {
				'type': 'button',
				'class': 'frpc-btn frpc-btn-primary',
				'disabled': readonly ? '' : null,
				'click': function (ev) {
					ev.preventDefault();
					openAddModal();
				}
			}, '+ ' + _('Add instance'))
		]);

		cardEl = E('div', { 'class': 'frpc-card' }, [
			E('div', { 'class': 'frpc-card-head' }, [
				E('div', { 'class': 'frpc-cfg-title' }, [
					titleEl,
					statusWrap,
					dirtyBadge
				]),
				E('div', { 'class': 'frpc-cfg-actions' }, [
					E('label', { 'class': 'frpc-switch' + (readonly ? ' is-disabled' : '') }, [
						enableCb,
						E('span', { 'class': 'frpc-switch-track', 'aria-hidden': 'true' }, [
							E('span', { 'class': 'frpc-switch-thumb' })
						]),
						E('span', { 'class': 'frpc-switch-label' }, _('Enable'))
					]),
					E('span', { 'class': 'frpc-cfg-sep', 'aria-hidden': 'true' }),
					restartBtn,
					E('button', {
						'type': 'button',
						'class': 'frpc-btn frpc-btn-sm',
						'click': function (ev) {
							ev.preventDefault();
							if (!currentSid)
								return;
							saveTarget(currentSid);
							window.location.href = L.url('admin/services/easyfrpc/log') + '#' + encodeURIComponent(currentSid);
						}
					}, _('Log')),
					renameBtn,
					deleteBtn
				])
			]),
			ta,
			E('div', { 'class': 'frpc-card-foot' }, [
				E('div', { 'class': 'frpc-cfg-foot-left' }, [
					pathEl,
					copyPathBtn,
					lineCountEl,
					tplBtn
				]),
				E('div', { 'class': 'frpc-cfg-foot-right' }, [
					resetBtn,
					saveBtn
				])
			])
		]);

		var shellChildren = [];
		if (binaryMissing) {
			shellChildren.push(E('div', { 'class': 'frpc-cfg-warn' }, [
				E('span', { 'class': 'frpc-cfg-warn-msg' },
					_('frpc binary is not installed yet. Upload an frpc binary or official .tar.gz release archive to run instances.')),
				E('a', {
					'class': 'frpc-btn frpc-btn-primary frpc-btn-sm',
					'href': L.url('admin/services/easyfrpc/binary')
				}, _('Go to Manual update'))
			]));
		}
		shellChildren.push(topBarEl, emptyEl, cardEl);

		renderPills();
		loadCard(currentSid);
		poll.add(refreshStatus, 5);

		return E([
			E('style', {}, CSS),
			E('h2', {}, _('EasyFrpc')),
			E('div', { 'class': 'cbi-map-descr' },
				_('Each instance runs as a separate frpc process with its config at /etc/easyfrpc/<name>/frpc.toml.') + ' ' +
				_('Instances whose settings changed are restarted automatically on save.')),
			E('div', { 'class': 'frpc-shell' }, shellChildren)
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
