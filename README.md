# dsh-workspace-default-dir

让 dsh（DeepSeek Harness）的「添加工作区 → 选择工作区目录」对话框**默认打开在你指定的目录**（例如 `E:\python_project`），而不是 Windows 用户主目录。

Make dsh's workspace directory picker ("Add workspace → Select workspace directory") **open at your chosen directory by default**, instead of the Windows user home.

> 上游 dsh（0.1.0-rc.6）的两个目录选择后端都硬编码初始位置：原生对话框不调用 `IFileDialog::SetFolder`，应用内浏览（browse）后端默认 `homedir()`。本插件通过**最小、幂等的补丁**让两者都读取 `DSH_PICKER_INITIAL_DIR`，并在 dsh 启动时**自动自愈**（dsh 升级恢复原文件后自动重打）。

## 安装

```bash
# 在 dsh 配置文件（profile）中安装本插件（web profile 即当前 GUI）
dsh plugin --profile web add https://github.com/dragan2023/dsh-workspace-default-dir.git
```

安装后**重启一次 dsh web**（插件会在启动时把补丁打到两个选择器后端；原生对话框每次弹窗新起子进程，天然热加载）。

如果 pnpm 提示需要放行构建脚本（git 安装的包），按提示把包名加入 profile 的 `pnpm-workspace.yaml` 的 `allowBuilds` 后重跑即可。

## 使用

```bash
# 设置默认目录（用户级持久化；Windows 用 setx 写入注册表）
dsh-workspace-default-dir set E:\python_project

# 查看当前默认目录
dsh-workspace-default-dir get

# 清除设置（回到主目录默认）
dsh-workspace-default-dir clear

# 立即重打补丁（幂等；dsh 升级后、重启前可手动执行）
dsh-workspace-default-dir patch

# 查看补丁状态与当前目录
dsh-workspace-default-dir status
```

设置后**重启一次 dsh web** 生效（browse 后端模块在启动时加载；原生后端无需重启）。

## 工作原理

- **配置源**：环境变量 `DSH_PICKER_INITIAL_DIR`（Windows 下 `setx` 持久化到 `HKCU\Environment`）。
- **兜底**：两个补丁后端都先读进程环境变量，读不到再直接 `reg query HKCU\Environment` —— 绕开"Explorer 环境陈旧"问题（从 Explorer 拉起的进程在 `setx` 后拿不到新变量）。
- **原生后端**（`dsh-host-directory-picker-native`）：在弹窗前调用 `IFileDialog::SetFolder`（vtable slot 12；注意 `SetDefaultFolder`/slot 11 只会"默认选中"而不会导航，实测无效）。
- **browse 后端**（`dsh-host-directory-picker-browse`）：`list()` 无参时默认目录改为 `configuredInitialDir() ?? home`。browse 后端在 webserver 绑非 127.0.0.1（如局域网 `0.0.0.0`）时被自动选用，所以两个后端都要覆盖。
- **自愈**：插件在每次 dsh 启动时幂等检查并重打补丁（`lib/patches.js` 内的编辑对与 dsh 版本无关、只增不改）。`node --test` 用"反向还原→重新打补丁"的方式验证编辑对（见 `test/patches.test.js`）。

## 升级 / 重装 dsh 后

1. 先跑 `dsh-workspace-default-dir patch`（立即重打），再重启 dsh web；
2. 或者直接重启 dsh web 两次（第一次启动时插件自动自愈，第二次加载到补丁后的 browse 模块）。

## 卸载

```bash
dsh plugin --profile web remove dsh-workspace-default-dir
dsh-workspace-default-dir clear   # 可选：清除默认目录设置
```

卸载后已打的补丁会留在原文件里（行为不变，仍读取环境变量）；要完全还原请重装 `@deepseek-ai/dsh` 或手动反向应用 `lib/patches.js` 中的编辑对。

## 已知限制

- 属于"补丁型"插件：需要修改 dsh 安装目录内的两个包文件（插件自动完成、幂等、只增不改）。更彻底的方案是上游合并支持（见 [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)）。
- browse 后端的补丁在 dsh **启动时**加载，改动后需要重启一次 dsh web。
- 仅验证于 Windows + dsh 0.1.0-rc.6；其他平台/版本如编辑对不匹配会打印警告并跳过（不会影响 dsh 启动）。

## License

MIT