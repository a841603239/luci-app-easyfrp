# EasyFrpc

English | [简体中文](README.zh-CN.md)

> An OpenWrt package for the [frp](https://github.com/fatedier/frp) client that **runs multiple frpc instances simultaneously under one service**, with a minimal LuCI interface.

Each instance is an independent `frpc` process with its own TOML config file (`/etc/easyfrpc/<name>/frpc.toml`), and can be enabled, restarted, renamed and inspected on its own.

Both packages are **architecture-independent (`noarch` / `all`)** and do not bundle the `frpc` binary. After installation, upload the `frpc` binary (or an official `frp_*_linux_*.tar.gz` release archive) for your router's architecture in **LuCI → Services → EasyFrpc → Manual update**.

Package, service and config paths are all named `easyfrpc`, so it does not conflict with the official `frpc` / `luci-app-frpc` packages and can be installed alongside them.

## Why

- The official `frpc` package runs a single `frpc` process with one config. Here you can run multiple `frpc` instances simultaneously, each connecting to its own `frps` server so restarting one never affects the others.
- The official `luci-app-frpc` builds the config from UCI form fields. Here you edit native TOML directly, in the same format as the frp docs, so existing `frpc` configs can be pasted in as they are.
- No per-architecture builds needed: install the tiny universal packages and upload/upgrade `frpc` directly from LuCI whenever a new version of `frp` is released.

## Packages

| Package | Contents |
|---------|----------|
| `easyfrpc` | procd multi-instance service `/etc/init.d/easyfrpc` + UCI config + management helper `/usr/libexec/easyfrpc/ctl` |
| `luci-app-easyfrpc` | LuCI interface (Services → EasyFrpc: **Configuration**, **Log**, and **Manual update**), English UI with Simplified Chinese translation |

```text
pkg/easyfrpc/           service package (CONTROL + data install tree)
pkg/luci-app-easyfrpc/  LuCI package
po/zh_Hans/             LuCI Chinese translation
build.sh                compiles translations and builds .ipk / .apk (no OpenWrt SDK needed)
```

## Build

Requires `tar` and `python3` (or a preinstalled `po2lmo`). Building `.apk` requires `apk-tools` v3 (`apk mkpkg`).

```sh
./build.sh                        # build architecture-independent .ipk packages
PKG_FORMAT=apk ./build.sh         # build OpenWrt 25.12+ .apk packages (noarch)
PKG_FORMAT=both ./build.sh        # build both .ipk and .apk
VERSION=1.2.0 ./build.sh          # set package version (CI derives it from the tag)
```

Packages are written to `out/`.

## Install and configure

### OpenWrt 25.12+ (`apk`)

```sh
apk add --allow-untrusted ./easyfrpc_*_noarch.apk ./luci-app-easyfrpc_*_noarch.apk
```

### OpenWrt <= 24.10 (`opkg`)

```sh
opkg install easyfrpc_*_all.ipk luci-app-easyfrpc_*_all.ipk
```

### Upload `frpc` binary

Open **LuCI → Services → EasyFrpc → Manual update** and upload either:
- a raw Linux `frpc` executable matching your router's architecture, or
- an official `frp_*_linux_*.tar.gz` release archive from [fatedier/frp](https://github.com/fatedier/frp/releases).

The uploaded file is automatically verified (ELF format, architecture compatibility, `frpc` identity, and available flash space) before replacing `/usr/libexec/easyfrpc/frpc` and restarting running instances.

### UCI & CLI

A disabled example instance `main` is installed. Fill in its config in LuCI and enable it, or edit `/etc/easyfrpc/<name>/frpc.toml` directly:

```sh
# /etc/config/easyfrpc
config instance 'office'
	option enabled '1'
config instance 'home'
	option enabled '1'
```

```sh
/etc/init.d/easyfrpc reload                   # restart only instances whose config or switch changed
/etc/init.d/easyfrpc restart office           # restart a single instance
/usr/libexec/easyfrpc/ctl rename office work  # rename, the config directory is renamed too
logread -e '^frpc-office\['                   # logs of a single instance
```

Instance names may only contain letters, digits and underscores. Each enabled instance runs `frpc -c /etc/easyfrpc/<name>/frpc.toml`. An instance whose config file is missing or empty is skipped with a warning in its log.

## LuCI

- **Configuration tab**:
  - Native LuCI secondary tabs (`.cbi-tabmenu`) for switching instances (showing live status dots and `*` unsaved markers) with an inline `+ Add instance` tab (optionally pre-filled with an example `frpc.toml`).
  - Theme-native `.cbi-section` layout: standard `.cbi-value` rows for running status, Enable checkbox, and quick actions (`Restart`, `Log`, `Rename`, `Delete`), a full-width TOML editor (with Tab indentation and `Ctrl/Cmd + S` shortcut), and bottom `.cbi-page-actions` (`Reset` and `Save & Apply`).
  - Saving validates the config via `frpc verify` first (when `frpc` is installed), atomically replaces `frpc.toml`, commits UCI, and reloads the service so only changed instances restart; validation errors are shown inline without overwriting the working config.
  - Adding, renaming, and deleting instances take effect immediately via modal dialogs; renaming is refused while the instance has unsaved edits.
  - Deleting an instance removes its config directory by default (can be unchecked to keep `frpc.toml` on disk for future reuse).
- **Log tab**:
  - Shares the same native `.cbi-tabmenu` instance switcher and `.cbi-section` container, with level filter, keyword search highlight, `Follow` and `Wrap lines` checkboxes, quick jump to `Configuration`, copy, download, and **Clear log** (up to the last 500 lines).
- **Manual update tab**:
  - Displays current `frpc` version, router architecture, path, size, free flash space and SHA-256.
  - Uploads and validates new `frpc` binaries or `.tar.gz` archives before replacing and restarting running instances.
- The UI is English by default and switches to Chinese when the LuCI language is Chinese, or Auto with a Chinese browser.

## Behavior

- Each instance is started through the symlink `/var/run/easyfrpc/frpc-<name>`, so its syslog tag is `frpc-<name>[pid]` and logs can be told apart per instance.
- Processes are supervised by procd and respawned when they exit. `frp` exits on login failure by default; add `loginFailExit = false` to keep retrying.
- `frpc` logs with ANSI colors by default. Adding `log.disablePrintColor = true` is recommended; without it LuCI strips the color codes anyway.

## Translation

UI strings are written in English and wrapped in `_()`; Chinese goes into `po/zh_Hans/easyfrpc.po`.
The build compiles it into `/usr/lib/lua/luci/i18n/easyfrpc.zh-cn.lmo` inside the LuCI package.

## License

This project is licensed under the [MIT License](LICENSE).
