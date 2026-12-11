'use strict';
'require view';
'require dom';
'require fs';
'require ui';

var CTL = '/usr/libexec/easyfrpc/ctl';
var UPLOAD = '/tmp/easyfrpc-upload';
var RELEASES_URL = 'https://github.com/fatedier/frp/releases';

var CSS = [
	'.frpc-map, .frpc-map .cbi-section, .frpc-map .cbi-section-descr { text-align: left }',
	'.frpc-table { width: 100% }',
	'.frpc-table .td, .frpc-table td { text-align: left !important; vertical-align: middle }',
	'.frpc-table .frpc-col-k { width: 160px; white-space: nowrap }',
	'.frpc-sec-body { padding: 4px 14px 14px; text-align: left }',
	'.frpc-status-ok { color: #16a34a; font-weight: 700 }',
	'.frpc-status-err { color: #dc2626; font-weight: 700 }',
	'.frpc-btns { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-start; gap: 8px }',
	'.frpc-break { word-break: break-all }',
	'.frpc-tips { margin: 12px 0 0; padding-left: 18px; font-size: 12px !important; line-height: 1.65; color: var(--text-color-medium, #888) !important; text-align: left }',
	'.frpc-tips li { font-size: 12px !important; color: var(--text-color-medium, #888) !important }'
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

function kvRow(k, v) {
	return E('tr', { 'class': 'tr' }, [
		E('td', { 'class': 'td left frpc-col-k' }, [ E('strong', {}, k) ]),
		E('td', { 'class': 'td left frpc-break' }, Array.isArray(v) ? v : [ v ])
	]);
}

return view.extend({
	load: function () {
		return L.resolveDefault(fs.exec(CTL, [ 'info' ]), {});
	},

	render: function (infoRes) {
		var readonly = typeof L.hasViewPermission === 'function' ? !L.hasViewPermission() : false,
		    info = infoRes && infoRes.code === 0 ? parseKV(infoRes.stdout) : {},
		    infoWrap = E('div'),
		    uploadDesc = E('div', { 'class': 'cbi-section-descr' });

		function renderInfo(data) {
			info = data || {};
			uploadDesc.textContent = _('Upload an frpc binary or an official frp release archive (.tar.gz) matching this router architecture (%s).')
				.format(info.arch || _('unknown'));
			dom.content(infoWrap, E('table', { 'class': 'table frpc-table' }, [
				kvRow(_('Version'), info.version
					? E('span', { 'class': 'frpc-status-ok' }, 'v' + info.version)
					: E('span', { 'class': 'frpc-status-err' }, _('Not installed'))),
				kvRow(_('Architecture'), E('code', {}, info.arch || '-')),
				kvRow(_('Binary path'), E('code', {}, info.path || '/usr/libexec/easyfrpc/frpc')),
				kvRow(_('File size'), info.size && Number(info.size) > 0 ? formatBytes(info.size) : '-'),
				kvRow(_('Available space'), info.avail && Number(info.avail) > 0 ? formatBytes(info.avail) : '-'),
				kvRow('SHA-256', E('code', {}, info.sha256 || '-'))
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
			    statusEl = E('p', { 'style': 'text-align:left' },
				    _('All running frpc instances will be restarted to use the new binary.')),
			    cancelBtn, applyBtn;

			function cancel() {
				ui.hideModal();
				L.resolveDefault(fs.exec(CTL, [ 'cleanup' ]), null);
			}

			function apply() {
				cancelBtn.disabled = true;
				applyBtn.disabled = true;
				applyBtn.classList.add('spinning');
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

			cancelBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button', 'click': cancel }, _('Cancel'));
			applyBtn = E('button', { 'type': 'button', 'class': 'btn cbi-button cbi-button-apply', 'click': apply }, _('Install update'));

			ui.showModal(_('Confirm frpc update'), [
				E('table', { 'class': 'table frpc-table' }, [
					kvRow(_('Version'), [
						E('code', {}, curVer + ' → '),
						E('strong', {}, newVer)
					]),
					kvRow(_('File source'), staged.source === 'archive'
						? _('Extracted from .tar.gz archive')
						: _('Direct binary')),
					kvRow(_('File size'), formatBytes(staged.size)),
					kvRow('SHA-256', E('code', {}, staged.sha256 || '-'))
				]),
				statusEl,
				E('div', { 'class': 'right frpc-btns', 'style': 'justify-content:flex-end; margin-top:12px' }, [ cancelBtn, applyBtn ])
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
			E('div', { 'class': 'cbi-map frpc-map' }, [
				E('h2', {}, _('EasyFrpc')),
				E('div', { 'class': 'cbi-map-descr' },
					_('Manage and manually update the frpc binary shared by all instances.')),

				E('div', { 'class': 'cbi-section' }, [
					E('h3', {}, _('Current frpc binary')),
					infoWrap
				]),

				E('div', { 'class': 'cbi-section' }, [
					E('h3', {}, _('Manual update')),
					uploadDesc,
					E('div', { 'class': 'frpc-sec-body' }, [
						E('div', { 'class': 'frpc-btns' }, [
							E('button', {
								'type': 'button',
								'class': 'btn cbi-button cbi-button-action',
								'disabled': readonly ? '' : null,
								'click': handleUpload
							}, _('Upload frpc binary…')),
							E('a', {
								'class': 'btn cbi-button',
								'href': RELEASES_URL,
								'target': '_blank',
								'rel': 'noopener noreferrer'
							}, _('Download from GitHub Releases'))
						]),
						E('ul', { 'class': 'frpc-tips' }, [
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
