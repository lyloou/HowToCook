---
name: recipe-image-publisher
description: Use this skill for the HowToCook repo whenever the user wants to randomly pick an unpublished recipe from recipe-image-publish-status.md, generate a menu-style recipe image with the gpt-image-2 recipe-process-flowchart template, publish it to Xiaohongshu, and update the status table. This skill should trigger for Chinese requests like 随机生成并发布菜谱图, 从状态表挑一个菜谱发小红书, 菜谱图生成发布, or updating recipe-image-publish-status.md after image generation/posting.
---

# Recipe Image Publisher

This skill automates the HowToCook recipe image publishing loop:

1. Pick one unpublished recipe from `recipe-image-publish-status.md`.
2. Read the recipe Markdown from `dishes/`.
3. Create a menu-style recipe prompt using the `gpt-image-2` `recipe-process-flowchart` template.
4. Save the prompt into the recipe asset directory as `{目录名}_prompt.md`.
5. Generate the image as `{目录名}_recipe.jpg`.
6. Publish the image to Xiaohongshu with `xhs post`.
7. Update `recipe-image-publish-status.md`.

Important:

- In Mode B, if the host image tool already produced an image, reuse that exact image for the saved asset and for publishing.
- Format conversion is allowed when needed for `{目录名}_recipe.jpg`, but do not regenerate with another model or another tool just to get a local file path.
- The displayed image, saved image, and published image must be the same visual asset.

## Dependencies

Use these skills when they are available:

- `gpt-image-2`: for mode detection and image prompt generation. Read `references/prompt-writing.md` and `references/storyboards-and-sequences/recipe-process-flowchart.md`.
- `xiaohongshu-cli`: for every Xiaohongshu operation. Before any `xhs` command, run:

```bash
xhs status --yaml >/dev/null && echo "AUTH_OK" || echo "AUTH_NEEDED"
```

Do not parallelize Xiaohongshu requests.

## Status Table

The status table is `recipe-image-publish-status.md` in the repo root.

Allowed status values:

- `空`
- `生成失败`
- `发布失败`
- `发布成功`

Use `scripts/status-table.js` instead of manually editing table rows when selecting or updating records.

## Workflow

### 1. Select a recipe

Run:

```bash
node .agents/skills/recipe-image-publisher/scripts/status-table.js select
```

This returns JSON with:

- `name`
- `type`
- `dir`
- `recipe_md`
- `asset_dir`
- `prompt_path`
- `image_path`

If the recipe Markdown is directly under a category directory, use a new asset directory named after the recipe. Example: `dishes/aquatic/红烧鱼.md` uses `dishes/aquatic/红烧鱼/红烧鱼_prompt.md` and `dishes/aquatic/红烧鱼/红烧鱼_recipe.jpg`.

### 2. Build and save the prompt

Read the selected recipe Markdown and extract:

- title
- servings or calculation notes
- ingredients and tools
- operation steps
- time, difficulty, and calories if present

Use the `recipe-process-flowchart` template as a menu-style recipe image, not a generic poster. The prompt should describe a vertical 3:4 image with:

- top title and short subtitle
- ingredient/tool list
- 4-6 numbered cooking steps
- final dish panel
- clear Chinese text
- natural food palette matching the dish

Save the core prompt direction to `prompt_path`. Keep the prompt focused enough for reuse, and include the recipe facts used from the Markdown.

### 3. Generate the image

Follow `gpt-image-2` mode detection first:

```bash
node .agents/skills/gpt-image-2/scripts/check-mode.js --json
```

- Mode A: use the gpt-image-2 generation script.
- Mode B: use the host-native image generation tool, then convert/copy the result to `image_path`.
- Mode C: save the prompt and stop; update the table as `生成失败` with an explanation that no image tool was available.

The target image path is always:

```text
{asset_dir}/{目录名}_recipe.jpg
```

For Mode B, the host-generated image is the source of truth. Copy or convert that exact file into `image_path`; do not make a second generation call.

### 4. Publish to Xiaohongshu

Check authentication before any other `xhs` command:

```bash
xhs status --yaml >/dev/null && echo "AUTH_OK" || echo "AUTH_NEEDED"
```

If authenticated, publish with:

```bash
xhs post --title "<title>" --body "<body>" --images "<image_path>" --json
```

The title should be concise, food-oriented, and suitable for Xiaohongshu. The body should summarize the recipe steps and include relevant hashtags. Avoid claiming personal experience beyond the recipe content.

### 5. Update the status table

On image generation failure:

```bash
node .agents/skills/recipe-image-publisher/scripts/status-table.js update \
  --dir "<dir>" \
  --name "<name>" \
  --status "生成失败" \
  --description "<short reason>" \
  --image "<image_path>" \
  --published-at "<Asia/Shanghai timestamp>"
```

On publishing failure:

```bash
node .agents/skills/recipe-image-publisher/scripts/status-table.js update \
  --dir "<dir>" \
  --name "<name>" \
  --status "发布失败" \
  --description "<short reason>" \
  --image "<image_path>" \
  --publish-info "<error summary>" \
  --published-at "<Asia/Shanghai timestamp>"
```

On success:

```bash
node .agents/skills/recipe-image-publisher/scripts/status-table.js update \
  --dir "<dir>" \
  --name "<name>" \
  --status "发布成功" \
  --description "已生成菜单式菜谱图并发布到小红书" \
  --image "<image_path>" \
  --publish-info "<xhs JSON output>" \
  --published-at "<Asia/Shanghai timestamp>"
```

## Verification

After every run, verify:

- `prompt_path` exists.
- `image_path` exists and is a JPEG when generation succeeded.
- `recipe-image-publish-status.md` has exactly one updated row for the selected recipe.
- `npx markdownlint recipe-image-publish-status.md` passes.
