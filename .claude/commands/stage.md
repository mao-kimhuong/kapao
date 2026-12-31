---
description: Build one Kapao stage from docs/PLAN.md
argument-hint: <1-5>
---
Build stage $ARGUMENTS of Kapao.

1. Read CLAUDE.md, docs/PLAN.md, docs/DESIGN.md, docs/DECISIONS.md if it exists, and the files in docs/design. Look at the current code and git status.
2. If an earlier stage is not finished, say so and stop.
3. Show a short task list, and ask only questions that block the work. Then build.
4. Work in small vertical slices: migration, service, tests, screen. Commit each one.
5. If the folder has no app yet, set it up without overwriting CLAUDE.md, docs, .claude, .env.example or .gitignore. `create-next-app` refuses a folder that already has files, so generate it in a temporary folder and copy it in. The npm package name must be `kapao`.
6. Run `npm run check`. Open the changed pages at 390px and 1280px in both languages, if you have a browser.
7. Finish with: each "Done when" item and its proof, what is not done or not tested, what the user must set up, and new Khmer text to check. Then stop.
