# dsh-workspace-default-dir

让 dsh（DeepSeek Harness）的「添加工作区 → 选择工作区目录」对话框**默认打开在你指定的目录**（例如 `E:\python_project`），而不是 Windows 用户主目录。

Make dsh's workspace directory picker ("Add workspace → Select workspace directory") **open at your chosen directory by default**, instead of the Windows user home.

## 功能

- **GUI 设置卡片**：dsh「设置 → 工作区默认目录」页面，输入路径点保存即可，无需命令行。
- **CLI 备用**：`dsh-workspace-default-dir set/get/clear/patch/status`。
- **双后端覆盖**：原生 Win32 对话框（`IFileDialog::SetFolder` slot 12）与 browse 应用内选择器（webserver 绑非 127.0.0.1 时自动启用）都生效。
- **注册表兜底**：读取进程环境变量失败时直接查 `HKCU\Environment`，绕过 Explorer 环境陈旧问题（`setx` 后无需重启 Explorer）。
- **启动自愈**：每次 dsh 启动幂等检查并重打补丁，dsh 升级恢复原文件后自动修复。

> 上游 dsh（0.1.0-rc.6）的两个目录选择后端都硬编码初始位置：原生对话框不调用 `SetFolder`，browse 后端默认 `homedir()`。本插件通过最小、幂等的补丁让两者都读取 `DSH_PICKER_INITIAL_DIR`。

## 安装

```bash
dsh plugin --profile web add https://github.com/dragan2023/dsh-workspace-default-dir.git
```

安装后**重启一次 dsh web**（browse 后端模块在启动时加载补丁；原生对话框每次弹窗热加载）。pnpm 如提示 allowBuilds，按提示放行后重跑。

## 使用（GUI 设置卡片）

重启后进入 **设置（Settings）→ 工作区默认目录**：

1. 输入绝对路径，例如 `E:\python_project`；
2. 点「保存」——下次打开「添加工作区」即定位到该目录（无需再重启）；
3. 「清除」恢复默认（打开用户主目录）。

## 使用（CLI）

```bash
dsh-workspace-default-dir set E:\python_project   # 设置默认目录
dsh-workspace-default-dir get                     # 查看当前默认目录
dsh-workspace-default-dir clear                   # 清除设置
dsh-workspace-default-dir patch                   # 立即重打补丁（幂等）
dsh-workspace-default-dir status                  # 查看补丁状态
```

CLI 与 GUI 写的是同一个 `DSH_PICKER_INITIAL_DIR`（setx 持久化），互相同步。

## 工作原理

- **配置源**：环境变量 `DSH_PICKER_INITIAL_DIR`（Windows 下 `setx` 持久化到 `HKCU\Environment`）。
- **宿主路由** `/api/workspace-default-dir`：GET 返回当前值；POST 校验（必须是存在的绝对目录，空串=清除）后持久化并同步环境变量。
- **原生后端补丁**（`dsh-host-directory-picker-native/lib/worker.cjs`）：弹窗前调用 `IFileDialog::SetFolder`（vtable slot 12；`SetDefaultFolder`/slot 11 不会导航，实测无效）。
- **browse 后端补丁**（`dsh-host-directory-picker-browse/lib/index.js`）：`list()` 无参时默认目录改为 `configuredInitialDir() ?? home`。
- **客户端卡片**（`lib/client.js`）：注册为一级设置页 `settings.section`，纯 React + fetch，无设置域依赖。

## 升级 / 重装 dsh 后

1. `dsh-workspace-default-dir patch` 立即重打，再重启 dsh web；或
2. 直接重启 dsh web 两次（启动自愈）。

## 卸载

```bash
dsh plugin --profile web remove dsh-workspace-default-dir
dsh-workspace-default-dir clear   # 可选
```

## 从源码构建（贡献者）

客户端 bundle 使用 dsh-web-ui 全家桶仓库的 tsdown 工具链构建（`shared/tsdown.client.ts` 预设）：

```bash
git clone https://github.com/zhu1090093659/dsh-web-ui.git
cd dsh-web-ui && pnpm install
# 将本仓库 packages/dsh-workspace-default-dir 放入 dsh-web-ui/packages/ 后：
pnpm --filter dsh-workspace-default-dir build
cp packages/dsh-workspace-default-dir/lib/*.js <本仓库>/lib/
```

`node --test` 用「反向还原→重新打补丁」的方式验证编辑对（`test/patches.test.js` + `test/patches.src.test.ts`）。

## 已知限制

- 属于"补丁型"插件：需要修改 dsh 安装目录内的两个包文件（插件自动完成、幂等、只增不改）。更彻底的方案是上游合并支持（见 [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)）。
- browse 后端补丁在 dsh 启动时加载，安装/升级后需重启一次 dsh web。
- 仅验证于 Windows + dsh 0.1.0-rc.6；其他平台/版本如编辑对不匹配会打印警告并跳过（不影响 dsh 启动）。

## License

MIT