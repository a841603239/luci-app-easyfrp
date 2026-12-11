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
	'.frpc-hidden { display: none !important }',
	'.frpc-map, .frpc-map .cbi-section, .frpc-map .cbi-section-node { text-align: left }',
	'.frpc-map .cbi-tabmenu { justify-content: flex-start !important; text-align: left !important }',
	'.frpc-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; padding: 10px 14px;' +
		' border-bottom: 1px solid var(--border-color-low, rgba(128, 128, 128, .15)); text-align: left }',
	'.frpc-row-label { width: 100px; flex: 0 0 100px; font-weight: 600; text-align: left; margin: 0 }',
	'.frpc-row-field { flex: 1 1 220px; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; text-align: left }',
	'.frpc-empty-box { padding: 14px; text-align: left }',
	'.frpc-empty-desc { margin: 6px 0 12px; opacity: .8 }',
	'i.frpc-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; vertical-align: middle; font-style: normal }',
	'i.frpc-dot-ok { background: #16a34a }',
	'i.frpc-dot-err { background: #dc2626 }',
	'i.frpc-dot-off { background: #9ca3af }',
	'.frpc-status-ok { color: #16a34a; font-weight: 700 }',
	'.frpc-status-err { color: #dc2626; font-weight: 700 }',
	'.frpc-status-off { opacity: .75; font-weight: 700 }',
	'.frpc-dirty-tag { margin-left: 8px; color: #d97706; font-weight: 600; font-size: 90% }',
	'.frpc-btns { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-start; gap: 8px }',
	'button.frpc-btn-blue { background: #2563eb !important; background-image: none !important; border-color: #2563eb !important; color: #fff !important; text-shadow: none !important }',
	'button.frpc-btn-blue:not(:disabled):hover { background: #1d4ed8 !important; border-color: #1d4ed8 !important; color: #fff !important }',
	'button.frpc-btn-orange { background: #d97706 !important; background-image: none !important; border-color: #d97706 !important; color: #fff !important; text-shadow: none !important }',
	'button.frpc-btn-orange:not(:disabled):hover { background: #b45309 !important; border-color: #b45309 !important; color: #fff !important }',
	'button.frpc-btn-red { background: #dc2626 !important; background-image: none !important; border-color: #dc2626 !important; color: #fff !important; text-shadow: none !important }',
	'button.frpc-btn-red:not(:disabled):hover { background: #b91c1c !important; border-color: #b91c1c !important; color: #fff !important }',
	'button.frpc-btn-blue:disabled, button.frpc-btn-orange:disabled, button.frpc-btn-red:disabled { opacity: .45 !important; cursor: not-allowed !important }',
	'.frpc-editor-box { padding: 12px 14px 14px; text-align: left }',
	'.frpc-editor-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-start; gap: 8px 12px; margin-top: 8px }',
	'.frpc-editor-meta { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 90%; opacity: .85 }',
	'.frpc-verify-ok { color: #16a34a; font-weight: 600; font-size: 90% }',
	'textarea.frpc-editor { display: block !important; width: 100% !important; max-width: 100% !important; min-height: 320px;' +
		' resize: vertical; box-sizing: border-box; margin: 0; text-align: left;' +
		' font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace; font-size: 13px; line-height: 1.6; tab-size: 2 }',
	'.frpc-verify-pre { margin: 6px 0 0; white-space: pre-wrap; word-break: break-word; text-align: left;' +
		' font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace; font-size: 12px }',
	'.frpc-modal-row { margin: 10px 0; text-align: left }',
	'.frpc-modal-check { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; user-select: none }',
	'.frpc-modal-check > input[type="checkbox"], .frpc-row-field > input[type="checkbox"] { margin: 0; width: 16px; height: 16px; cursor: pointer }',
	'.frpc-modal-err { color: #dc2626; min-height: 18px; margin-top: 4px; font-size: 90% }'
].join('\n');

function instDir(sid) {
	return CONFDIR + sid;
}

function confPath(sid) {
	return instDir(sid) + '/frpc.toml';
}

function tmpConfPath(sid) {
	return instDir(sid) + '/frpc.toml.tmp';
}

function stripAnsi(s) {
	return (s || '').replace(/\x1b\[[0-9;]*m/g, '').trim();
}

function normContent(c) {
	return (c || '').replace(/\r\n/g, '\n').trim();
}

function makeCheckbox(id, attrs) {
	var p = Object.assign({ 'id': id, 'type': 'checkbox', 'class': 'cbi-input-checkbox' }, attrs || {}),
	    cb = E('input', p);
	return {
		node: cb,
		input: cb
	};
}

function getStatusInfo(statusMap, sid, isEnabled) {
	var inst = statusMap && statusMap[CONF] && statusMap[CONF].instances,
	    i = inst ? inst[sid] : null;

	if (i && i.running)
		return { state: 'ok', text: _('Running') + ' (PID ' + i.pid + ')' };
	if (isEnabled)
		return { state: 'err', text: _('Not running') };
	return { state: 'off', text: _('Disabled') };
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
		    checking = false,
		    savedTimer = null,
		    okTimer = null;

		loadedList.forEach(function (item) {
			sids.push(item.sid);
			states[item.sid] = {
				savedEnabled: item.enabled,
				enabled: item.enabled,
				savedConf: item.conf,
				conf: item.conf,
				verifyErr: '',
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

		var tabMenuEl = E('ul', { 'class': 'cbi-tabmenu' }),
		    tabBodyEl, emptyNodeEl, pageActionsEl,
		    statusTextEl = E('span'),
		    dirtyTagEl = E('span', { 'class': 'frpc-dirty-tag frpc-hidden' }, '(' + _('Unsaved') + ')'),
		    enableField, enableCb,
		    restartBtn, renameBtn, deleteBtn,
		    verifyErrEl, verifyErrMsgEl = E('pre', { 'class': 'frpc-verify-pre' }),
		    verifyOkEl = E('span', { 'class': 'frpc-verify-ok frpc-hidden' }),
		    ta, pathEl = E('code'),
		    checkBtn, tplBtn, lineCountEl = E('span'),
		    resetBtn, saveBtn;

		function clearVerifyOk() {
			if (okTimer !== null) {
				window.clearTimeout(okTimer);
				okTimer = null;
			}
			verifyOkEl.classList.add('frpc-hidden');
		}

		function updateLineMeta() {
			var text = ta.value || '',
			    lines = text ? text.split('\n').length : 0;
			lineCountEl.textContent = _('%d lines').format(lines);
			tplBtn.classList.toggle('frpc-hidden', readonly || text.trim().length > 0);
		}

		function renderTabs() {
			var items = sids.map(function (sid) {
				var st = states[sid],
				    info = getStatusInfo(statusMap, sid, st.savedEnabled),
				    active = (sid === currentSid),
				    label = sid + (isDirty(sid) ? ' *' : '');

				return E('li', { 'class': active ? 'cbi-tab' : 'cbi-tab-disabled' }, [
					E('a', {
						'href': '#',
						'data-tab-link': sid,
						'click': function (ev) {
							ev.preventDefault();
							selectInstance(sid);
						}
					}, [
						E('i', { 'class': 'frpc-dot frpc-dot-' + info.state, 'data-tab-dot': sid }),
						label
					])
				]);
			});

			if (!readonly) {
				items.push(E('li', { 'class': 'cbi-tab-disabled' }, [
					E('a', {
						'href': '#',
						'click': function (ev) {
							ev.preventDefault();
							openAddModal();
						}
					}, '+ ' + _('Add instance'))
				]));
			}

			dom.content(tabMenuEl, items);
		}

		function syncVerifyErrUi(sid) {
			if (sid !== currentSid)
				return;
			var msg = (states[sid] && states[sid].verifyErr) || '';
			verifyErrMsgEl.textContent = msg;
			verifyErrEl.classList.toggle('frpc-hidden', !msg);
		}

		function setVerifyErr(sid, msg) {
			if (states[sid])
				states[sid].verifyErr = msg || '';
			syncVerifyErrUi(sid);
		}

		function syncDirtyUi(sid) {
			var dirty = isDirty(sid),
			    tabLink = tabMenuEl.querySelector('[data-tab-link="' + sid + '"]');

			if (tabLink && tabLink.lastChild)
				tabLink.lastChild.nodeValue = sid + (dirty ? ' *' : '');

			if (sid !== currentSid)
				return;

			dirtyTagEl.classList.toggle('frpc-hidden', !dirty);
			resetBtn.disabled = !dirty || saving || readonly;

			if (!saving && savedTimer === null)
				saveBtn.textContent = _('Save & Apply');
			saveBtn.disabled = !dirty || saving || readonly;
		}

		function syncStatusUi() {
			sids.forEach(function (sid) {
				var st = states[sid],
				    info = getStatusInfo(statusMap, sid, st.savedEnabled),
				    dot = tabMenuEl.querySelector('[data-tab-dot="' + sid + '"]');
				if (dot)
					dot.className = 'frpc-dot frpc-dot-' + info.state;
			});

			if (currentSid && states[currentSid]) {
				var cur = states[currentSid],
				    curInfo = getStatusInfo(statusMap, currentSid, cur.savedEnabled);
				statusTextEl.className = 'frpc-status-' + curInfo.state;
				statusTextEl.textContent = curInfo.text;
				restartBtn.disabled = readonly || saving || !cur.savedEnabled;
				restartBtn.title = !cur.savedEnabled ? _('Enable and save this instance before restarting') : '';
			}
		}

		function syncShellVisibility() {
			var hasAny = sids.length > 0;
			tabMenuEl.classList.toggle('frpc-hidden', !hasAny);
			tabBodyEl.classList.toggle('frpc-hidden', !hasAny);
			pageActionsEl.classList.toggle('frpc-hidden', !hasAny);
			emptyNodeEl.classList.toggle('frpc-hidden', hasAny);
		}

		function loadPane(sid) {
			syncShellVisibility();
			if (!sid || !states[sid])
				return;

			var st = states[sid];
			if (savedTimer !== null) {
				window.clearTimeout(savedTimer);
				savedTimer = null;
			}
			clearVerifyOk();
			saveBtn.textContent = _('Save & Apply');

			pathEl.textContent = confPath(sid);
			enableCb.checked = st.enabled;
			ta.value = st.conf;
			ta.scrollTop = st.scrollTop || 0;

			updateLineMeta();
			syncStatusUi();
			syncDirtyUi(sid);
			syncVerifyErrUi(sid);
		}

		function selectInstance(sid) {
			if (!states[sid])
				return;
			if (currentSid && states[currentSid])
				states[currentSid].scrollTop = ta.scrollTop;

			currentSid = sid;
			saveTarget(sid);
			renderTabs();
			loadPane(sid);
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

			if (nextEn && !nextConf) {
				setVerifyErr(sid, _('Configuration is empty. Fill in frpc.toml before enabling this instance.'));
				return Promise.resolve();
			}

			if (savedTimer !== null) {
				window.clearTimeout(savedTimer);
				savedTimer = null;
			}
			clearVerifyOk();
			setVerifyErr(sid, '');

			saving = true;
			saveBtn.disabled = true;
			saveBtn.classList.add('spinning');
			saveBtn.textContent = _('Saving…');
			resetBtn.disabled = true;
			checkBtn.disabled = true;
			renameBtn.disabled = true;
			deleteBtn.disabled = true;
			restartBtn.disabled = true;

			if (confChanged) {
				p = p.then(function () {
					return fs.exec(CTL, [ 'mkdir', sid ]);
				}).then(function (res) {
					if (res && res.code !== 0)
						throw new Error((res.stderr || '').trim() || _('Operation failed'));
					return fs.write(tmpConfPath(sid), nextConf ? nextConf + '\n' : '', 384);
				}).then(function () {
					return fs.exec(CTL, [ 'check', sid ]);
				}).then(function (res) {
					if (res && res.code !== 0) {
						var detail = stripAnsi(res.stderr || res.stdout);
						if (res.code === 21 || res.code === 22) {
							var vErr = new Error(detail || _('Configuration check failed'));
							vErr.isVerify = true;
							throw vErr;
						}
						throw new Error(detail || _('Operation failed'));
					}
					st.savedConf = nextConf;
					st.conf = nextConf;
					if (currentSid === sid && normContent(ta.value) === nextConf) {
						ta.value = nextConf;
						updateLineMeta();
					}
				});
			} else if (enChanged && nextEn) {
				p = p.then(function () {
					return fs.exec(CTL, [ 'check', sid ]);
				}).then(function (res) {
					if (res && res.code !== 0) {
						var detail = stripAnsi(res.stderr || res.stdout);
						if (res.code === 21 || res.code === 22) {
							var vErr = new Error(detail || _('Configuration check failed'));
							vErr.isVerify = true;
							throw vErr;
						}
						throw new Error(detail || _('Operation failed'));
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
				saveBtn.classList.remove('spinning');
				checkBtn.disabled = false;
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
				saveBtn.classList.remove('spinning');
				checkBtn.disabled = false;
				renameBtn.disabled = readonly;
				deleteBtn.disabled = readonly;
				saveBtn.textContent = _('Save & Apply');
				syncStatusUi();
				syncDirtyUi(sid);
				if (err && err.isVerify)
					setVerifyErr(sid, err.message);
				else
					notifyError(err);
			});
		}

		function resetInstance(sid) {
			var st = states[sid];
			if (!st || readonly || saving)
				return;
			st.enabled = st.savedEnabled;
			st.conf = st.savedConf;
			st.verifyErr = '';
			loadPane(sid);
		}

		function checkTomlFormat(sid) {
			var st = states[sid];
			if (!st || checking || saving)
				return Promise.resolve();

			var content = normContent(st.conf);
			clearVerifyOk();
			setVerifyErr(sid, '');

			if (!content) {
				setVerifyErr(sid, _('Configuration content is empty.'));
				return Promise.resolve();
			}

			checking = true;
			checkBtn.disabled = true;
			checkBtn.classList.add('spinning');
			checkBtn.textContent = _('Checking…');

			return fs.exec(CTL, [ 'mkdir', sid ]).then(function (res) {
				if (res && res.code !== 0)
					throw new Error((res.stderr || '').trim() || _('Operation failed'));
				return fs.write(tmpConfPath(sid), content + '\n', 384);
			}).then(function () {
				return fs.exec(CTL, [ 'test', sid ]);
			}).then(function (res) {
				if (res && res.code !== 0) {
					var detail = stripAnsi(res.stderr || res.stdout);
					if (res.code === 23) {
						setVerifyErr(sid, _('frpc binary is not installed yet. Upload an frpc binary or official .tar.gz release archive to run instances.'));
						return;
					}
					setVerifyErr(sid, detail || _('Configuration check failed'));
					return;
				}
				if (currentSid === sid) {
					verifyOkEl.textContent = '✓ ' + _('TOML format is valid');
					verifyOkEl.classList.remove('frpc-hidden');
					okTimer = window.setTimeout(function () {
						okTimer = null;
						verifyOkEl.classList.add('frpc-hidden');
					}, 3500);
				}
			}).catch(notifyError).then(function () {
				checking = false;
				checkBtn.disabled = false;
				checkBtn.classList.remove('spinning');
				checkBtn.textContent = _('Check TOML format');
			});
		}

		function restartInstance(sid) {
			var st = states[sid];
			if (!st || readonly || !st.savedEnabled)
				return;
			restartBtn.disabled = true;
			restartBtn.classList.add('spinning');
			restartBtn.textContent = _('Restarting…');
			return fs.exec('/etc/init.d/' + CONF, [ 'restart', sid ]).then(function () {
				return new Promise(function (resolve) { window.setTimeout(resolve, 1000); });
			}).then(refreshStatus).catch(notifyError).then(function () {
				restartBtn.classList.remove('spinning');
				restartBtn.textContent = _('Restart FRPC');
				syncStatusUi();
			});
		}

		function openAddModal() {
			var input, errEl, exBox, submitBtn, cancelBtn;

			function validate(name) {
				if (!name)
					return _('Please enter an instance name.');
				if (!NAME_RE.test(name))
					return _('Instance names may only contain letters, digits and underscores');
				if (states[name] || uci.get(CONF, name))
					return _('Instance %s already exists').format(name);
				return '';
			}

			function submit(ev) {
				if (ev)
					ev.preventDefault();
				var name = input.value.trim(),
				    msg = validate(name);

				if (msg) {
					errEl.textContent = msg;
					input.focus();
					return;
				}

				var withExample = exBox.input.checked,
				    initConf = '';

				submitBtn.disabled = true;
				submitBtn.classList.add('spinning');
				cancelBtn.disabled = true;
				errEl.textContent = '';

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
						verifyErr: '',
						scrollTop: 0
					};
					ui.hideModal();
					selectInstance(name);
					return refreshStatus();
				}).catch(function (err) {
					submitBtn.disabled = false;
					submitBtn.classList.remove('spinning');
					cancelBtn.disabled = false;
					errEl.textContent = err instanceof Error ? err.message : String(err);
				});
			}

			input = E('input', {
				'type': 'text',
				'class': 'cbi-input-text',
				'style': 'width:100%',
				'placeholder': _('Instance name, e.g. office'),
				'input': function () {
					var val = input.value.trim();
					errEl.textContent = val ? validate(val) : '';
				},
				'keydown': function (ev) { if (ev.key === 'Enter') submit(ev); }
			});
			exBox = makeCheckbox('frpc-add-example', { 'checked': '' });
			errEl = E('div', { 'class': 'frpc-modal-err' });
			cancelBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button', 'click': ui.hideModal }, _('Cancel'));
			submitBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button cbi-button-apply', 'click': submit }, _('Add instance'));

			ui.showModal(_('Add instance'), [
				E('div', { 'class': 'frpc-modal-row' }, [
					E('label', { 'style': 'display:block; margin-bottom:6px; font-weight:700' }, _('Instance name')),
					input,
					errEl
				]),
				E('div', { 'class': 'frpc-modal-row' }, [
					E('span', { 'class': 'frpc-modal-check' }, [
						exBox.node,
						E('label', { 'for': 'frpc-add-example', 'style': 'cursor:pointer' },
							_('Fill with example frpc.toml configuration'))
					])
				]),
				E('p', {}, _('New instances start disabled until you enable and save them.')),
				E('div', { 'class': 'right frpc-btns', 'style': 'justify-content:flex-end' }, [ cancelBtn, submitBtn ])
			]);
			window.setTimeout(function () { input.focus(); }, 0);
		}

		function openRenameModal(sid) {
			var input, errEl, submitBtn, cancelBtn;

			function submit(ev) {
				if (ev)
					ev.preventDefault();
				var next = input.value.trim();
				if (next === sid) {
					ui.hideModal();
					return;
				}
				if (!NAME_RE.test(next)) {
					errEl.textContent = _('Instance names may only contain letters, digits and underscores');
					input.focus();
					return;
				}
				if (isDirty(sid)) {
					errEl.textContent = _('There are unapplied changes, save and apply them before renaming.');
					return;
				}

				submitBtn.disabled = true;
				submitBtn.classList.add('spinning');
				cancelBtn.disabled = true;
				errEl.textContent = '';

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
					submitBtn.classList.remove('spinning');
					cancelBtn.disabled = false;
					errEl.textContent = err instanceof Error ? err.message : String(err);
					input.focus();
				});
			}

			input = E('input', {
				'type': 'text',
				'class': 'cbi-input-text',
				'style': 'width:100%',
				'value': sid,
				'input': function () { errEl.textContent = ''; },
				'keydown': function (ev) { if (ev.key === 'Enter') submit(ev); }
			});
			errEl = E('div', { 'class': 'frpc-modal-err' });
			cancelBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button', 'click': ui.hideModal }, _('Cancel'));
			submitBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button cbi-button-apply', 'click': submit }, _('Rename'));

			ui.showModal(_('Rename instance'), [
				E('p', {}, _('Renaming takes effect immediately and renames the config directory too.')),
				E('div', { 'class': 'frpc-modal-row' }, [
					E('label', { 'style': 'display:block; margin-bottom:6px; font-weight:700' }, _('New instance name')),
					input,
					errEl
				]),
				E('div', { 'class': 'right frpc-btns', 'style': 'justify-content:flex-end' }, [ cancelBtn, submitBtn ])
			]);
			window.setTimeout(function () {
				input.focus();
				input.select();
			}, 0);
		}

		function openDeleteModal(sid) {
			var purgeBox = makeCheckbox('frpc-del-purge', { 'checked': '' }),
			    cancelBtn, delBtn;

			function confirmDelete() {
				var purge = purgeBox.input.checked;
				cancelBtn.disabled = true;
				delBtn.disabled = true;
				delBtn.classList.add('spinning');
				purgeBox.input.disabled = true;

				uci.remove(CONF, sid);
				commitUci().then(function () {
					return fs.exec('/etc/init.d/' + CONF, [ 'reload' ]);
				}).then(function () {
					if (purge)
						return fs.exec(CTL, [ 'rmdir', sid ]);
				}).then(function () {
					var idx = sids.indexOf(sid);
					if (idx >= 0)
						sids.splice(idx, 1);
					delete states[sid];

					currentSid = sids.length ? sids[Math.min(Math.max(idx, 0), sids.length - 1)] : '';
					saveTarget(currentSid);
					renderTabs();
					loadPane(currentSid);
					ui.hideModal();
					return refreshStatus();
				}).catch(function (err) {
					ui.hideModal();
					notifyError(err);
				});
			}

			cancelBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button', 'click': ui.hideModal }, _('Cancel'));
			delBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button cbi-button-remove', 'click': confirmDelete }, _('Delete'));

			ui.showModal(_('Delete instance'), [
				E('p', {}, _('Are you sure you want to delete instance "%s"?').format(sid)),
				E('div', { 'class': 'frpc-modal-row' }, [
					E('span', { 'class': 'frpc-modal-check' }, [
						purgeBox.node,
						E('label', { 'for': 'frpc-del-purge', 'style': 'cursor:pointer' },
							_('Also delete config directory (%s)').format(instDir(sid)))
					])
				]),
				E('p', { 'style': 'opacity:.8; font-size:90%' },
					_('Uncheck to keep frpc.toml on disk for future reuse.')),
				E('div', { 'class': 'right frpc-btns', 'style': 'justify-content:flex-end' }, [ cancelBtn, delBtn ])
			]);
		}

		/* === Native CBI Section DOM === */
		enableField = makeCheckbox('frpc-enable-cb', {
			'disabled': readonly ? '' : null,
			'change': function (ev) {
				if (!currentSid || !states[currentSid])
					return;
				states[currentSid].enabled = ev.target.checked;
				syncDirtyUi(currentSid);
			}
		});
		enableCb = enableField.input;

		restartBtn = E('button', {
			'type': 'button',
			'class': 'btn cbi-button frpc-btn-blue',
			'disabled': readonly ? '' : null,
			'click': function (ev) {
				ev.preventDefault();
				if (currentSid)
					restartInstance(currentSid);
			}
		}, _('Restart FRPC'));

		renameBtn = E('button', {
			'type': 'button',
			'class': 'btn cbi-button frpc-btn-orange',
			'disabled': readonly ? '' : null,
			'click': function (ev) {
				ev.preventDefault();
				if (currentSid)
					openRenameModal(currentSid);
			}
		}, _('Rename instance'));

		deleteBtn = E('button', {
			'type': 'button',
			'class': 'btn cbi-button frpc-btn-red',
			'disabled': readonly ? '' : null,
			'click': function (ev) {
				ev.preventDefault();
				if (currentSid)
					openDeleteModal(currentSid);
			}
		}, _('Delete instance'));

		checkBtn = E('button', {
			'type': 'button',
			'class': 'btn cbi-button cbi-button-action',
			'click': function (ev) {
				ev.preventDefault();
				if (currentSid)
					checkTomlFormat(currentSid);
			}
		}, _('Check TOML format'));

		tplBtn = E('button', {
			'type': 'button',
			'class': 'btn cbi-button',
			'click': function (ev) {
				ev.preventDefault();
				if (!currentSid || !states[currentSid] || readonly)
					return;
				ta.value = EXAMPLE_TOML;
				states[currentSid].conf = ta.value;
				clearVerifyOk();
				updateLineMeta();
				syncDirtyUi(currentSid);
				ta.focus();
			}
		}, _('Insert example'));

		verifyErrEl = E('div', { 'class': 'alert-message error danger frpc-hidden', 'style': 'margin:10px 14px 0' }, [
			E('strong', {}, _('Configuration check failed')),
			verifyErrMsgEl
		]);

		ta = E('textarea', {
			'class': 'cbi-input-textarea frpc-editor',
			'rows': '16',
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
				clearVerifyOk();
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

		tabBodyEl = E('div', { 'class': 'cbi-section-node' }, [
			E('div', { 'class': 'frpc-row' }, [
				E('div', { 'class': 'frpc-row-label' }, _('Status')),
				E('div', { 'class': 'frpc-row-field' }, [ statusTextEl, dirtyTagEl ])
			]),
			E('div', { 'class': 'frpc-row' }, [
				E('label', { 'class': 'frpc-row-label', 'for': 'frpc-enable-cb' }, _('Enable')),
				E('div', { 'class': 'frpc-row-field' }, [ enableField.node ])
			]),
			E('div', { 'class': 'frpc-row' }, [
				E('div', { 'class': 'frpc-row-label' }, _('Actions')),
				E('div', { 'class': 'frpc-row-field' }, [
					E('div', { 'class': 'frpc-btns' }, [
						restartBtn,
						renameBtn,
						deleteBtn,
						checkBtn,
						verifyOkEl
					])
				])
			]),
			verifyErrEl,
			E('div', { 'class': 'frpc-editor-box' }, [
				ta,
				E('div', { 'class': 'frpc-editor-foot' }, [
					E('div', { 'class': 'frpc-editor-meta' }, [
						pathEl,
						lineCountEl
					]),
					tplBtn
				])
			])
		]);

		emptyNodeEl = E('div', { 'class': 'frpc-empty-box' }, [
			E('div', {}, [ E('em', {}, _('No instances yet')) ]),
			E('p', { 'class': 'frpc-empty-desc' },
				_('Create an instance to configure an independent frpc process and its frpc.toml file.')),
			E('button', {
				'type': 'button',
				'class': 'btn cbi-button cbi-button-add',
				'disabled': readonly ? '' : null,
				'click': function (ev) {
					ev.preventDefault();
					openAddModal();
				}
			}, '+ ' + _('Add instance'))
		]);

		resetBtn = E('button', {
			'type': 'button',
			'class': 'btn cbi-button cbi-button-reset',
			'disabled': '',
			'click': function (ev) {
				ev.preventDefault();
				if (currentSid)
					resetInstance(currentSid);
			}
		}, _('Reset'));

		saveBtn = E('button', {
			'type': 'button',
			'class': 'btn cbi-button cbi-button-apply',
			'disabled': '',
			'click': function (ev) {
				ev.preventDefault();
				if (currentSid)
					saveInstance(currentSid);
			}
		}, _('Save & Apply'));

		pageActionsEl = E('div', { 'class': 'cbi-page-actions' }, [ resetBtn, ' ', saveBtn ]);

		var mapChildren = [
			E('h2', {}, _('EasyFrpc')),
			E('div', { 'class': 'cbi-map-descr' },
				_('Each instance runs as a separate frpc process with its config at /etc/easyfrpc/<name>/frpc.toml.') + ' ' +
				_('Instances whose settings changed are restarted automatically on save.'))
		];

		if (binaryMissing) {
			mapChildren.push(E('div', { 'class': 'alert-message warning' }, [
				E('p', {}, _('frpc binary is not installed yet. Upload an frpc binary or official .tar.gz release archive to run instances.')),
				E('p', {}, [
					E('a', {
						'class': 'btn cbi-button cbi-button-action',
						'href': L.url('admin/services/easyfrpc/binary')
					}, _('Go to Manual update'))
				])
			]));
		}

		mapChildren.push(
			E('div', { 'class': 'cbi-section' }, [
				tabMenuEl,
				tabBodyEl,
				emptyNodeEl
			]),
			pageActionsEl
		);

		renderTabs();
		loadPane(currentSid);
		poll.add(refreshStatus, 5);

		return E([
			E('style', {}, CSS),
			E('div', { 'class': 'cbi-map frpc-map' }, mapChildren)
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
