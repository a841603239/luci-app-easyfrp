# EasyFrpc

[English](README.md) | 简体中文

> [frp](https://github.com/fatedier/frp) 客户端的 OpenWrt 包，**一个服务同时运行多个独立 frpc 实例**，附带精简的 LuCI 界面。

每个实例是一个独立的 `frpc` 进程，配置文件固定保存在 `/etc/easyfrpc/<实例名>/frpc.toml`，可以单独启停、重启、改名、看日志，互不影响。

两个包均为**全架构通用（`noarch` / `all`）**，不内置 `frpc` 二进制文件。安装后在 **LuCI → 服务 → EasyFrpc → 手动更新** 手动上传适配路由器架构的 `frpc` 或官方 `frp_*_linux_*.tar.gz` 发布包即可。

包名、服务名、配置路径都用 `easyfrpc`，与官方软件源的 `frpc` / `luci-app-frpc` 互不冲突，可以同时安装。

## 为什么需要它

- 官方 `frpc` 包只跑一个 `frpc` 进程、一份配置。这里可以同时运行多个 `frpc` 实例分别连接不同 `frps` 服务器，重启其中一个不影响其他实例。
- 官方 `luci-app-frpc` 用 UCI 表单逐项填写，再生成配置文件；这里直接编辑原生 TOML，格式和 frp 文档一致，现成的 `frpc` 配置可以原样粘贴进来。
- 不需要按架构分别打包：包体积小且全架构通用，上游 `frp` 发布新版本时直接在 LuCI 里上传即可更新。

## 组成

| 包 | 内容 |
|----|------|
| `easyfrpc` | procd 多实例服务 `/etc/init.d/easyfrpc` + UCI 配置 + 管理脚本 `/usr/libexec/easyfrpc/ctl` |
| `luci-app-easyfrpc` | LuCI 界面（服务 → EasyFrpc：**配置**、**日志**、**手动更新**），英文界面 + 简体中文翻译 |

```text
pkg/easyfrpc/           服务包(CONTROL + data 安装树)
pkg/luci-app-easyfrpc/  LuCI 包
po/zh_Hans/             LuCI 中文翻译
build.sh                编译翻译并打包 .ipk / .apk (无需 OpenWrt SDK)
```

## 构建

依赖 `tar`、`python3`（若系统已安装 `po2lmo` 则优先使用）；打包 `.apk` 需要 `apk-tools` v3（支持 `apk mkpkg`）。

```sh
./build.sh                        # 打包架构无关的 .ipk
PKG_FORMAT=apk ./build.sh         # 打包 OpenWrt 25.12+ 的 .apk (noarch)
PKG_FORMAT=both ./build.sh        # 同时打包 .ipk 与 .apk
VERSION=1.2.0 ./build.sh          # 指定两个包的版本号，CI 用 tag 设置
```

产物输出在 `out/`。

## 安装与配置

### OpenWrt 25.12+（`apk`）

```sh
apk add --allow-untrusted ./easyfrpc_*_noarch.apk ./luci-app-easyfrpc_*_noarch.apk
```

### OpenWrt <= 24.10（`opkg`）

```sh
opkg install easyfrpc_*_all.ipk luci-app-easyfrpc_*_all.ipk
```

### 上传 `frpc` 程序

安装完成后，打开 **LuCI → 服务 → EasyFrpc → 手动更新**，上传以下任一文件即可：
- 对应路由器架构的 Linux `frpc` 可执行文件，或
- 来自 [fatedier/frp](https://github.com/fatedier/frp/releases) 的官方 `frp_*_linux_*.tar.gz` 发布压缩包。

替换 `/usr/libexec/easyfrpc/frpc` 前会自动校验 ELF 格式、路由器架构兼容性、确认为 `frpc` 程序以及目标闪存可用空间，确认后自动替换并重启运行中的实例。

### UCI 与命令行

装完带一个停用的示例实例 `main`。在 LuCI 里填好配置后启用，或者直接编辑 `/etc/easyfrpc/<实例名>/frpc.toml`：

```sh
# /etc/config/easyfrpc
config instance 'office'
	option enabled '1'
config instance 'home'
	option enabled '1'
```

```sh
/etc/init.d/easyfrpc reload                   # 只重启配置文件或开关有变化的实例
/etc/init.d/easyfrpc restart office           # 只重启一个实例
/usr/libexec/easyfrpc/ctl rename office work  # 改名, 配置目录一起改
logread -e '^frpc-office\['                   # 单个实例的日志
```

实例名只能用字母、数字和下划线。每个启用的实例以 `frpc -c /etc/easyfrpc/<实例名>/frpc.toml` 运行；配置文件不存在或为空时会跳过并在日志里记录警告。

## LuCI

- **配置页签**：
  - 采用原生 LuCI 二级页签（`.cbi-tabmenu`）切换实例（实时显示运行状态点与 `*` 未保存标记），页签栏末尾支持一键 `+ 添加实例`（可自动填入示例 `frpc.toml` 配置）。
  - 采用完全跟随当前 LuCI 主题的原生 `.cbi-section` 表单布局：依次提供运行状态、启用复选框、`重启FRPC` / `重命名实例` / `删除实例` / `检查toml格式` 快捷操作按钮，支持 Tab 缩进与 `Ctrl/Cmd + S` 快捷保存的全宽原生 TOML 编辑器（左下方显示配置文件路径与行数），底部使用原生 `.cbi-page-actions` 执行 `重置` 与 `保存并应用`。
  - 保存时先通过 `frpc verify` 即时校验配置语法（若已安装 `frpc`），校验通过后原子落盘、提交 UCI 并 reload，只有改动过的实例会重启；校验未通过则以原生错误提示框展示具体错误原因，不会破坏线上运行中的原配置。
  - 新建、改名、删除均通过弹窗立即生效；有未保存的改动时改名会提示先保存。
  - 删除实例时默认勾选同时清理其配置目录（`/etc/easyfrpc/<实例名>`），也可取消勾选以保留配置文件供同名重建沿用。
- **日志页签**：
  - 同样采用原生二级页签（`.cbi-tabmenu`）切换实例，在原生 `.cbi-section` 内提供**清空日志**、复制与下载功能（最多显示最近 500 行，清空仅清理当前视图不破坏路由器系统日志）。
- **手动更新页签**：
  - 展示当前 `frpc` 版本、系统架构、程序路径、文件大小、闪存可用空间与 SHA-256。
  - 支持手动上传 `frpc` 二进制或官方 `.tar.gz` 压缩包，校验通过并确认后自动替换并重启实例。
- 界面默认英文；LuCI 语言为中文，或为“自动”且浏览器是中文时显示中文。

## 行为说明

- 每个实例经 `/var/run/easyfrpc/frpc-<实例名>` 软链接启动，系统日志标签因此是 `frpc-<实例名>[pid]`，日志可以按实例区分。
- 进程由 procd 托管，退出后自动拉起。`frp` 默认登录失败就退出，想让它一直重试可在配置里加 `loginFailExit = false`。
- `frpc` 默认输出带颜色的日志，建议在配置里加 `log.disablePrintColor = true`；不加也行，LuCI 会把颜色码去掉。

## 翻译

界面源码里写英文并用 `_()` 包起来，中文加到 `po/zh_Hans/easyfrpc.po`。
构建时编成 `/usr/lib/lua/luci/i18n/easyfrpc.zh-cn.lmo` 打进 LuCI 包。

## License

本项目采用 [MIT 许可证](LICENSE)。
