#!/usr/bin/env bash
# 构建架构无关的 easyfrpc + luci-app-easyfrpc 两个包 (.ipk / .apk)
# 不再内置 frpc 二进制, 用户安装后在 LuCI 的「手动更新」页签手动上传对应架构的 frpc 或 .tar.gz
# 依赖: tar(ustar), python3 (或系统已安装的 po2lmo);
#       PKG_FORMAT=apk|both 时需 apk-tools v3 (支持 apk mkpkg)
#
# 可用环境变量:
#   VERSION      两个包的版本号, CI 用 tag 覆盖 (默认取自 CONTROL/control)
#   PKG_FORMAT   打包格式: ipk / apk / both (默认 ipk)
#   APK_BIN      apk-tools v3 路径        (默认 apk)
#   APK_SUDO     1=用 sudo 置 root 属主并执行 apk mkpkg (静态 apk.static 在 CI 中使用, 默认 0)
#   BUILD_ENGINE 1/0  是否打包 easyfrpc 包 (默认 1)
#   BUILD_LUCI   1/0  是否打包 LuCI 包 (默认 1)
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(pwd)"
OUT="$ROOT/out"
VERSION="${VERSION:-}"
PKG_FORMAT="${PKG_FORMAT:-ipk}"
APK_BIN="${APK_BIN:-apk}"
APK_SUDO="${APK_SUDO:-0}"
BUILD_ENGINE="${BUILD_ENGINE:-1}"
BUILD_LUCI="${BUILD_LUCI:-1}"
export COPYFILE_DISABLE=1   # 禁 macOS AppleDouble (._*)

case "$PKG_FORMAT" in
	ipk|apk|both) ;;
	*) echo "不支持的 PKG_FORMAT=$PKG_FORMAT (可选: ipk / apk / both)" >&2; exit 1 ;;
esac

if [ "$PKG_FORMAT" = "apk" ] || [ "$PKG_FORMAT" = "both" ]; then
	if ! "$APK_BIN" --version 2>/dev/null | grep -Eq 'apk-tools 3\.'; then
		echo "需要 apk-tools v3 (支持 apk mkpkg), 当前 APK_BIN=$APK_BIN 不可用" >&2
		exit 1
	fi
fi

sedi() {  # <expr> <file>  (GNU/BSD sed -i 通用写法)
	sed -i.bak "$1" "$2" && rm -f "$2.bak"
}

if [ -n "$VERSION" ]; then
	for c in pkg/easyfrpc/CONTROL/control pkg/luci-app-easyfrpc/CONTROL/control; do
		sedi "s/^Version:.*/Version: $VERSION/" "$c"
	done
fi

# tar 参数: GNU(Linux CI) 与 BSD(macOS) 语法不同, 分别处理; 统一 ustar + root 属主
if tar --version 2>/dev/null | grep -qi "gnu"; then
	TARFMT=(--format=ustar --owner=0 --group=0 --numeric-owner)
else
	TARFMT=(--format ustar --uid 0 --gid 0 --numeric-owner)
fi

# ustar 格式 + root 属主, 避免 opkg 读不了 pax 扩展头
tar_ustar() {  # <src_dir> <out.tar.gz>
	( cd "$1" && tar "${TARFMT[@]}" -czf "$2" ./* )
}

ctrl_field() {  # <control_file> <FieldName>
	awk -F': ' -v k="$2" '$1 == k { print substr($0, length(k) + 3); exit }' "$1"
}

apk_version() {  # <version> -> 符合 apk-tools v3 规范的版本号 (如 1.2.0 -> 1.2.0-r1)
	local v="$1"
	case "$v" in
		*-r[0-9]*) printf '%s\n' "$v" ;;
		*-*)       printf '%s-r1\n' "${v%-*}" ;;
		*)         printf '%s-r1\n' "$v" ;;
	esac
}

build_ipk() {  # <pkgdir> <arch>
	local pkgdir="$1" arch="$2"
	local name ver tmp ipk
	name="$(ctrl_field "$pkgdir/CONTROL/control" Package)"
	ver="$(ctrl_field "$pkgdir/CONTROL/control" Version)"
	tmp="$(mktemp -d)"

	printf '2.0\n' > "$tmp/debian-binary"
	chmod 0644 "$pkgdir/CONTROL/control"
	[ -f "$pkgdir/CONTROL/conffiles" ] && chmod 0644 "$pkgdir/CONTROL/conffiles"
	for s in preinst postinst prerm postrm; do
		[ -f "$pkgdir/CONTROL/$s" ] && chmod 0755 "$pkgdir/CONTROL/$s"
	done
	tar_ustar "$pkgdir/CONTROL" "$tmp/control.tar.gz"
	tar_ustar "$pkgdir/data"    "$tmp/data.tar.gz"

	mkdir -p "$OUT"
	ipk="$OUT/${name}_${ver}_${arch}.ipk"
	rm -f "$ipk"
	# OpenWrt 的 .ipk = 三个成员的 gzip tar (opkg-utils ipkg-build 的产物), 不是 ar!
	( cd "$tmp" && tar "${TARFMT[@]}" -czf "$ipk" ./debian-binary ./control.tar.gz ./data.tar.gz )
	rm -rf "$tmp"
	echo "    -> $ipk"
}

build_apk() {  # <pkgdir> <arch>
	local pkgdir="$1" arch="$2"
	local ctrl="$pkgdir/CONTROL/control"
	local name ver apk_ver apk_arch desc license maintainer depends tmp stage apk
	local -a args

	name="$(ctrl_field "$ctrl" Package)"
	ver="$(ctrl_field "$ctrl" Version)"
	apk_ver="$(apk_version "$ver")"
	apk_arch="$arch"
	[ "$apk_arch" = "all" ] && apk_arch="noarch"
	desc="$(ctrl_field "$ctrl" Description)"
	license="$(ctrl_field "$ctrl" License)"
	maintainer="$(ctrl_field "$ctrl" Maintainer)"
	depends="$(ctrl_field "$ctrl" Depends | sed 's/, */ /g')"

	for s in preinst postinst prerm postrm; do
		[ -f "$pkgdir/CONTROL/$s" ] && chmod 0755 "$pkgdir/CONTROL/$s"
	done

	tmp="$(mktemp -d)"
	stage="$tmp/root"
	mkdir -p "$stage" "$OUT"
	cp -a "$pkgdir/data/." "$stage/"

	apk="$OUT/${name}_${apk_ver}_${apk_arch}.apk"
	rm -f "$apk"

	args=(
		--info "name:$name"
		--info "version:$apk_ver"
		--info "description:$desc"
		--info "arch:$apk_arch"
	)
	[ -n "$license" ]    && args+=(--info "license:$license")
	[ -n "$maintainer" ] && args+=(--info "maintainer:$maintainer")
	[ -n "$depends" ]    && args+=(--info "depends:$depends")
	if [ -f "$pkgdir/CONTROL/postinst" ]; then
		args+=(--script "post-install:$pkgdir/CONTROL/postinst")
		args+=(--script "post-upgrade:$pkgdir/CONTROL/postinst")
	fi
	if [ -f "$pkgdir/CONTROL/prerm" ]; then
		args+=(--script "pre-deinstall:$pkgdir/CONTROL/prerm")
	fi
	args+=(--files "$stage" --output "$apk")

	if [ "$(id -u)" = "0" ]; then
		chown -R 0:0 "$stage"
		"$APK_BIN" mkpkg "${args[@]}"
		rm -rf "$tmp"
	elif [ "$APK_SUDO" = "1" ]; then
		sudo chown -R 0:0 "$stage"
		sudo "$APK_BIN" mkpkg "${args[@]}"
		sudo chown "$(id -u):$(id -g)" "$apk"
		sudo rm -rf "$tmp"
	elif command -v fakeroot >/dev/null 2>&1; then
		fakeroot sh -c 'chown -R 0:0 "$1" && shift && exec "$@"' _ "$stage" "$APK_BIN" mkpkg "${args[@]}"
		rm -rf "$tmp"
	else
		"$APK_BIN" mkpkg "${args[@]}"
		rm -rf "$tmp"
	fi
	echo "    -> $apk"
}

build_pkg() {  # <pkgdir> <arch>
	case "$PKG_FORMAT" in
		ipk)  build_ipk "$1" "$2" ;;
		apk)  build_apk "$1" "$2" ;;
		both) build_ipk "$1" "$2"; build_apk "$1" "$2" ;;
	esac
}

if [ "$BUILD_ENGINE" = "1" ]; then
	P=pkg/easyfrpc/data
	# 不内置 frpc 二进制, 清理可能残留的旧构建产物
	rm -f "$P/usr/libexec/easyfrpc/frpc"
	mkdir -p "$P/usr/share/easyfrpc"
	cp LICENSE "$P/usr/share/easyfrpc/LICENSE"
	chmod 0644 "$P/usr/share/easyfrpc/LICENSE" "$P/usr/share/easyfrpc/frpc.toml.example"
	chmod 0755 "$P/usr/libexec/easyfrpc/ctl" "$P/etc/init.d/easyfrpc"
	echo "==> 打包 easyfrpc ($PKG_FORMAT, 架构无关)"
	build_pkg pkg/easyfrpc all
fi

# LuCI 翻译: po/<语言>/*.po -> usr/lib/lua/luci/i18n/<域>.<LuCI 语言码>.lmo
# 目录名用 LuCI 源码的写法(zh_Hans), 装到路由器上的文件名用别名(zh-cn), 同 luci.mk 的 LUCI_LC_ALIAS
lc_alias() {
	case "$1" in
		zh_Hans) echo zh-cn ;;
		zh_Hant) echo zh-tw ;;
		*) echo "$1" ;;
	esac
}

# 按 OpenWrt LuCI 官方 po2lmo.c + lmo.c 规范用纯 Python 生成 .lmo, 无需拉取或编译老 C 代码
po2lmo_py() {  # <input.po> <output.lmo>
	python3 - "$1" "$2" <<'PY'
import os
import struct
import sys


def sfh_hash(data: bytes, init: int) -> int:
    """Paul Hsieh SuperFastHash, matching OpenWrt luci-base lib/lmo.c."""
    length = len(data)
    if length == 0:
        return 0
    m = 0xFFFFFFFF
    h = init & m
    rem = length & 3
    n = length >> 2
    off = 0
    for _ in range(n):
        h = (h + (data[off] | (data[off + 1] << 8))) & m
        tmp = (((data[off + 2] | (data[off + 3] << 8)) << 11) ^ h) & m
        h = ((h << 16) ^ tmp) & m
        h = (h + (h >> 11)) & m
        off += 4

    def s8(b: int) -> int:
        return b - 256 if b >= 128 else b

    if rem == 3:
        h = (h + (data[off] | (data[off + 1] << 8))) & m
        h = (h ^ ((h << 16) & m)) & m
        h = (h ^ ((s8(data[off + 2]) << 18) & m)) & m
        h = (h + (h >> 11)) & m
    elif rem == 2:
        h = (h + (data[off] | (data[off + 1] << 8))) & m
        h = (h ^ ((h << 11) & m)) & m
        h = (h + (h >> 17)) & m
    elif rem == 1:
        h = (h + s8(data[off])) & m
        h = (h ^ ((h << 10) & m)) & m
        h = (h + (h >> 1)) & m

    h = (h ^ ((h << 3) & m)) & m
    h = (h + (h >> 5)) & m
    h = (h ^ ((h << 4) & m)) & m
    h = (h + (h >> 17)) & m
    h = (h ^ ((h << 25) & m)) & m
    h = (h + (h >> 6)) & m
    return h & m


def extract_string(line: bytes):
    """Match OpenWrt po2lmo.c extract_string() escaping rules."""
    if line.startswith(b'#'):
        return None
    start = line.find(b'"')
    if start < 0:
        return None
    out = bytearray()
    esc = False
    for b in line[start + 1:]:
        if esc:
            if b in (ord('"'), ord('\\')):
                out.append(b)
            else:
                out.append(ord('\\'))
                out.append(b)
            esc = False
        elif b == ord('\\'):
            esc = True
        elif b == ord('"'):
            break
        else:
            out.append(b)
    return bytes(out)


def compile_po(in_path: str, out_path: str) -> None:
    entries = []
    payload = bytearray()
    offset = 0

    def emit(key_id: int, val_id: int, val: bytes) -> None:
        nonlocal offset
        length = len(val)
        pad = (4 - (length % 4)) % 4
        entries.append((key_id, val_id, offset, length))
        payload.extend(val)
        if pad:
            payload.extend(b'\x00' * pad)
        offset += length + pad

    msg = {'ctxt': None, 'id': None, 'id_plural': None, 'val': {}, 'plural_num': -1, 'cur': None}

    def flush() -> None:
        nonlocal msg
        if msg['id'] and msg['val'].get(0):
            for i in range(msg['plural_num'] + 1):
                val = msg['val'].get(i)
                if not val:
                    continue
                if msg['ctxt'] and msg['id_plural']:
                    key = msg['ctxt'] + b'\x01' + msg['id'] + b'\x02' + str(i).encode()
                elif msg['ctxt']:
                    key = msg['ctxt'] + b'\x01' + msg['id']
                elif msg['id_plural']:
                    key = msg['id'] + b'\x02' + str(i).encode()
                else:
                    key = msg['id']
                key_id = sfh_hash(key, len(key))
                val_id = sfh_hash(val, len(val))
                if key_id != val_id:
                    emit(key_id, msg['plural_num'] + 1, val)
        elif msg['val'].get(0):
            for field in msg['val'][0].split(b'\\n'):
                if field[:14].lower() == b'plural-forms: ':
                    emit(0, 0, field[14:])
                    break
        msg = {'ctxt': None, 'id': None, 'id_plural': None, 'val': {}, 'plural_num': -1, 'cur': None}

    with open(in_path, 'rb') as f:
        for line in f:
            if line.startswith(b'msgctxt "'):
                if msg['id'] or msg['val'].get(0):
                    flush()
                msg['ctxt'] = b''
                msg['cur'] = ('ctxt', None)
            elif line.startswith(b'msgid "'):
                if msg['id'] or msg['val'].get(0):
                    flush()
                msg['id'] = b''
                msg['cur'] = ('id', None)
            elif line.startswith(b'msgid_plural "'):
                msg['id_plural'] = b''
                msg['cur'] = ('id_plural', None)
            elif line.startswith(b'msgstr "') or line.startswith(b'msgstr['):
                if line[6:7] == b'[':
                    end = line.find(b']', 7)
                    pnum = int(line[7:end])
                else:
                    pnum = 0
                if pnum >= 10:
                    raise SystemExit('Too many plural forms')
                msg['plural_num'] = pnum
                msg['val'][pnum] = b''
                msg['cur'] = ('val', pnum)

            if msg['cur'] is not None:
                chunk = extract_string(line)
                if chunk:
                    kind, idx = msg['cur']
                    if kind == 'val':
                        msg['val'][idx] += chunk
                    else:
                        msg[kind] += chunk
        if msg['id'] or msg['val'].get(0):
            flush()

    if offset > 0:
        entries.sort(key=lambda e: e[0])
        with open(out_path, 'wb') as out:
            out.write(payload)
            for e in entries:
                out.write(struct.pack('>IIII', *e))
            out.write(struct.pack('>I', offset))
    elif os.path.exists(out_path):
        os.unlink(out_path)


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit(f'Usage: {sys.argv[0]} input.po output.lmo')
    compile_po(sys.argv[1], sys.argv[2])
PY
}

build_i18n() {
	local po2lmo i18n po lang out_lmo
	po2lmo="$(command -v po2lmo || true)"
	i18n=pkg/luci-app-easyfrpc/data/usr/lib/lua/luci/i18n
	rm -rf "$i18n" && mkdir -p "$i18n"
	for po in po/*/*.po; do
		lang="$(basename "$(dirname "$po")")"
		out_lmo="$i18n/$(basename "$po" .po).$(lc_alias "$lang").lmo"
		if [ -n "$po2lmo" ]; then
			"$po2lmo" "$po" "$out_lmo"
		else
			po2lmo_py "$po" "$out_lmo"
		fi
	done
	chmod 0644 "$i18n"/*.lmo
}

if [ "$BUILD_LUCI" = "1" ]; then
	echo "==> 编译翻译"
	build_i18n
	echo "==> 打包 LuCI ($PKG_FORMAT, 架构无关)"
	build_pkg pkg/luci-app-easyfrpc all
fi

echo "==> 完成"
ls -la "$OUT"
