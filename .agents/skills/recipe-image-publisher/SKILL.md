---
name: recipe-image-publisher
description: Use this skill in the HowToCook repo whenever the user wants to publish an already generated recipe image to Xiaohongshu and update recipe-image-publish-status.md. By default, randomly select one recipe whose 生成状态 is 生成成功 and 发布状态 is not 发布成功; also support sequential selection or a user-specified recipe name/path. Trigger for Chinese requests like 随机发布一个菜谱图, 发布已生成菜谱图到小红书, 顺序发布一个未发布菜谱, 指定菜谱发布, or 更新发布状态.
---

# Recipe Image Publisher

This skill publishes one already generated HowToCook recipe image to Xiaohongshu and updates only the publishing columns in `recipe-image-publish-status.md`.

It does not generate images. Use `recipe-image-generator` first when a recipe has no generated image.

## Dependency

Use `xiaohongshu-cli` for every Xiaohongshu operation. Before any `xhs` command, check authentication:

```bash
xhs status --yaml >/dev/null && echo "AUTH_OK" || echo "AUTH_NEEDED"
```

Do not parallelize Xiaohongshu requests.

## Selection

Use the shared status script:

```bash
node .agents/skills/recipe-image-publisher/scripts/status-table.js select-publish
```

Selection behavior:

- Default: randomly select a row where `生成状态` is `生成成功`, `发布状态` is not `发布成功`, and `生成图路径` is present.
- Sequential: add `--mode sequential`.
- Specific recipe: add `--name "<菜谱名>"` or `--dir "<目录路径>"`.

Examples:

```bash
node .agents/skills/recipe-image-publisher/scripts/status-table.js select-publish
node .agents/skills/recipe-image-publisher/scripts/status-table.js select-publish --mode sequential
node .agents/skills/recipe-image-publisher/scripts/status-table.js select-publish --name "白灼菜心"
node .agents/skills/recipe-image-publisher/scripts/status-table.js select-publish --dir "dishes/vegetable_dish/白灼菜心"
```

The command returns JSON with:

- `name`
- `type`
- `dir`
- `recipe_md`
- `image_path`
- generation and publishing status fields

Before publishing, verify `image_path` exists and is the image you intend to post. PNG and JPEG are both acceptable; pass the actual file path recorded in `生成图路径`.

## Build Xiaohongshu Content

Read the selected recipe Markdown. Create:

- a concise food-oriented title
- a body that summarizes ingredients and key steps
- relevant hashtags

Avoid claiming personal experience beyond the recipe content.

## Publish

After authentication succeeds:

```bash
xhs post --title "<title>" --body "<body>" --images "<image_path>" --json
```

Keep the JSON output for the status table.

## Update Publish Status

On success:

```bash
node .agents/skills/recipe-image-publisher/scripts/status-table.js update-publish \
  --dir "<dir>" \
  --name "<name>" \
  --status "发布成功" \
  --description "已发布到小红书" \
  --publish-info "<xhs JSON output>" \
  --published-at "<Asia/Shanghai timestamp>"
```

On failure:

```bash
node .agents/skills/recipe-image-publisher/scripts/status-table.js update-publish \
  --dir "<dir>" \
  --name "<name>" \
  --status "发布失败" \
  --description "<short reason>" \
  --publish-info "<error summary>" \
  --published-at "<Asia/Shanghai timestamp>"
```

Do not change generation columns during publishing.

## Verification

After a publishing run, verify:

- `image_path` exists and is a PNG or JPEG image.
- `recipe-image-publish-status.md` has exactly one updated publish row.
- Generation columns for that row were not changed.
- `npx markdownlint recipe-image-publish-status.md` passes.
