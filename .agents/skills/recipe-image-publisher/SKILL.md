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

Build content with the shared script, then review it before publishing:

```bash
node .agents/skills/recipe-image-publisher/scripts/build-xhs-content.js \
  --dir "<dir>" \
  --json
```

The script reads the selected recipe Markdown and returns:

- `title`: concise food-oriented title
- `body`: real multi-line Xiaohongshu body
- recipe metadata, including `recipe_md` and `image_path`

The recipe image already carries the main recipe. The body should be a concise supplement for useful details that may not fit in the image. Keep the original meaning, but do not fully restate the recipe or copy long Markdown sentences verbatim. Use only information from:

- the opening recipe description
- `必备原料和工具`
- `计算`
- `操作`
- `附加内容`

Content requirements:

- Use your own plain wording: short sentences, clear actions, no filler, no long copied intro paragraphs.
- Treat the image as the full recipe; the body should focus on extra context, timing, heat, order, texture cues, substitutions, quantity adjustments, and common failure points.
- Prefer this body structure: dish name line, one-line supplement summary, 2-3 numbered notes, optional difficulty/calorie reference, hashtags.
- Do not output full ingredient lists, full amount lists, or full step-by-step recipes unless the image is missing essential context.
- Compress details aggressively; one note should explain one useful thing.
- Omit repository maintenance text such as Issue/Pull request notes.
- Avoid claiming personal experience beyond the recipe content.
- Do not invent ingredients, outcomes, serving sizes, cooking time, flavor claims, or tips not present in the Markdown.
- Do not publish if the generated body is generic, wordy, mostly copied from the Markdown intro, or reads like a full recipe transcript; inspect the recipe Markdown and rebuild the body first.

For a human-readable preview:

```bash
node .agents/skills/recipe-image-publisher/scripts/build-xhs-content.js --dir "<dir>"
```

## Publish

After authentication succeeds:

```bash
node .agents/skills/recipe-image-publisher/scripts/build-xhs-content.js \
  --dir "<dir>" \
  --json > /tmp/xhs-content.json

node -e 'const fs=require("fs"); const data=JSON.parse(fs.readFileSync("/tmp/xhs-content.json","utf8")); fs.writeFileSync("/tmp/xhs-body.txt", data.body);'
TITLE=$(node -e 'const fs=require("fs"); const data=JSON.parse(fs.readFileSync("/tmp/xhs-content.json","utf8")); process.stdout.write(data.title);')

node .agents/skills/recipe-image-publisher/scripts/publish-recipe.js \
  --dir "<dir>" \
  --name "<name>" \
  --title "$TITLE" \
  --body-file /tmp/xhs-body.txt \
  --image "<image_path>"
```

Notes:

- Do not pass literal `\n` sequences as a fake newline representation in shell strings. The body must contain real newline characters.
- Prefer `--body-file` or stdin so multi-line text is preserved exactly.
- The shared publish script checks authentication, validates the image, calls `xhs post`, and writes compact single-line JSON to the status table.
- If you must call `xhs post` manually, keep the JSON output and ensure the status table stores it as single-line JSON.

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
- `发布返回信息` is stored as single-line JSON or single-line text without embedded HTML line breaks.
- `npx markdownlint recipe-image-publish-status.md` passes.
