# 自定义智能体接入模板（双协议桥接）

按 Antumi 的公共协议（[docs/ADAPTERS.md](../../docs/ADAPTERS.md)）接一个第三方智能体：**公共协议是 Antumi 这边定死的（stdio JSON-RPC / ACP + `antumi/*` 扩展），您只需要写一个「两边转换」的桥**，把 Antumi 的帧翻成智能体自己的协议、把智能体的回答翻回 ACP。不用改 Antumi 代码，也不用 fork。

## 直接用这个模板试

模板自带一个用私有协议说话的演示智能体（`private-agent.mjs`），以及把它的协议翻成 ACP 的桥（`bridge.mjs`），开箱即可跑通：

1. 复制整个文件夹到 `~/.antumi/adapters/<你的 id>/`，或在 **设置 → 外部智能体 → 添加接入… → 从文件夹导入…** 选这个文件夹（Antumi 会校验 `manifest.json` 并复制过去）。`manifest.json` 里的 `id` 才是接入标识。
2. 点「重新检测」，在「自定义智能体」下能看到「示例接入」；齿轮里的「运行后端」可选默认用哪个接入。
3. 新建会话选「示例接入」，发一句话，应收到「桥接回声：……」——这句话经过 `bridge.mjs` 的两次协议转换。

## 接自己的智能体时改什么

1. `manifest.json`：
   - `id`（kebab-case，2–40 字符）、`label`、图标（可选 `icon.png`（或 `icon.svg`）放在 manifest 旁，写 `"icon": "icon.png"`）。
   - `command.argv`：Antumi 启动桥的 argv。桥后面的参数会传给私有智能体；像路径的项（含分隔符、以 `.` 开头或绝对路径）按 manifest 所在文件夹解析，纯名字走 `PATH`。
   - `modes` 声明支持哪些 Antumi 模式；若智能体的 ACP 会话模式 id 与 Antumi 叫法不同，用 `modeValues` 映射（如 `{ "ask": "default", "auto": "acceptEdits" }`）。没映射的模式不切换，沿用智能体自己的默认模式。
   - `capabilities` 不写就是最保守的一档（readOnly/bypass/autoMode 等都关，`userMcp` 默认开）；声明的字段会参加权限、技能、MCP、定时等判断。
2. `bridge.mjs`——**只需要改两个函数**：
   - `toAgent(frame)`：Antumi 的帧 → 智能体的协议；返回要写给智能体 stdin 的行。桥自己应答的帧（`initialize`、`session/new`、`antumi/list_models`）已经写好。
   - `fromAgent(line)`：智能体的一行输出 → Antumi 的 ACP 帧（`agent_message_chunk` 流式文本、`session/request_permission` 审批、`session/prompt` 的结果 `{ stopReason: 'end_turn' }`）。
   - 私有智能体本身就说标准 ACP 时，不需要桥，`command.argv` 直接写它的 ACP 启动命令即可。
3. 若私有协议不是换行 JSON，把桥里 stdin/stdout 的解码/编码换成该协议（任意语言都行，Antumi 只管 spawn 和管道）。

## 文件

- `manifest.json`：接入声明，字段表见 [docs/ADAPTERS.md](../../docs/ADAPTERS.md)。
- `bridge.mjs`：双协议桥骨架，含 Antumi → 智能体、智能体 → Antumi 两个转换函数。
- `private-agent.mjs`：私有协议演示智能体，用来开箱验证桥接链路（接真实智能体时删掉或替换）。

## 验证

放进 `~/.antumi/adapters/` 后（或点「添加接入…」导入），在 设置 → 外部智能体 → 自定义智能体 里展开该行：

- 已安装的接入会列出 label 与 id；
- 没能加载的文件夹会列出原因（如缺 `manifest.json`、字段不合法、`id` 重复）。
