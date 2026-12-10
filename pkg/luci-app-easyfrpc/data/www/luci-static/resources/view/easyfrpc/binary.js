'use strict';
'require view';
'require dom';
'require fs';
'require ui';

var CTL = '/usr/libexec/easyfrpc/ctl';
var UPLOAD = '/tmp/easyfrpc-upload';
var RELEASES_URL = 'https://github.com/fatedier/frp/releases';

var CSS = [
	/* === Base Layout & Card === */
	'.frpc-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace }',
	'.frpc-shell { width: 100%; max-width: 920px; margin: 0 auto; box-sizing: border-box }',

	'.frpc-card { border: 1px solid var(--border-color-medium, #d4d4d8); border-radius: 8px;' +
		' margin: 0 0 12px; background: var(--background-color-high, #fff); overflow: hidden; box-sizing: border-box }',
	'.frpc-card-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap;' +
		' gap: 8px; padding: 10px 14px; background: var(--background-color-medium, #f5f5f5);' +
		' border-bottom: 1px solid var(--border-color-low, #e5e5e5) }',
	'.frpc-card-head h3 { margin: 0; font-size: 14px; font-weight: 700; line-height: 1.4 }',
	'.frpc-card-body { padding: 14px }',

	/* === Badges & Buttons === */
	'.frpc-badge { display: inline-flex; align-items: center; gap: 6px; padding: 2px 9px;' +
		' border-radius: 999px; font-size: 12px; font-weight: 600; line-height: 1.5; white-space: nowrap }',
	'.frpc-badge::before { content: ""; width: 7px; height: 7px; border-radius: 50%; flex: none }',
	'.frpc-badge-ok { color: #16a34a; background: color-mix(in srgb, #16a34a 15%, transparent) }',
	'.frpc-badge-ok::before { background: #16a34a }',
	'.frpc-badge-err { color: var(--error-color-high, #dc2626); background: color-mix(in srgb, var(--error-color-high, #dc2626) 14%, transparent) }',
	'.frpc-badge-err::before { background: var(--error-color-high, #dc2626) }',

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

	'button.frpc-btn-primary, a.frpc-btn-primary {' +
		' border-color: var(--primary-color-high, #2563eb) !important;' +
		' background: var(--primary-color-high, #2563eb) !important;' +
		' color: #fff !important }',
	'button.frpc-btn-primary:not(:disabled):hover, a.frpc-btn-primary:hover {' +
		' border-color: var(--primary-color-medium, #1d4ed8) !important;' +
		' background: var(--primary-color-medium, #1d4ed8) !important;' +
		' color: #fff !important }',

	/* === Page Specific: KV Grid, Upload & Modal === */
	'.frpc-bin-kv { display: grid; grid-template-columns: 160px minmax(0, 1fr); row-gap: 10px; column-gap: 16px; align-items: baseline }',
	'.frpc-bin-k { color: var(--text-color-medium, #6b7280); font-size: 13px }',
	'.frpc-bin-v { min-width: 0; font-size: 13px; word-break: break-all }',
	'.frpc-bin-desc { margin: 0 0 14px; color: var(--text-color-high, inherit); font-size: 13px; line-height: 1.6 }',
	'.frpc-bin-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 14px }',
	'.frpc-bin-tips { margin: 0; padding: 12px 14px 12px 28px; border-radius: 6px;' +
		' background: var(--background-color-medium, #f5f5f5); color: var(--text-color-medium, #6b7280);' +
		' font-size: 12.5px; line-height: 1.7 }',
	'.frpc-bin-tips li { margin: 2px 0 }',
	'.frpc-bin-confirm-kv { display: grid; grid-template-columns: 120px minmax(0, 1fr); row-gap: 8px; column-gap: 12px;' +
		' padding: 12px 14px; margin: 10px 0; border-radius: 6px;' +
		' background: var(--background-color-medium, #f5f5f5); border: 1px solid var(--border-color-low, #e5e5e5) }',
	'.frpc-modal-note { margin: 8px 0 0; font-size: 12.5px; line-height: 1.5; color: var(--text-color-medium, #6b7280) }',
	'.frpc-modal-btns { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px }',

	'@media (max-width: 640px) {',
	'  .frpc-bin-kv, .frpc-bin-confirm-kv { grid-template-columns: 1fr; row-gap: 4px }',
	'  .frpc-bin-k { margin-top: 6px }',
	'  .frpc-bin-k:first-child { margin-top: 0 }',
	'}'
].join('\n');

function notifyError(err) {
	ui.addNotification(null, E('p', {}, err instanceof Error ? err.message : String(err)), 'error');
}

function parseKV(text) {
	var out = {};
	(text || '').split('\n').forEach(function (line) {
		var idx = line.indexOf('=');
		if (idx > 0)
			out[line.slice(0, idx)] = line.slice(idx + 1).trim();
	});
	return out;
}

function formatBytes(n) {
	n = Number(n);
	if (!isFinite(n) || n <= 0)
		return '0 B';
	var units = [ 'B', 'KiB', 'MiB', 'GiB', 'TiB' ], i = 0;
	while (n >= 1024 && i < units.length - 1) {
		n /= 1024;
		i++;
	}
	return (i === 0 ? String(Math.round(n)) : n.toFixed(n >= 100 ? 0 : 1)) + ' ' + units[i];
}

function ctlError(res) {
	return {
		10: _('Uploaded file is missing or empty.'),
		11: _('No frpc binary found in the uploaded archive.'),
		12: _('Uploaded file is not a valid Linux ELF executable.'),
		13: _('Uploaded binary cannot run on this router (architecture mismatch or unsupported binary).'),
		14: _('Uploaded binary is not frpc (did you upload frps by mistake?).'),
		15: _('Not enough free space on flash to install the new binary.')
	}[res.code] || (res.stderr || '').trim() || _('Operation failed');
}

return view.extend({
	load: function () {
		return L.resolveDefault(fs.exec(CTL, [ 'info' ]), {});
	},

	render: function (infoRes) {
		var readonly = typeof L.hasViewPermission === 'function' ? !L.hasViewPermission() : false,
		    info = infoRes && infoRes.code === 0 ? parseKV(infoRes.stdout) : {},
		    infoBody = E('div', { 'class': 'frpc-card-body' }),
		    uploadDesc = E('p', { 'class': 'frpc-bin-desc' });

		function renderInfo(data) {
			info = data || {};
			uploadDesc.textContent = _('Upload an frpc binary or an official frp release archive (.tar.gz) matching this router architecture (%s).')
				.format(info.arch || _('unknown'));
			dom.content(infoBody, E('div', { 'class': 'frpc-bin-kv' }, [
				E('div', { 'class': 'frpc-bin-k' }, _('Version')),
				E('div', { 'class': 'frpc-bin-v' }, info.version
					? E('span', { 'class': 'frpc-badge frpc-badge-ok' }, 'v' + info.version)
					: E('span', { 'class': 'frpc-badge frpc-badge-err' }, _('Not installed'))),

				E('div', { 'class': 'frpc-bin-k' }, _('Architecture')),
				E('div', { 'class': 'frpc-bin-v frpc-mono' }, info.arch || '-'),

				E('div', { 'class': 'frpc-bin-k' }, _('Binary path')),
				E('div', { 'class': 'frpc-bin-v frpc-mono' }, info.path || '/usr/libexec/easyfrpc/frpc'),

				E('div', { 'class': 'frpc-bin-k' }, _('File size')),
				E('div', { 'class': 'frpc-bin-v' }, info.size && Number(info.size) > 0 ? formatBytes(info.size) : '-'),

				E('div', { 'class': 'frpc-bin-k' }, _('Available space')),
				E('div', { 'class': 'frpc-bin-v' }, info.avail && Number(info.avail) > 0 ? formatBytes(info.avail) : '-'),

				E('div', { 'class': 'frpc-bin-k' }, 'SHA-256'),
				E('div', { 'class': 'frpc-bin-v frpc-mono' }, info.sha256 || '-')
			]));
		}

		function refreshInfo() {
			return L.resolveDefault(fs.exec(CTL, [ 'info' ]), {}).then(function (res) {
				if (res && res.code === 0)
					renderInfo(parseKV(res.stdout));
			});
		}

		function showConfirmModal(staged) {
			var curVer = info.version ? ('v' + info.version) : _('Not installed'),
			    newVer = 'v' + staged.version,
			    statusEl = E('p', { 'class': 'frpc-modal-note' },
				    _('All running frpc instances will be restarted to use the new binary.')),
			    cancelBtn, applyBtn;

			function cancel() {
				ui.hideModal();
				L.resolveDefault(fs.exec(CTL, [ 'cleanup' ]), null);
			}

			function apply() {
				cancelBtn.disabled = true;
				applyBtn.disabled = true;
				statusEl.className = 'spinning';
				statusEl.textContent = _('Updating frpc and restarting instances…');

				fs.exec(CTL, [ 'update' ]).then(function (res) {
					ui.hideModal();
					if (res.code !== 0)
						return notifyError(ctlError(res));
					ui.addNotification(null, E('p', {},
						_('frpc updated to %s. Running instances have been restarted.').format(newVer)), 'info');
					return refreshInfo();
				}).catch(function (err) {
					ui.hideModal();
					notifyError(err);
				});
			}

			cancelBtn = E('button', { 'type': 'button', 'class': 'frpc-btn', 'click': cancel }, _('Cancel'));
			applyBtn = E('button', { 'type': 'button', 'class': 'frpc-btn frpc-btn-primary', 'click': apply }, _('Install update'));

			ui.showModal(_('Confirm frpc update'), [
				E('div', { 'class': 'frpc-bin-confirm-kv' }, [
					E('div', { 'class': 'frpc-bin-k' }, _('Version')),
					E('div', { 'class': 'frpc-bin-v' }, [
						E('span', { 'class': 'frpc-mono' }, curVer + ' → '),
						E('strong', { 'class': 'frpc-mono' }, newVer)
					]),

					E('div', { 'class': 'frpc-bin-k' }, _('Source')),
					E('div', { 'class': 'frpc-bin-v' }, staged.source === 'archive'
						? _('Extracted from .tar.gz archive')
						: _('Direct binary')),

					E('div', { 'class': 'frpc-bin-k' }, _('File size')),
					E('div', { 'class': 'frpc-bin-v' }, formatBytes(staged.size)),

					E('div', { 'class': 'frpc-bin-k' }, 'SHA-256'),
					E('div', { 'class': 'frpc-bin-v frpc-mono' }, staged.sha256 || '-')
				]),
				statusEl,
				E('div', { 'class': 'frpc-modal-btns' }, [ cancelBtn, applyBtn ])
			]);
		}

		function handleUpload(ev) {
			var btn = ev.currentTarget;
			ev.preventDefault();

			ui.uploadFile(UPLOAD, btn).then(function () {
				ui.showModal(_('Verifying binary'), [
					E('p', { 'class': 'spinning' }, _('Checking uploaded file…'))
				]);
				return fs.exec(CTL, [ 'verify' ]);
			}).then(function (res) {
				if (!res)
					return;
				if (res.code !== 0) {
					ui.hideModal();
					return notifyError(ctlError(res));
				}
				showConfirmModal(parseKV(res.stdout));
			}).catch(function (err) {
				ui.hideModal();
				L.resolveDefault(fs.exec(CTL, [ 'cleanup' ]), null);
				if (err && /cancel/i.test(err.message || ''))
					return;
				if (err)
					notifyError(err);
			});
		}

		renderInfo(info);

		return E([
			E('style', {}, CSS),
			E('h2', {}, _('EasyFrpc')),
			E('div', { 'class': 'cbi-map-descr' },
				_('Manage and manually update the frpc binary shared by all instances.')),

			E('div', { 'class': 'frpc-shell' }, [
				E('div', { 'class': 'frpc-card' }, [
					E('div', { 'class': 'frpc-card-head' }, [
						E('h3', {}, _('Current frpc binary'))
					]),
					infoBody
				]),

				E('div', { 'class': 'frpc-card' }, [
					E('div', { 'class': 'frpc-card-head' }, [
						E('h3', {}, _('Manual update'))
					]),
					E('div', { 'class': 'frpc-card-body' }, [
						uploadDesc,
						E('div', { 'class': 'frpc-bin-actions' }, [
							E('button', {
								'type': 'button',
								'class': 'frpc-btn frpc-btn-primary',
								'disabled': readonly ? '' : null,
								'click': handleUpload
							}, _('Upload frpc binary…')),
							E('a', {
								'class': 'frpc-btn',
								'href': RELEASES_URL,
								'target': '_blank',
								'rel': 'noopener noreferrer'
							}, _('Download from GitHub Releases'))
						]),
						E('ul', { 'class': 'frpc-bin-tips' }, [
							E('li', {}, _('Supports both raw frpc executables and official frp_*_linux_*.tar.gz release packages.')),
							E('li', {}, _('The uploaded file is verified (ELF format, architecture compatibility, and frpc identity) before replacing the current binary.')),
							E('li', {}, _('All running instances will be restarted automatically after the update completes.'))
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
