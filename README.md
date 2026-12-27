<p align="center">
  <img src="app/poses/1.png" width="108" alt="螃蟹帽">
  <img src="app/poses/0.webp" width="154" alt="噜噜挥手打招呼">
  <img src="app/poses/6.png" width="108" alt="推眼镜">
</p>

<h1 align="center">噜噜小伙伴 · Lulu Codex Companion</h1>
<p align="center">在 Windows 桌面上看 Codex 任务进度，点一下就能回到对话。</p>
<p align="center">
  <a href="https://github.com/Elliot-0118/lulu-codex-companion/releases/download/v1.3.12/Lulu-v1.3.12-Windows-x64.zip"><b>下载 Windows x64 版</b></a> ·
  <a href="https://github.com/Elliot-0118/lulu-codex-companion/releases/latest">版本与校验值</a> ·
  <a href="docs/guide.txt">使用说明</a> ·
  <a href="#从源码构建">从源码构建</a>
</p>

> **免责声明与版权说明**
>
> 本项目为个人兴趣驱动的非官方同人作品，免费分享，仅用于学习、交流与技术研究。发布者未将本项目用于商业活动。
>
> 角色形象、图片、动画、图集、视频及其他第三方素材的权利归各自权利人所有。发布者不主张对这些素材享有著作权，与原版权方无官方关联，也未取得其授权。
>
> 本声明不授予任何代码或素材的使用、修改、传播或商业使用权。使用相关内容前，请核实适用的许可并取得必要授权。
>
> 如有侵权，请通过 [GitHub Issues](https://github.com/Elliot-0118/lulu-codex-companion/issues) 联系发布者，发布者将及时处理或下架相关内容。

## 第一次使用

1. 在 Windows 10 或 11 的 64 位电脑上下载上方的 ZIP，完整解压到准备长期保留的目录。GitHub 的 **Source code** 压缩包仅供开发。
2. 打开解压后的 **Lulu** 文件夹，双击 **Lulu.exe**。运行包已带 Electron，无需另装 Node.js 或 Codex++。程序未签名，请核对来源和校验值。
3. 拖动噜噜到屏幕一角。点对话标题回到 Codex，点 **＋** 新建对话，右键噜噜打开设置。

> **首次启动会启用跟随功能**，为当前 Windows 用户添加登录启动项 LuluFollow。它在后台等待 Codex 桌面进程启动或退出。可在右键菜单关闭。更新、移动或卸载前，先关闭跟随并退出噜噜，再处理解压目录。

## v1.3.12 更新

改进了打开新对话或切换窗口后，偶尔拖不动噜噜、点击 **≡** 没反应的问题。正常输入优先。按住脸或身体后，如果常规处理没有接手，噜噜会尝试通过 Windows 助手恢复拖动。

从旧版升级时，请先关闭旧版的跟随功能并退出噜噜。把新版完整解压到独立目录，启动新版后按需重新开启跟随。请勿只替换 Lulu.exe。

## 日常操作

| 想做什么 | 怎么操作 |
| --- | --- |
| 找到正在等待处理的任务 | 看桌面横排，点列表按钮展开。最多列出最近 48 小时的 20 条对话。 |
| 回顾任务进展 | 点“详情”看最近三轮问答。“复制并跳转”会替换剪贴板，消息由你在 Codex 中发送。 |
| 共享屏幕 | 开启隐私模式隐藏标题和详情，或点 **−** 关闭横排并停止列表读取。点 **≡** 恢复。 |
| 换个造型 | 右键选择 12 种造型之一，也可以每 5 分钟轮换。支持四档大小。 |
| 看到完成提醒 | 在菜单中开启任务动作或雪夜圣诞树特效。两项默认关闭。 |

只需要 Codex 内置伙伴时，可以单独使用 [原生精简版](native/Readme.txt)。它使用 Codex 自带的状态切换，不运行独立桌面程序。

## 本地数据与兼容性

- 对话活动默认开启。程序在本机读取 CODEX_HOME（默认 ~/.codex）下的 auth.json 获取账号标识，并以只读方式访问 state 和 thread_history 数据库。切换账号后按当前归属筛选，无法确认时隐藏列表。分享屏幕前请留意桌面可见内容。
- 开启任务动画后会另外监听 sessions 下新增的本机事件。关闭横排与关闭任务动画是两个独立操作。程序不向项目作者上传聊天、凭据或使用记录。
- 位置、静音和造型偏好保存在 %APPDATA%\Lulu Starlight。不要把自己的 auth.json、数据库、日志或聊天截图提交到 GitHub。
- 角色运行时会启动同目录的 `LuluFollow.exe --grip`，退出时一同结束。它通过指针位置判断是否命中角色，仅在命中或延续本次拖动时检查鼠标主键。它不安装全局鼠标钩子，不监听键盘。关闭跟随功能只停止 `--watch`，所以任务管理器中可能同时有两个 LuluFollow 进程。
- `last-input-recovery.json` 在偏好目录中只保留最近一次检测到的手势结果，内容为版本和布尔标记，不保存鼠标坐标或对话内容。
- 跳转需要本机已注册的 codex:// 协议。仅安装命令行、数据库格式变化、旧记录缺少归属或非常规安装路径，都可能影响联动。关闭到托盘时 Codex 进程可能仍在运行。

## 从源码构建

在 Windows x64 上准备 PowerShell 5.1 或更高版本，以及 .NET Framework 4.x 的 64 位 C# 编译器。测试另需 Node.js，已用 26.13.1 验证。构建脚本会下载固定版本的 Electron 45.8.2，并检查 SHA-256。

~~~powershell
git clone https://github.com/Elliot-0118/lulu-codex-companion.git
Set-Location lulu-codex-companion
.\scripts\test.ps1
.\scripts\build.ps1
~~~

已有对应的官方运行时压缩包时，可用以下命令离线构建。

~~~powershell
.\scripts\build.ps1 -ElectronZip .\electron-v45.8.2-win32-x64.zip
~~~

每次构建在 dist 下创建独立目录，输出 Lulu 文件夹和 Windows ZIP，控制台显示路径和哈希。编译时间与打包元数据会影响哈希。测试使用临时数据库和隔离的测试助手，不需要登录真实 Codex 账号。

| 目录 | 内容 |
| --- | --- |
| [app](app) | Electron 主进程、活动列表、菜单、透明窗口及动画资源 |
| [helper](helper) | 管理启动与退出联动、鼠标备用处理的 C# 程序 |
| [native](native) | 可选的 Codex 内置伙伴图集和安装器 |
| [scripts](scripts) · [tests](tests) | 编译、打包与回归测试 |

## 版权与第三方声明

请参阅[项目版权说明](LICENSE)和[素材与第三方组件说明](NOTICE.md)。第三方组件仍适用各自的许可。
