# Changelog

All notable changes to this project are documented here.
The format loosely follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.6] - 2027-01-02

This release also ships the 0.1.5 Route B changes (the 0.1.5 version number was never
published to npm; use 0.1.6, not 0.1.5).

### Fixed

- Once an old carried plan was expanded from its one-line summary, it could never be
  folded back: the outer header swapped its button for plain text. It now stays a
  toggle in both states (`▶` / `▼`).
- Section fold overrides are keyed by section identity instead of array index so
  sections do not inherit each other's open/closed state when a sibling is hidden.

- The whole bundle stopped loading after DSH updated to `0.4.0-rc.2`: `engines.dsh`
  capped support at `<0.4.0-0` (added during the community-market review), and the
  host logged `bundle.skipped` with `incompatible-version`. Widened the range to
  `>=0.2.2-rc.2 <0.5.0-0` after checking the 0.2.3–0.4.0 upgrade guides against the
  plugin's surfaces: `ctx.sessionProjections.register` and the
  `conversation.chat.turnTail` slot still exist unchanged (the registry now backs
  onto `ctx.sessionData` internally, which `register()` handles), `useProjection`
  still comes from the slot props, and the card does not use
  `--dsh-chat-content-width` or removed React APIs.

## [0.1.5] - 2026-12-31

Route B of the progress-freshness diagnosis (`docs/PROGRESS-DIAGNOSIS.zh.md`). Zero
extra token cost: nothing calls a model or prompts one. A study of 25 real sessions
(1,242 turns) found `todo_write` is called in only 6.8% of turns, and that `turn/end`
never misses a late write (0 late writes). Stale-looking progress came from the
task list itself not being updated, plus three card behaviours that hid that.

### Added

- **Assistant self-report block (`🗣 本轮自述`)**: when the closing message of a
  turn states completion in the assistant's own words (for example "全部测试通过" or
  "npm 0.1.4 已上线"), up to two short sentences are quoted verbatim. Code blocks,
  tables, blockquotes, negations, conditions, section labels and the `cwd` footer
  line are filtered out. Shown alongside the plan when the plan is stale, badged
  `未同步到清单` so quotes and checkmarks are never confused.
- **`清单可能未同步` amber badge**: shown on a carried-forward plan when the turn
  either made 10+ tool calls or reported completion in words without updating the
  task list. Plans written by the turn itself never carry it.

### Changed

- **Old carried plans collapse to one line after 5 turns**: `plan.compact` is true
  for a stale plan whose `sourceTurn` is 5+ turns older than the current turn. The
  card then renders a single expandable header (`▶ 📋 当前计划  沿用第 N 轮清单`) and
  hides the stale section rows until clicked, instead of repeating a long out-of-date
  block on every subsequent card.
- `STATE_VERSION` 14 -> 15.

### Fixed (tests)

- `test/fold.test.mjs` now exits with code 1 when assertions fail. Previously it
  only incremented a counter and printed `FAIL`, so `node --test` — and therefore
  the GitHub Actions workflow — reported green runs even when assertions failed.

## [0.1.4] - 2026-11-29

### Fixed

- **Every card whose plan had a title-keyed section crashed.** `groupTitle` was
  declared beside `planHud` but called `label`, which is a parameter *of* `planHud`,
  so it threw `ReferenceError: label is not defined` from inside `planHud`. That
  covers both the status buckets and the catch-all section for unmarked rows — the
  common case. Moved inside `planHud` so it closes over the `label` of the call.
- Section titles had been moved to locale keys in 0.1.2 without a test that ever
  rendered `planHud`; `vm.SourceTextModule` and the fold suite both passed while the
  component was broken at runtime. The suite now renders `TurnReport` with a minimal
  React shim and asserts the titles, the host-dictionary path, the user-named-stage
  pass-through, the next-up row, and the no-plan case.

### Changed

- `client.js` line endings normalised from CRLF to LF, matching the rest of the
  repository; `.gitattributes` now pins `eol=lf` so this cannot drift again.
- Removed the unused `sbExpand` / `sbCollapse` locale strings.

## [0.1.3] - 2026-11-29

### Fixed

- `dsh.compatibility` was still in the manifest. I said it had been removed with the
  `engines.dsh` move; it had not. The field is dead — `evaluatePluginCompatibility`
  reads only `engines.dsh` and dsh peer packages, so nothing consumed it — but a
  declared field nobody reads is still a claim the next reader has to check.

## [0.1.2] - 2026-11-29

Review fixes requested on the community-market PR. Two were blocking.

### Fixed

- **`engines.dsh` never took effect.** It was written under `dsh.engines`, but DSH
  reads `engines.dsh` from the top of the manifest (`plugin-compatibility.ts`), so
  the compatibility declaration was silently ignored. Moved to the top level, and
  `dsh.compatibility` was removed with it.
- **The locale descriptions described a surface that no longer exists.** Both
  `locale/zh.json` and `locale/en.json` still advertised a resident status bar under
  the composer; only the turn-end card exists now. Rewritten.
- Section titles were hardcoded Chinese (`已完成` / `进行中` / `待办` / `其他`), so an
  English UI showed Chinese section names. They now travel as locale keys and are
  rendered in the UI language; a stage the user named is still passed through
  verbatim in whatever language they wrote it.
- Installation commands in the README and both detail pages pointed at a local path
  (`file:D:\path\to\...`). They now use the published npm name.

### Changed

- `humanTextOf` decides "is this a person speaking" from `data.source.kind` when the
  event carries one, instead of matching message prefixes. Measured on a real
  session, all 195 `user/message` events carried a source; a new injection form used
  to become a quoted "decision" until someone added its prefix. The prefix list stays
  as the fallback for events with no source.
- `dsh.client.immediately` removed: a plain `turnTail` slot plugin does not need it,
  and leaving it could race the client bundle's own module registration.

### Added

- A GitHub Actions workflow runs `node --test test/fold.test.mjs` on every push, so
  the suite the README cites is actually enforced.

## [0.1.1] - 2026-11-27

### Fixed

- Clearing a task list no longer looks like an un-updated one: an explicit empty
  write drops the plan and the card says it was cleared.
- Moving a finished item to another stage no longer reports it as new work; stage
  labels are excluded from the identity key.
- Two identically named items going from one completed to two completed now
  reports the completion instead of silently missing it (matched by count).
- A pending section is no longer hidden when its row text happens to match a
  finished row from a different section.

### Added

- Quoted decisions: when a person's message reads as a decision, the card shows
  their own words. Injected context, questions and hypotheticals are filtered out,
  and a retraction clears the turn's quotes.
- `plan.sourceTurn`: a carried-forward plan says which turn it came from.
- An empty card explains itself: a session that never used a task list says so.

### Changed

- Counts carry units: `tasks 5/6` and `2/2 done` instead of bare fractions.
- The demo screenshot now shows the current card.

## [0.1.0] - 2026-11-26

First public release.

### Added

- **Turn-end report card** under every completed reply, in the
  `conversation.chat.turnTail` slot:
  - metrics table: tool calls, failures (omitted when zero), files changed, end state;
  - execution summary: model route, **model call count**, input/output tokens, cache hit rate;
  - files touched, as workspace-relative paths;
  - what this turn newly finished;
  - optional ASCII project tree (`todoView: tree` / `both`).
- **Plan HUD** inside the card: a progress bar plus three fixed slots
  (done / in progress / left). Each populated slot folds independently; empty slots
  stay visible as dashed, non-clickable rows so the bar reads as a HUD rather than
  a list that occasionally loses entries.
- Per-turn plan snapshots, so historical cards show the state at their own turn
  instead of the conversation's latest state.
- Configuration: `maxRows`, `showWithoutTasks`, `showTree`, `showFiles`,
  `showFinished`, `showLlm`, `showStatusBar`, `todoView`.
- 83 assertions in `test/fold.test.mjs`, running the real `apply()` against a fake
  projection registry.

### Notes

- Nothing is written to disk; state lives in the session projection and persists
  with the session log.
- The card deliberately does not repeat the full task list: DSH already renders the
  live list in the built-in panel above the composer.

[Unreleased]: https://github.com/NethielChou/dsh-turn-report/compare/v0.1.5...HEAD
[0.1.5]: https://github.com/NethielChou/dsh-turn-report/releases/tag/v0.1.5
[0.1.4]: https://github.com/NethielChou/dsh-turn-report/releases/tag/v0.1.4
[0.1.3]: https://github.com/NethielChou/dsh-turn-report/releases/tag/v0.1.3
[0.1.2]: https://github.com/NethielChou/dsh-turn-report/releases/tag/v0.1.2
[0.1.1]: https://github.com/NethielChou/dsh-turn-report/releases/tag/v0.1.1
[0.1.0]: https://github.com/NethielChou/dsh-turn-report/releases/tag/v0.1.0