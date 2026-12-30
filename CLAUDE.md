# 在这个仓库里干活的规矩

这个仓库是一套设计系统，名字叫“圆润版”。

| 文件 | 是什么 |
|---|---|
| `DESIGN.md` | 规定本身。文末的令牌块是所有数值的唯一出处 |
| `showcase.html` | 实物展示页。由工具生成，不手改 |
| `REVIEW.md` | 交付前自查清单 |
| `setup/CLAUDE-snippet.md` | 贴进别的项目的 `CLAUDE.md` 的那一段 |
| `setup/cloud-setup.sh` | 云端环境的设置脚本，把同样的一段写进所有云端会话的个人说明 |
| `src/parts/` | 展示页的源文件，按文件名的数字顺序拼接 |
| `src/photos/` | 展示页用的真实照片，来源记在 `CREDITS.md` |
| `tools/` | `build.mjs` 生成展示页，`check.mjs` 自动检查，`test-showcase.cjs` 展示页自测 |
| `preview/` | `README.md` 里用的三张预览截图 |

## 说话和写字

- 回复和文档都用中文，写给不写代码的人看：先说结论，说大白话，少用术语。
- 文档里不用表情符号，不用间隔号和竖线串信息，不用 `DESIGN.md` 第 3.2 节列出的那些空话。
- 不在任何文件里写人的姓名、邮箱、公司名。

## 改设计时的顺序

1. 先改 `DESIGN.md` 文末的令牌块。深色有两段，内容必须完全相同，两段都要改。
2. 再改正文里对应的表格和规则。
3. 需要时改 `src/parts/` 里的展示页源文件。
4. 运行 `node tools/build.mjs` 重新生成展示页。
5. 运行 `node tools/check.mjs`，必须通过。
6. 改了展示页的话，运行自测，三种情况各一遍，必须全过：

   ```bash
   node tools/test-showcase.cjs
   ```

   ```bash
   RM=1 node tools/test-showcase.cjs
   ```

   ```bash
   DARK=1 node tools/test-showcase.cjs
   ```

7. 改了 `tools/check.mjs` 的话，运行 `node tools/check.mjs --selftest`。
8. 在 `DESIGN.md` 第 12 节的修改记录里加一行。
9. 自己打开展示页，在浅色、深色、手机宽度下各看一眼，再交付。
10. 长相变了的话，重拍 `preview/` 里的三张截图。拍玻璃时浏览器要开显卡合成，原因见 `DESIGN.md` 附录 A 第 20 条。

自测需要 Playwright 和它带的 Chromium。没有的话，说明没法跑，不要假装跑过。

## 改“要贴的那一段”时

1. `setup/CLAUDE-snippet.md` 和 `setup/cloud-setup.sh` 里的那一段要一字不差，两处一起改。每行不超过 200 字节。
2. 运行 `node tools/check.mjs`，它会核对这两处。
3. 云端环境里存着的是脚本的副本，不会自己更新。改完后把 `setup/cloud-setup.sh` 的全文重新提交给云端环境，仓库主人点同意后，新开的会话才用上新的。

## 展示页

- 单个文件，不依赖任何库，不联网也能打开。
- 颜色、字号、间距、圆角、阴影、动效只用令牌，不在 `src/parts/` 里写死数值。
- 新增组件时：在对应的片段里加结构、样式、交互；在说明栏写清什么时候用；在 `tools/test-showcase.cjs` 里加对应的检查。
- 故意违规的反面例子用 `lint-ignore-start` 和 `lint-ignore-end` 包起来，并写明原因。
- 照片只用授权清楚的真实照片，放进 `src/photos/`，来源记进 `CREDITS.md`。

## 不要做

- 不要手改 `showcase.html`。
- 不要引入令牌块里没有的颜色、字号、圆角。确实需要时，先加进令牌块，并把对比度算进 `DESIGN.md` 第 2.3 节的表。
- 不要为了让检查通过而加 `lint-ignore`。每一处放行都要写得出理由。
- 不要删掉或放宽 `DESIGN.md` 里标了“必须”的规则，除非仓库主人明确这样要求。
- 不要把没验证过的事写成“已验证”。目前只在 Chromium 内核的浏览器里测过。
