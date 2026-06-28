---
name: recipe-image-generator
description: Use this skill in the HowToCook repo whenever the user wants to generate one menu-style recipe image from recipe-image-publish-status.md, update generation status, or create {目录名}_prompt.md and {目录名}_recipe.png for a recipe. By default, select the first recipe whose 生成状态 is 空; also support random selection or a user-specified recipe name/path. Trigger for Chinese requests like 依序生成一个菜谱图, 生成下一个菜单式菜谱图, 随机生成一个未生成菜谱图, 指定菜谱生成图片, or 更新生成状态.
---

# Recipe Image Generator

This skill generates one menu-style recipe image for the HowToCook repo and updates only the generation columns in `recipe-image-publish-status.md`.

It does not publish to Xiaohongshu. Use `recipe-image-publisher` for publishing already generated images.

## Dependencies

Use `gpt-image-2` for image generation:

- Run mode detection before generating:

```bash
node .agents/skills/gpt-image-2/scripts/check-mode.js --json
```

- Read `references/prompt-writing.md`.
- Read `references/storyboards-and-sequences/recipe-process-flowchart.md`.
- Use the recipe process flowchart template as a menu-style recipe image, not a generic poster.

## Selection

Use the shared status script:

```bash
node .agents/skills/recipe-image-publisher/scripts/status-table.js select-generate
```

Selection behavior:

- Default: sequentially select the first row where `生成状态` is `空`.
- Random: add `--mode random`.
- Specific recipe: add `--name "<菜谱名>"` or `--dir "<目录路径>"`.

Examples:

```bash
node .agents/skills/recipe-image-publisher/scripts/status-table.js select-generate
node .agents/skills/recipe-image-publisher/scripts/status-table.js select-generate --mode random
node .agents/skills/recipe-image-publisher/scripts/status-table.js select-generate --name "白灼菜心"
node .agents/skills/recipe-image-publisher/scripts/status-table.js select-generate --dir "dishes/vegetable_dish/白灼菜心"
```

The command returns JSON with:

- `name`
- `type`
- `dir`
- `recipe_md`
- `asset_dir`
- `prompt_path`
- `image_path`

## Prompt And Image Paths

Save the prompt and generated image beside the recipe Markdown:

```text
{目录路径}/{目录名}_prompt.md
{目录路径}/{目录名}_recipe.png
```

For example:

```text
dishes/vegetable_dish/白灼菜心/白灼菜心_prompt.md
dishes/vegetable_dish/白灼菜心/白灼菜心_recipe.png
```

## Prompt Requirements

Read the selected recipe Markdown and extract:

- title
- serving or calculation notes
- ingredients and tools
- operation steps
- difficulty, calories, and time hints when present

Build a vertical 3:4 menu-style recipe image prompt with:

- top title and short subtitle
- ingredient/tool list
- 4-6 numbered cooking steps
- final dish panel
- clear Chinese text
- a natural food palette matching the dish

Keep the prompt reusable and factual. Include the recipe facts used from the Markdown in `prompt_path`.

By default, add a small red Chinese seal reading `小样`:

- Do not use a large translucent watermark.
- Render `小样` as a small red seal / stamp integrated into the design.
- Place it near the lower-right area, title area, or final dish area without blocking key text or numbered steps.

Enforce continuity across the step panels and final dish:

- Step `N+1` should visually continue from step `N` when the recipe implies a sequential state change.
- Later steps must not revert to an earlier raw state unless the recipe explicitly says so.
- Ingredient size, cut shape, and portion appearance should stay consistent across steps and the final dish.
- The final dish should match the accumulated process shown in the steps rather than looking like a different recipe or an earlier intermediate state.
- For recipes with repeated heating / steaming / baking stages, later panels must reflect the already-processed state from earlier panels.

## Image Generation

Follow `gpt-image-2` mode detection:

- Mode A: use the gpt-image-2 generation script.
- Mode B: use the host-native image generation tool, then copy that exact generated image to `image_path` when possible. Keep the original generated format, which is usually PNG.
- Mode C: save the prompt and stop; update generation as failed because no image tool was available.

For Mode B, the host-generated image is the source of truth. Do not make a second generation call just to get a different local file. Prefer `{目录名}_recipe.png`; only convert to JPEG as a fallback if a downstream tool rejects PNG.

For Mode B, decide the real target path before image generation, then materialize the host-generated image directly into that path after generation. Do not scan the whole home directory. Prefer the Codex host cache first:

```bash
node .agents/skills/recipe-image-generator/scripts/locate-host-image.js \
  --copy-to "<image_path>"
```

This script checks the newest session folders under `~/.codex/generated_images/`, finds the latest PNG or JPEG, and copies it to the exact recipe `image_path`. Only ask the user for the exact path or do a broader fallback search if this lookup fails.

## Update Generation Status

On success:

```bash
node .agents/skills/recipe-image-publisher/scripts/status-table.js update-generate \
  --dir "<dir>" \
  --name "<name>" \
  --status "生成成功" \
  --description "已生成菜单式菜谱图" \
  --image "<image_path>" \
  --generated-at "<Asia/Shanghai timestamp>"
```

On failure:

```bash
node .agents/skills/recipe-image-publisher/scripts/status-table.js update-generate \
  --dir "<dir>" \
  --name "<name>" \
  --status "生成失败" \
  --description "<short reason>" \
  --image "<image_path if any>" \
  --generated-at "<Asia/Shanghai timestamp>"
```

Do not change publish columns during generation.

## Verification

After a generation run, verify:

- `prompt_path` exists.
- `image_path` exists and is a PNG or JPEG image when generation succeeded.
- `recipe-image-publish-status.md` has exactly one updated generation row.
- Publish columns for that row were not changed.
- `npx markdownlint recipe-image-publish-status.md` passes.
