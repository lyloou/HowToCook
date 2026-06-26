# Repository Guidelines

## Project Structure & Module Organization

This repository is a Chinese Markdown cookbook. Recipes live in `dishes/`, grouped by category such as `dishes/vegetable_dish/`, `dishes/meat_dish/`, and `dishes/drink/`. General cooking references live in `tips/`, with learning notes under `tips/learn/`. Automation and generated-index tooling live in `.github/`; the root `README.md` is generated from `.github/templates/readme_template.md` plus recipe files.

For a new recipe, copy `dishes/template/示例菜/示例菜.md`, remove template comments, and place the final Markdown in the most relevant `dishes/<category>/` folder. If the recipe has images, prefer a folder named after the dish, for example `dishes/drink/柠檬水/柠檬水.md` with local image assets beside it.

## Build, Test, and Development Commands

- `npm install`: install Markdown linting and textlint dependencies.
- `npm run build`: regenerate `README.md` from the recipe tree.
- `npm run markdownlint`: check Markdown formatting in `dishes/` and `tips/`.
- `npm run textlint`: apply Chinese/Japanese spacing and bracket fixes across the repo.
- `npm run manuallint`: run repository-specific recipe structure checks.
- `npm run lint`: run all text, Markdown, and manual checks.

Run `npm run build` after adding, deleting, or moving recipes so the index stays current.

## Coding Style & Naming Conventions

Most contributions are Markdown. Keep Chinese prose precise and measurable: use units such as `g`, `ml`, and `分钟`; avoid vague words like `适量` or `少许`. Recipe filenames must not contain spaces. A recipe title must match `# 菜名的做法`, and standard recipe sections are `必备原料和工具`, `计算`, `操作`, and `附加内容`. Use ordered lists for the `操作` section.

## Testing Guidelines

There are no unit tests for recipe content. Validation is lint-driven. Before opening a PR, run `npm run lint`; for content tree changes, also run `npm run build` and review the generated `README.md` diff. The manual linter enforces title format, required sections, difficulty and calorie lines, precise units, and no template HTML comments.

## Commit & Pull Request Guidelines

Git history uses short messages in Chinese or English, often with prefixes such as `feat:`, `update:`, `Update`, or `[ci skip] Automatic file changes/fix`. Keep commits focused on one recipe, tool change, or documentation update.

Pull requests must pass automated checks before review. Include a concise description of the recipe or documentation change, mention related issues when applicable, and ensure contributed content can be released under The Unlicense as required by the PR template. Include screenshots only when changing rendered site behavior or visual assets.
