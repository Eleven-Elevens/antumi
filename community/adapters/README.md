# 自定义智能体接入目录

这里收录经过审核的第三方 Antumi 接入（[docs/ADAPTERS.md](../../docs/ADAPTERS.md)）。通过 Pull Request 提交，合并后随仓库发布；Antumi 不会自动安装任何接入，用户把接入文件夹放进 `~/.antumi/adapters/` 才会启用。

## 提交

在 `index.json` 的 `adapters` 数组里追加一项：

```json
{
  "id": "my-agent",
  "name": "My Agent",
  "description": "一句话说明这个接入是什么、怎么连。",
  "author": "你的 GitHub 用户名",
  "repository": "https://github.com/you/my-agent-antumi",
  "manifest": "https://raw.githubusercontent.com/you/my-agent-antumi/main/manifest.json",
  "icon": "https://raw.githubusercontent.com/you/my-agent-antumi/main/icon.png"
}
```

- `id` 与接入 `manifest.json` 的 `id` 一致（kebab-case，2–40 字符）。
- `repository` 是接入所在仓库，仅接受 https 地址。
- `manifest` 可选，填 `manifest.json` 的原始文件地址（https）。
- `icon` 可选，填图标的 https 地址。

提交前请确认接入的 `manifest.json` 符合 [docs/ADAPTERS.md](../../docs/ADAPTERS.md)，并在本地 `~/.antumi/adapters/` 里跑通：重启 Antumi 后，在 设置 → 智能体 → 自定义智能体 下能看到它并开始对话。

`index.json` 的结构由 `AdapterIndex`（`packages/protocol/src/adapter-manifest.ts`）校验，`pnpm test` 会检查本目录的文件。
