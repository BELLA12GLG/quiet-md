# Quiet 安卓纯离线版优化开发与全流程质量闭环项目书

- **项目仓库**：`BELLA12GLG/quiet-md`（分支：`android-port`，基于上游 `s1dashu/quiet-md v0.2.16`）
- **核心目标**：打造 100% 纯离线、零网络权限、零 GMS 依赖、完整移植桌面全部非联网功能、视觉风格与原版高度一致、且经过真机/模拟器自动化闭环复测达到 **0 崩溃 / 0 Fatal / 0 ANR** 的安卓版 Quiet。

---

## 一、全应用行为与交互覆盖矩阵（审计范围）

为确保无遗漏，将整个安卓应用划分为 **8 大功能域、32 项核心行为路径**，每一项均纳入代码静态审计与模拟器实机复测：

| 域 | 模块 | 必须覆盖的具体行为与边界过程 | 离线/合规验收标准 |
|---|---|---|---|
| **1. 启动与生命周期** | 冷启动 / 热启动 / 前后台切换 / 强杀恢复 | 首次冷启动自动建库并导入《开始指南》；退后台自动 `flush` 保存；杀进程重开恢复状态；横竖屏/分屏/深浅色系统切换不白屏、不闪退 | 零登录页拦截、零网络请求、状态栏图标随主题自动反色 |
| **2. 权限与离线合规** | Manifest / Gradle / Kotlin / Rust | 校验 APK 权限表、`dex` 类表、Rust 符号表与运行期行为 | 无 `INTERNET`、无 `ACCESS_NETWORK_STATE`、无 GMS/CredentialManager/BlockStore、无后台更新/遥测/崩溃上报/在线字体与外链图片拉取 |
| **3. 导航与侧栏抽屉** | 手机抽屉 / 平板固定侧栏 / 顶部栏 / 返回键 | 抽屉滑出/关闭、添加/导入本地文件夹、顶层文件夹排序与右键菜单、置顶区、搜索、批量管理（复制/移动/删除）、底部仅显示「设置」并避让手势条 | 抽屉底部无账号行、文件夹菜单无「同步到云端」、Back 键按「收键盘 → 关浮层 → 关抽屉 → 退上一页 → 退后台」逐层响应 |
| **4. 文件夹页与列表** | 卡片/列表视图 / 筛选排序 / 手势 | 文件夹首页滚动与惯性甩动、下拉显搜索框、列表左滑置顶/删除、长按预览菜单、右下角 FAB 新建文档/子文件夹/画板 | 列表渲染 60fps、窄屏无横向裁切、点击文件夹名展开/进入逻辑一致 |
| **5. 核心文档编辑器** | 富文本 / Markdown / DocxXML / 触摸与 IME | 标题与正文切换、中文拼音组字/选词/上屏/回车分块/块首退格合并、斜杠 `/` 菜单（列表/平铺）、行内样式、待办/列表/引用/提示块/代码块（换行与缩进）/分栏/表格、长按选词与编辑菜单、键盘弹出避让光标 | 100% 离线编辑与自动保存、支持新建子文档、评论栏与行内评论可用 |
| **6. 专业本地块能力** | 公式 / Mermaid / 画板 / 图片与附件 | KaTeX 数学公式渲染、Mermaid 流程图渲染、Excalidraw 风格画板绘制/缩放/平移/离线小赖中文字体/导出 PNG、本地图片插入/裁切/缩放/对齐/灯箱预览、文档附件打开 | 全部纯本地计算与渲染，不因无网降级或报错 |
| **7. 设置全页面与本地运维** | 通用 / 外观 / 编辑 / 回收站 / 更新日志 | 逐一进入每个设置子页并操作每一项开关/下拉/分段/输入框；主题切换与预览、本机字体搜索与切换、字号/行高/段距自定义、本机历史版本开关/份数/清除、系统拼写检查与自定义词典、回收站还原与清空、更新日志展开 | **彻底移除「关于」「同步」「网络与隐私」「Agent」**；点击「编辑」等任意设置子页 0 崩溃、窄屏控件无溢出 |
| **8. 系统级本地互通** | SAF / FileProvider / Intent / 磁贴 / 快捷方式 | 系统「文件」App 访问「Quiet」目录（`QuietDocumentsProvider`）；导出 Markdown 与系统分享（`FileProvider`）；外部 App `ACTION_VIEW` 打开 `.md`/`.xml`/`.txt`；外部 `ACTION_SEND` 分享文本/文件导入；桌面长按快捷方式与下拉快速设置磁贴新建笔记 | 全部走本地路径与安全内部路由，不暴露 `/data/user/0/...` |

---

## 二、当前已定位问题与隐患清单（Round 1 诊断）

1. **【P0 崩溃】点击「设置 → 编辑」闪退**
   - **根因 1**：`src/settings/spelling.rs` 的 `spelling_field()` 在 `SettingsView::render` 渲染期间动态执行 `cx.new(Input::new)` 与 `cx.subscribe(...)`，在 GPUI 渲染阶段修改实体图/订阅表极易触发重入崩溃。
   - **根因 2**：`Spelling.kt` 中 `TextServicesManager.newSpellCheckerSession(...)` 在不同安卓机型/无默认拼写服务的 ROM 上可能抛出非 `Exception` 的 `Throwable` 或阻塞主线程（`done.await(3s)` 触发 ANR/崩溃）。
   - **根因 3**：此前放开 `let ios = cfg!(target_os = "ios")` 后，桌面专属的 `group-quick-notes`（快速笔记独立窗口配置，含固定 `200px` 宽度输入框）在手机端被一并渲染，既无对应窗口能力又挤压窄屏布局。
   - **修复方案**：
     - 将 `spelling_field` 移至 `SettingsView::new` 提前初始化，消除渲染期 `cx.new` / `cx.subscribe`；
     - 在 `Spelling.kt` 中全面使用 `try { ... } catch (_: Throwable)` 兜底，并缩短同步等待超时（500ms）+ 缓存可用性探测结果，绝不阻塞/崩主线程；
     - 在 `editing_page` 中仅保留移动端可用的本地编辑项（隐藏桌面专属的 `group-quick-notes`），并对手机端多段选择器启用 `flex_wrap().h_auto()` 防止溢出。

2. **【P0 需求】彻底移除整个「关于」页面及全部入口**
   - **涉及位置**：
     - `src/settings/view.rs`：从手机设置首页 `more` 卡片移除 `Page::About`，并将 `Page::About` 渲染分支在 Android 上兜底返回 `general_page`；
     - `src/app/settings.rs`：从平板设置侧栏 `NAV` 过滤移除 Android 上的 `Page::About`；
     - `src/app.rs`：`OpenAbout` 与 `CheckForUpdates` 动作在 Android 上空操作，不再触发跳转或更新检查。

3. **【P1 离线净化】清理设置页残留的联网偏好与文案**
   - `src/settings/view.rs`：`general_page` 中「网页搜索」搜索引擎选择在离线 Android 下隐藏；历史版本描述文案去掉「云同步的历史版本」等误导性表述（或在离线模式保持简洁准确）。

4. **【P1 质量基建】缺少真机/模拟器自动化闭环复测**
   - 仅靠 `cargo rustc` 与 `assembleDebug` 编译通过无法发现运行期 JNI/GPUI 崩溃。
   - 新增 `.github/workflows/android-e2e-audit.yml`：在 GitHub Actions `ubuntu-24.04`（KVM 加速）启动真实 Android 模拟器，自动安装最新离线 APK，全路径遍历点击所有设置子页（含**设置 → 编辑**）、抽屉侧栏、新建文档、中文输入、返回键与外部 `ACTION_SEND` 导入，实时扫描 `logcat` 崩溃/panic/ANR 并输出每一步真实截屏。

---

## 三、开发修复与自动化复测闭环流程

```
[第 N 轮静态审计 + 崩溃定位]
        │
        ▼
[精准代码修复 + Android Clippy (-D warnings) 校验]
        │
        ▼
[CI 构建 arm64-v8a / x86_64 离线 APK + 16 KB 页对齐校验]
        │
        ▼
[CI Android 模拟器真机启动 + 全路径自动遍历 + Logcat 监控 + 实机截屏]
        │
        ├── 发现任何 Fatal / Panic / ANR / 异常 UI ──► 提取完整堆栈与截屏 ──► 回到第 N+1 轮修复
        │
        └── 0 Fatal / 0 Panic / 0 ANR / 全页面视觉与交互通过 ──► 签发最终离线版 APK
```

### 零错误验收退出标准（Exit Criteria）
1. `cargo clippy --locked --target aarch64-linux-android -p quiet_md -p fdl_core -- -D warnings` 0 警告 0 错误。
2. APK `AndroidManifest.xml`（经 `aapt2 dump permissions` 核验）不含任何网络或敏感权限。
3. Android 模拟器实机全路径遍历脚本通过：冷启动直进首页、抽屉、设置首页（无「关于/同步/网络与隐私/Agent」）、通用、外观、**编辑**、回收站、更新日志、新建文档与中文输入、外部 `ACTION_SEND` 分享导入、`quiet-shortcut:new` 快捷新建，全程 `logcat` 零 `FATAL EXCEPTION`、零 `panicked at`、零 `SIGSEGV/SIGABRT`、零 `ANR`。
