/**
 * Standalone check for the turn-report fold and the tree renderer.
 *
 * Runs the real `apply()` against a fake `sessionProjections` registry, feeds a
 * synthetic event stream, and asserts the wire payload. No DSH host needed.
 */
import { apply } from '../index.js'

/** Minimal fake registry that captures the unit definition. */
function fakeContext() {
  const captured = {}
  return {
    ctx: {
      sessionProjections: {
        async register(definition) {
          captured.definition = definition
          return { stateOf: () => captured.state, async dispose() {} }
        },
      },
    },
    captured,
  }
}

/** Run one event stream through a fresh registration and return the folded state + wire. */
async function fold(events, config, header) {
  const { ctx, captured } = fakeContext()
  await apply(ctx, config ?? { maxRows: 6, showWithoutTasks: true, showTree: true, showFiles: true })
  const def = captured.definition
  let state = def.init(header)
  for (const [type, data] of events) state = def.apply(state, { type, data })
  return { state, wire: def.wire.view(state) }
}

let failures = 0
function check(name, actual, expected) {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a === e) {
    console.log('  PASS ' + name)
  } else {
    failures += 1
    console.log('  FAIL ' + name + '\n       expected: ' + e + '\n       actual:   ' + a)
  }
}

const todos = [
  { content: '## 阶段一：搭骨架', status: 'completed' },
  { content: '- 写 manifest', status: 'completed' },
  { content: '  - 加 icon', status: 'completed' },
  { content: '## 阶段二：验证', status: 'in_progress' },
  { content: '- 跑测试', status: 'pending' },
]

const stream = [
  ['turn/start', { turn: 1 }],
  ['todo/write', { todos }],
  ['tool/call', { turn: 1, step: 1, callId: 'c1', name: 'write', arguments: '{"file_path":"a/b.js"}' }],
  ['tool/result', { turn: 1, step: 1, message: { isError: false } }],
  ['tool/call', { turn: 1, step: 2, callId: 'c2', name: 'write', arguments: '{"file_path":"a/b.js"}' }],
  ['tool/call', { turn: 1, step: 2, callId: 'c3', name: 'read', arguments: '{"file_path":"a/c.js"}' }],
  ['tool/result', { turn: 1, step: 2, message: { isError: true } }],
  ['tool/call', { turn: 1, step: 3, callId: 'c4', name: 'edit', arguments: '{"file_path":"d/e.js"}' }],
  ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
]

const { state, wire } = await fold(stream)

console.log('fold assertions')
check('one turn recorded', Object.keys(wire.turns).length, 1)
const entry = wire.turns['1']
check('turn number', entry.n, 1)
check('end kind', entry.end, 'completed')
check('tool calls counted', entry.tools, 4)
check('failures counted', entry.failed, 1)
check('files deduped', entry.files, ['a/b.js', 'd/e.js'])
check('todo total', entry.todo.total, 5)
check('todo done', entry.todo.done, 3)
check('todo doing', entry.todo.doing, 1)
check('todo left', entry.todo.left, 1)
check('todoUpdated flag', entry.todo.updated, true)
check('labels strip markers', entry.todo.rows.map(r => r.c), [
  '## 阶段一：搭骨架', '写 manifest', '加 icon', '## 阶段二：验证', '跑测试',
])
check('depths derived from indent', entry.todo.rows.map(r => r.d), [0, 0, 1, 0, 0])
check('live turn closed', state.cur, null)

console.log('caps')
const many = Array.from({ length: 30 }, (_, i) => ({ content: 'item ' + i, status: 'pending' }))
const capped = await fold([
  ['turn/start', { turn: 2 }],
  ['todo/write', { todos: many }],
  ['turn/end', { turn: 2, reason: { kind: 'completed' } }],
], { maxRows: 6, showWithoutTasks: true, showTree: true, showFiles: true })
check('rows capped at maxRows', capped.wire.turns['2'].todo.rows.length, 6)
check('overflow counted', capped.wire.turns['2'].todo.more, 24)

console.log('turn window')
const windowEvents = []
for (let n = 1; n <= 20; n += 1) {
  windowEvents.push(['turn/start', { turn: n }], ['turn/end', { turn: n, reason: { kind: 'completed' } }])
}
const windowed = await fold(windowEvents)
check('keeps last 15 turns', Object.keys(windowed.wire.turns).length, 15)
check('oldest dropped', windowed.wire.turns['5'], undefined)
check('newest kept', windowed.wire.turns['20'] !== undefined, true)

console.log('turn-scoped todo list')
{
  // A turn that never writes a todo list must not inherit the previous one.
  const stale = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
    ['turn/start', { turn: 2 }],
    ['turn/end', { turn: 2, reason: { kind: 'completed' } }],
  ])
  check('turn 1 keeps its list', stale.wire.turns['1'].todo.done, 3)
  check('turn 2 has no list', stale.wire.turns['2'].todo, null)
}

console.log('file labels are workspace-relative')
{
  const withCwd = await fold([
    ['turn/start', { turn: 1 }],
    ['tool/call', { turn: 1, step: 1, callId: 'c1', name: 'write', arguments: '{"file_path":"D:\\\\ws\\\\proj\\\\a\\\\b.js"}' }],
    ['tool/call', { turn: 1, step: 1, callId: 'c2', name: 'edit', arguments: '{"file_path":"D:\\\\other\\\\c.js"}' }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], { maxRows: 6, showWithoutTasks: true, showTree: true, showFiles: true }, { cwd: 'D:\\ws\\proj' })
  check('inside the workspace is relative', withCwd.wire.turns['1'].files[0], 'a/b.js')
  check('outside stays absolute', withCwd.wire.turns['1'].files[1], 'D:\\other\\c.js')
  const noCwd = await fold([
    ['turn/start', { turn: 1 }],
    ['tool/call', { turn: 1, step: 1, callId: 'c1', name: 'write', arguments: '{"file_path":"D:\\\\ws\\\\a.js"}' }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], { maxRows: 6, showWithoutTasks: true, showTree: true, showFiles: true }, {})
  check('no cwd leaves paths untouched', noCwd.wire.turns['1'].files[0], 'D:\\ws\\a.js')
}

console.log('finished-this-turn delta')
{
  const cfg = { maxRows: 6, showWithoutTasks: true, showTree: true, showFiles: true, showFinished: true, todoView: 'auto' }
  // Turn 1 builds a plan and finishes two of it; nothing was finished before.
  const t1 = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('turn 1 finished = all completed items', t1.wire.turns['1'].todo.finished.map(f => f.c), ['## 阶段一：搭骨架', '写 manifest', '加 icon'])

  // Turn 2 keeps the same list but ticks one more item off.
  const turn2 = [
    ['turn/start', { turn: 2 }],
    ['todo/write', { todos: [
      { content: '## 阶段一：搭骨架', status: 'completed' },
      { content: '- 写 manifest', status: 'completed' },
      { content: '  - 加 icon', status: 'completed' },
      { content: '## 阶段二：验证', status: 'completed' },
      { content: '- 跑测试', status: 'pending' },
    ] }],
    ['turn/end', { turn: 2, reason: { kind: 'completed' } }],
  ]
  const t2all = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
    ...turn2,
  ], cfg)
  check('turn 2 finished only the newly ticked item', t2all.wire.turns['2'].todo.finished.map(f => f.c), ['## 阶段二：验证'])
  check('already-finished items are not re-reported', t2all.wire.turns['2'].todo.finished.some(f => f.c === '写 manifest'), false)

  // A rewording of an already-finished item must NOT be reported as new work.
  const reworded = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: [{ content: '- 写测试', status: 'completed' }] }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
    ['turn/start', { turn: 2 }],
    // Same task, punctuation and marker stripped, plus one genuinely new item.
    ['todo/write', { todos: [
      { content: '写测试', status: 'completed' },
      { content: '  部署上线', status: 'completed' },
    ] }],
    ['turn/end', { turn: 2, reason: { kind: 'completed' } }],
  ], cfg)
  check('reworded item is not new work', reworded.wire.turns['2'].todo.finished.map(f => f.c), ['部署上线'])

  // A plan that finishes nothing produces no finished list at all.
  const nothing = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: [{ content: 'a', status: 'pending' }, { content: 'b', status: 'in_progress' }] }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('no finished items → empty list', nothing.wire.turns['1'].todo.finished, [])
  check('tree rows still carry the whole plan', nothing.wire.turns['1'].todo.rows.length, 2)

  // The finished list is capped by HARD_MAX_ROWS (20), not by the display budget:
// it is the card's headline, so a 4-row table setting must not truncate it to 4.
  const manyDone = Array.from({ length: 9 }, (_, i) => ({ content: 'done ' + i, status: 'completed' }))
  const capped3 = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: manyDone }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], { ...cfg, maxRows: 4 })
  check('finished ignores the small maxRows budget', capped3.wire.turns['1'].todo.finished.length, 9)
  check('so nothing is reported as truncated', capped3.wire.turns['1'].todo.finishedMore, 0)

  // At the hard ceiling it does truncate, and says how many are left.
  const beyond = Array.from({ length: 25 }, (_, i) => ({ content: 'x ' + i, status: 'completed' }))
  const over = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: beyond }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], { ...cfg, maxRows: 4 })
  check('hard ceiling still caps', over.wire.turns['1'].todo.finished.length, 20)
  check('overflow counted past the ceiling', over.wire.turns['1'].todo.finishedMore, 5)
}

console.log('config aliases and todoView')
{
  const applyCfg = async (raw) => {
    const { ctx, captured } = fakeContext()
    await apply(ctx, raw)
    return captured.definition
  }
  const def = await applyCfg({ showPending: false })
  const state = def.init({ cwd: 'D:\\ws' })
  check('legacy showPending honoured as showFinished', def.wire.view(state).opts.showFinished, false)
  const def2 = await applyCfg({ todoView: 'pending' })
  check('legacy todoView pending maps to auto', def2.wire.view(def2.init({})).opts.todoView, 'auto')
  const def3 = await applyCfg({})
  check('default todoView is auto', def3.wire.view(def3.init({})).opts.todoView, 'auto')
}

console.log('llm accounting (model / calls / tokens)')
{
  const cfg = { maxRows: 6, showWithoutTasks: true, showTree: true, showFiles: true, showFinished: true, showLlm: true, todoView: 'auto' }
  const msg = (route, usage) => ['assistant/message', {
    turn: 1,
    step: 1,
    message: { role: 'assistant', content: [], source: { provider: route[0], model: route[1] } },
    usage,
  }]
  const accounted = await fold([
    ['turn/start', { turn: 1 }],
    msg(['ustc', 'deepseek-flash'], { inputTokens: 100, outputTokens: 20, totalTokens: 120, cacheReadTokens: 0 }),
    msg(['ustc', 'deepseek-flash'], { inputTokens: 50, outputTokens: 10, totalTokens: 60, cacheReadTokens: 900 }),
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  const llm = accounted.wire.turns['1'].llm
  check('counts each model response', llm.calls, 2)
  check('dedupes the same route', llm.models, ['ustc/deepseek-flash'])
  check('sums uncached input', llm.usage.input, 150)
  check('sums output', llm.usage.output, 30)
  check('sums cache read', llm.usage.cacheRead, 900)
  check('sums provider totals', llm.usage.total, 180)

  // Two different models in one turn are both reported.
  const mixed = await fold([
    ['turn/start', { turn: 1 }],
    msg(['ustc', 'deepseek-flash'], { inputTokens: 10, outputTokens: 5, totalTokens: 15 }),
    msg(['qoder-cn', 'DeepSeek-Flash'], { inputTokens: 10, outputTokens: 5, totalTokens: 15 }),
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('keeps every distinct route', mixed.wire.turns['1'].llm.models, ['ustc/deepseek-flash', 'qoder-cn/DeepSeek-Flash'])

  // A turn with no model response reports no llm block at all.
  const silent = await fold([
    ['turn/start', { turn: 1 }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('no responses → no llm block', silent.wire.turns['1'].llm, null)

  // A message with no usage still counts as a call, contributing zero tokens.
  const bare = await fold([
    ['turn/start', { turn: 1 }],
    ['assistant/message', { turn: 1, step: 1, message: { source: { provider: 'p', model: 'm' } } }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('usage-less response still counts', bare.wire.turns['1'].llm.calls, 1)
  check('usage-less response adds zero tokens', bare.wire.turns['1'].llm.usage.total, 0)

  // showLlm:false suppresses it on the wire.
  const hidden = await fold([
    ['turn/start', { turn: 1 }],
    msg(['p', 'm'], { inputTokens: 1, outputTokens: 1, totalTokens: 2 }),
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], { ...cfg, showLlm: false })
  check('showLlm false reaches the wire', hidden.wire.opts.showLlm, false)
}

console.log('status bar live view (status sections + next up)')
{
  const cfg = { maxRows: 6, showWithoutTasks: true, showTree: true, showFiles: true, showFinished: true, showLlm: true, showStatusBar: true, todoView: 'auto' }
  // A realistic FLAT list: real todo_write payloads carry no indentation at all.
  const flat = [
    { content: '阶段一：调研', status: 'completed' },
    { content: '阶段二：实现', status: 'in_progress' },
    { content: '阶段三：发布', status: 'pending' },
    { content: '写测试', status: 'pending' },
  ]
  const mid = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: flat }],
  ], cfg)
  const live = mid.wire.live
  check('live has totals', [live.total, live.done, live.doing, live.left], [4, 1, 1, 2])
  check('live next-up lists unfinished in order', live.nextUp.map(r => r.c), ['阶段二：实现', '阶段三：发布', '写测试'])
  check('groups by status, not indentation', live.groups.map(g => g.k), ['done', 'doing', 'left'])
  check('each section counts its own rows', live.groups.map(g => g.total), [1, 1, 2])
  check('finished section folds by default', live.groups[0].startOpen, false)
  check('pending section starts open', live.groups[2].startOpen, true)
  check('multi-item section can fold', live.groups[2].collapsible, true)
  check('single-item section cannot fold', live.groups[1].collapsible, false)

  // The exact failure this replaced: a fully flat all-done list used to produce one
  // non-collapsible section per item, so no arrows ever rendered.
  const allDone = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: [
      { content: 'Host：新增视图', status: 'completed' },
      { content: 'Client：状态栏组件', status: 'completed' },
      { content: '配置开关，测试全过', status: 'completed' },
    ] }],
  ], cfg)
  check('flat all-done list fills the done slot', allDone.wire.live.groups[0].total, 3)
  check('that slot holds every item', allDone.wire.live.groups[0].children.length, 3)
  check('so the fold arrow exists', allDone.wire.live.groups[0].collapsible, true)
  // All three slots stay present at 0 — a HUD that hides empty slots reads as
  // lost data, which is exactly how the user reported it.
  check('all three slots always present', allDone.wire.live.groups.map(g => g.k), ['done', 'doing', 'left'])
  check('empty slots are flagged, not dropped', allDone.wire.live.groups.map(g => g.empty), [false, true, true])

  // Indented lists keep their structure inside the status section.
  const indented = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: [
      { content: '阶段一', status: 'completed' },
      { content: '  子项 A', status: 'completed' },
      { content: '  子项 B', status: 'pending' },
    ] }],
  ], cfg)
  check('indent still recorded per row', indented.wire.live.groups.flatMap(g => g.children.map(c => c.d)), [0, 1, 1])
  check('slots keep a fixed order', indented.wire.live.groups.map(g => g.k), ['done', 'doing', 'left'])
  check('the empty doing slot sits between', indented.wire.live.groups.map(g => g.empty), [false, true, false])

  // Across a turn boundary with no new list, the bar keeps showing the plan.
  const carried = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: flat }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
    ['turn/start', { turn: 2 }],
  ], cfg)
  check('plan survives the turn boundary', carried.wire.live.total, 4)

  // Each card must show ITS OWN plan, not the conversation's latest one.
  const twoTurns = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: [{ content: 'a', status: 'pending' }, { content: 'b', status: 'pending' }] }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
    ['turn/start', { turn: 2 }],
    ['todo/write', { todos: [
      { content: 'a', status: 'completed' },
      { content: 'b', status: 'completed' },
      { content: 'c', status: 'pending' },
    ] }],
    ['turn/end', { turn: 2, reason: { kind: 'completed' } }],
  ], cfg)
  check('turn 1 froze its own plan', twoTurns.wire.turns['1'].plan.total, 2)
  check('turn 1 plan is still unfinished', twoTurns.wire.turns['1'].plan.done, 0)
  check('turn 2 froze its own plan', twoTurns.wire.turns['2'].plan.total, 3)
  check('turn 2 plan shows its own progress', twoTurns.wire.turns['2'].plan.done, 2)
  check('live view still tracks the latest', twoTurns.wire.live.total, 3)

  // A turn that writes no list carries the newest plan forward, flagged stale.
  // Two earlier designs failed on this: rendering nothing left most cards with no
  // HUD ("改完后怎么什么都没了"), while rendering the live plan repeated today's
  // state with no explanation. The carried-forward flag is what keeps a repeat from
  // reading as a frozen UI.
  const quiet = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: [{ content: 'p1', status: 'pending' }] }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
    ['turn/start', { turn: 2 }],
    ['turn/end', { turn: 2, reason: { kind: 'completed' } }],
    ['turn/start', { turn: 3 }],
    ['turn/end', { turn: 3, reason: { kind: 'completed' } }],
  ], cfg)
  check('turn 1 plan is its own, not stale', quiet.wire.turns['1'].plan.stale, false)
  check('turn 1 reports its own list', quiet.wire.turns['1'].plan.total, 1)
  check('turn 2 carries the plan forward', quiet.wire.turns['2'].plan.total, 1)
  check('turn 2 marks it stale', quiet.wire.turns['2'].plan.stale, true)
  check('turn 3 still carries it', quiet.wire.turns['3'].plan.stale, true)
  check('live still tracks the session plan', quiet.wire.live.total, 1)

  // A turn with no list still shows the plan in force, also marked stale.
  const noList = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: flat }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
    ['turn/start', { turn: 2 }],
    ['turn/end', { turn: 2, reason: { kind: 'completed' } }],
  ], cfg)
  check('turn without a list shows the carried plan', noList.wire.turns['2'].plan.total, 4)
  check('and flags it stale', noList.wire.turns['2'].plan.stale, true)
  check('live plan still available for context', noList.wire.live.total, 4)

  // With no list ever written, there is nothing to carry and nothing to show.
  const never = await fold([
    ['turn/start', { turn: 1 }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('no plan ever written → no plan block', never.wire.turns['1'].plan, null)

  // REGRESSION: the last real plan must survive many plan-less turns. Before the
  // fix `turn/start` set prevTodos = state.todos (null on a plan-less turn), so two
  // turns after the list was written it was gone forever and long sessions lost the
  // todo section entirely. Session-34847 wrote its list at turn 21 and showed
  // nothing from turn 30 onward because of this.
  const longGap = []
  longGap.push(['turn/start', { turn: 1 }])
  longGap.push(['todo/write', { todos: flat }])
  longGap.push(['turn/end', { turn: 1, reason: { kind: 'completed' } }])
  for (let turn = 2; turn <= 12; turn += 1) {
    longGap.push(['turn/start', { turn }])
    longGap.push(['turn/end', { turn, reason: { kind: 'completed' } }])
  }
  const gap = await fold(longGap, cfg)
  check('plan survives 11 plan-less turns', gap.wire.live.total, 4)
  check('and its groups are still intact', gap.wire.live.groups.length, 3)

  // No plan at all → no live view, so nothing renders.
  const empty = await fold([['turn/start', { turn: 1 }], ['turn/end', { turn: 1, reason: { kind: 'completed' } }]], cfg)
  check('no plan → no live view', empty.wire.live, null)

  // Config can hide the whole HUD.
  const hidden = await fold([['turn/start', { turn: 1 }], ['todo/write', { todos: flat }]], { ...cfg, showStatusBar: false })
  check('showStatusBar false reaches the wire', hidden.wire.opts.showStatusBar, false)
}

console.log('stage grouping (【阶段】 prefixes)')
{
  const cfg = { maxRows: 6, showWithoutTasks: true, showTree: true, showFiles: true, showFinished: true, showLlm: true, showStatusBar: true, todoView: 'auto' }
  // A staged plan: sections become the stages, each with its own state.
  const staged = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: [
      { content: '【阶段一】确认技术路径', status: 'completed' },
      { content: '【阶段一】读参考文档', status: 'completed' },
      { content: '【阶段二】搭插件骨架', status: 'in_progress' },
      { content: '【阶段二】实现投影', status: 'pending' },
      { content: '【阶段三】市场发布', status: 'pending' },
    ] }],
  ], cfg)
  const g = staged.wire.live.groups
  check('sections are the stages, in first-seen order', g.map(x => x.t), ['阶段一', '阶段二', '阶段三'])
  check('a fully-done stage reports done', g[0].s, 'done')
  check('a running stage reports doing', g[1].s, 'doing')
  check('an untouched stage reports left', g[2].s, 'left')
  check('stage counts its own items', g.map(x => x.total), [2, 2, 1])
  check('stage prefixes are stripped from rows', g[0].children.map(c => c.c), ['确认技术路径', '读参考文档'])
  check('finished stage starts folded', g[0].startOpen, false)
  check('running stage starts open', g[1].startOpen, true)

  // Alternate bracket styles are accepted.
  const alt = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: [
      { content: '〔P1〕做 A', status: 'completed' },
      { content: '[P2] 做 B', status: 'pending' },
    ] }],
  ], cfg)
  check('〔〕 and [] both mark stages', alt.wire.live.groups.map(x => x.t), ['P1', 'P2'])

  // Lines without a marker join a catch-all section rather than being dropped. That
  // section carries no literal title — it names a locale key instead, so an English
  // UI does not get a Chinese section name. A stage the user wrote is passed through.
  const mixed = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: [
      { content: '【阶段一】有标记', status: 'completed' },
      { content: '没标记的任务', status: 'pending' },
    ] }],
  ], cfg)
  check('marked stage keeps its own name', mixed.wire.live.groups[0].t, '阶段一')
  check('marked stage names no locale key', mixed.wire.live.groups[0].titleKey, null)
  check('unmarked lines fall into the catch-all', mixed.wire.live.groups[1].t, null)
  check('the catch-all carries a title key', mixed.wire.live.groups[1].titleKey, 'sbGroupRest')
  check('the catch-all keeps the row', mixed.wire.live.groups[1].children.map(c => c.c), ['没标记的任务'])

  // With no markers at all, the status buckets are used (unchanged behaviour).
  const flatOnly = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: [{ content: '任务甲', status: 'completed' }] }],
  ], cfg)
  check('flat list still uses status slots', flatOnly.wire.live.groups.map(x => x.k), ['done', 'doing', 'left'])
}

console.log('cleared vs absent plan (external review finding)')
{
  const cfg = { maxRows: 6, showWithoutTasks: true, showTree: true, showFiles: true, showFinished: true, showLlm: true, showStatusBar: true, todoView: 'auto' }
  // Writing an explicit empty list means "the plan was cleared", which is different
  // from "this turn wrote nothing". Treating them the same made a cleared plan keep
  // reappearing as a stale plan.
  const run = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: [{ content: '任务A', status: 'in_progress' }, { content: '任务B', status: 'pending' }] }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
    ['turn/start', { turn: 2 }],
    ['todo/write', { todos: [] }],
    ['turn/end', { turn: 2, reason: { kind: 'completed' } }],
    ['turn/start', { turn: 3 }],
    ['turn/end', { turn: 3, reason: { kind: 'completed' } }],
  ], cfg)
  check('clearing the list drops the plan (turn 2)', run.wire.turns['2'].plan, null)
  check('and the card can say it was cleared', run.wire.turns['2'].cleared, true)
  check('cleared plan does not revive later (turn 3)', run.wire.turns['3'].plan, null)

  // A turn that wrote nothing still carries the last plan forward, marked stale.
  const silent = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: [{ content: '任务A', status: 'pending' }] }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
    ['turn/start', { turn: 2 }],
    ['turn/end', { turn: 2, reason: { kind: 'completed' } }],
  ], cfg)
  check('silent turn still carries the plan', silent.wire.turns['2'].plan.total, 1)
  check('and marks it stale', silent.wire.turns['2'].plan.stale, true)
  check('silent turn is not reported as cleared', silent.wire.turns['2'].cleared, false)
}

console.log('finished-delta identity: relabelled and duplicate items')
{
  const cfg = { maxRows: 20, showWithoutTasks: true, showTree: true, showFiles: true, showFinished: true, showLlm: true, showStatusBar: true, todoView: 'auto' }
  // Moving a completed item to another stage must not read as new work: the stage
  // label is presentation, not identity.
  const relabel = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: [{ content: '【实现】更新卡片', status: 'completed' }, { content: '【实现】其他', status: 'pending' }] }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
    ['turn/start', { turn: 2 }],
    ['todo/write', { todos: [{ content: '【验证】更新卡片', status: 'completed' }, { content: '【实现】其他', status: 'pending' }] }],
    ['turn/end', { turn: 2, reason: { kind: 'completed' } }],
  ], cfg)
  check('relabelling between stages is not new work', relabel.wire.turns['2'].todo.finished, [])

  // Two identically named items: finishing the second one IS a completion, even
  // though the set of completed keys is unchanged.
  const dup = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: [{ content: '文案', status: 'completed' }, { content: '文案', status: 'pending' }] }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
    ['turn/start', { turn: 2 }],
    ['todo/write', { todos: [{ content: '文案', status: 'completed' }, { content: '文案', status: 'completed' }] }],
    ['turn/end', { turn: 2, reason: { kind: 'completed' } }],
  ], cfg)
  check('duplicate item completion is counted', dup.wire.turns['2'].todo.finished.map(f => f.c), ['文案'])
  check('total done reflects both', dup.wire.turns['2'].todo.done, 2)

  // Finishing both duplicates at once reports both.
  const dupBoth = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: [{ content: '文案', status: 'pending' }, { content: '文案', status: 'pending' }] }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
    ['turn/start', { turn: 2 }],
    ['todo/write', { todos: [{ content: '文案', status: 'completed' }, { content: '文案', status: 'completed' }] }],
    ['turn/end', { turn: 2, reason: { kind: 'completed' } }],
  ], cfg)
  check('both duplicates counted as new', dupBoth.wire.turns['2'].todo.finished.length, 2)
}

console.log('decision extraction from human messages')
{
  const cfg = { maxRows: 6, showWithoutTasks: true, showTree: true, showFiles: true, showFinished: true, showLlm: true, showStatusBar: true, todoView: 'auto' }
  const human = text => ['user/message', { content: [{ type: 'text', text }], role: 'user' }]
  // Injected context arrives as user/message too. Measured on a real session: 92 of
  // 145 user events were injected, so this filter does most of the work.
  const injected = text => ['user/message', { content: [{ type: 'text', text }], role: 'user' }]

  const quoted = await fold([
    ['turn/start', { turn: 1 }],
    human('你先建私有仓，明天我们再发 npm 和转公有'),
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('a stated decision is quoted', quoted.wire.turns['1'].decisions.length, 1)
  check('quoted verbatim', quoted.wire.turns['1'].decisions[0].includes('你先建私有仓'), true)

  // Injection must not be mistaken for a person speaking.
  const noise = await fold([
    ['turn/start', { turn: 1 }],
    injected('<system-reminder>\nThe following workspace instructions may be relevant'),
    injected('Time sampled while preparing turn 1, step 1: 2026-11-01T00:00:00+08:00'),
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('injected context is not a decision', noise.wire.turns['1'].decisions, null)

  // A question is not a decision, even with a decision-shaped cue inside.
  const question = await fold([
    ['turn/start', { turn: 1 }],
    human('要不要把打包拆成签名和出包？'),
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('a question is not quoted', question.wire.turns['1'].decisions, null)

  const speculation = await fold([
    ['turn/start', { turn: 1 }],
    human('如果验收失败就先别合并'),
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('a hypothetical is not quoted', speculation.wire.turns['1'].decisions, null)

  // Short whole-message answers ARE decisions and were the clearest ones here.
  const short = await fold([
    ['turn/start', { turn: 1 }],
    human('做吧'),
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('a one-word go-ahead is quoted', short.wire.turns['1'].decisions, ['做吧'])

  const option = await fold([
    ['turn/start', { turn: 1 }],
    human('方案 E'),
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('a bare option pick is quoted', option.wire.turns['1'].decisions, ['方案 E'])

  // Per-turn cap: two is already a busy turn.
  const many = await fold([
    ['turn/start', { turn: 1 }],
    human('做吧'),
    human('方案 E'),
    human('先建私有仓'),
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('decisions are capped', many.wire.turns['1'].decisions.length, 2)
  check('and the newest two are kept', many.wire.turns['1'].decisions, ['方案 E', '先建私有仓'])

  // The review's cases: sentences ABOUT the absence of a decision must not quote.
  for (const [text, label] of [
    ['我还没决定用哪个方案。', 'undecided'],
    ['C 方向要做吗', 'question without a mark'],
    ['请对比这两个方案的区别。', 'comparison request'],
  ]) {
    const r = await fold([
      ['turn/start', { turn: 1 }],
      human(text),
      ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
    ], cfg)
    check('not quoted: ' + label, r.wire.turns['1'].decisions, null)
  }

  // A retraction in the same turn withdraws the earlier choice.
  const retracted = await fold([
    ['turn/start', { turn: 1 }],
    human('方案 A'),
    human('先别做，刚才的决定撤回'),
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('a retraction clears the earlier choice', retracted.wire.turns['1'].decisions, null)
}

console.log('sessionHasPlan distinguishes the two silences')
{
  const cfg = { maxRows: 6, showWithoutTasks: true, showTree: true, showFiles: true, showFinished: true, showLlm: true, showStatusBar: true, todoView: 'auto' }
  // A session that never used a task list would otherwise show a bare metrics card
  // with no explanation, which reads as "the plugin is broken".
  const never = await fold([
    ['turn/start', { turn: 1 }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('a session with no list reports sessionHasPlan=false', never.wire.turns['1'].sessionHasPlan, false)

  // The same turn shape, but the session HAS used a list earlier → the card knows a
  // list exists and stays quiet rather than claiming the session never planned.
  const usedEarlier = await fold([
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: [{ content: '任务甲', status: 'pending' }] }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
    ['turn/start', { turn: 2 }],
    ['turn/end', { turn: 2, reason: { kind: 'completed' } }],
  ], cfg)
  check('a session that used a list reports sessionHasPlan=true', usedEarlier.wire.turns['2'].sessionHasPlan, true)
  check('and its plan is the carried one', usedEarlier.wire.turns['2'].plan.total, 1)
}

console.log('no-op events keep the state reference')
{
  const { ctx, captured } = fakeContext()
  await apply(ctx, {})
  const def = captured.definition
  const initial = def.init()
  const afterStart = def.apply(initial, { type: 'turn/start', data: { turn: 1 } })
  const afterUserMessage = def.apply(afterStart, { type: 'user/message', data: {} })
  check('unrelated event returns same reference', afterUserMessage === afterStart, true)
  check('wire cached per state', def.wire.view(afterStart) === def.wire.view(afterStart), true)
}

console.log('client tree renderer')
{
  const ModuleLoader = { load: spec => { globalThis.__loaded = spec } }
  globalThis.window = { __ModuleLoader__: ModuleLoader }
  const requireShim = () => ({ createElement: () => null })
  await import('../client.js')
  const loaded = globalThis.__loaded
  const mod = loaded.factory(requireShim)
  const lines = mod.treeLines([
    { s: 'done', c: '阶段一', d: 0 },
    { s: 'done', c: '子项 A', d: 1 },
    { s: 'doing', c: '阶段二', d: 0 },
    { s: 'left', c: '子项 B', d: 1 },
    { s: 'left', c: '孙项 C', d: 2 },
  ])
  const flat = lines.map(l => l.rail.join('') + l.branch + ' ' + l.icon + ' ' + l.c)
  check('root with siblings uses ├─', lines[0].branch, '├─')
  check('only child is last under a non-last root', flat[1], '│ └─ ✅ 子项 A')
  check('last root uses └─', lines[2].branch, '└─')
  check('rail has one cell per level', lines[4].rail.length, 2)
  check('line count', lines.length, 5)
  console.log('  rendered:')
  for (const line of flat) console.log('    ' + line)
}

console.log('client plan HUD rendering')
{
  // Rendering the component, not just its pure helpers. A review found that
  // `groupTitle` called `label` from outside the scope that defines it, so every
  // card whose plan had a title-keyed section threw `ReferenceError: label is not
  // defined`. The suite passed because it only exercised `treeLines` and never
  // rendered `planHud`. These tests render it, with the smallest React shim that
  // still runs the real hook logic.
  let hookState = []
  let hookIndex = 0
  const ReactShim = {
    createElement(type, props, ...children) {
      return { type, props: { ...(props ?? {}), children: children.flat(Infinity).filter(c => c != null && c !== false) } }
    },
    useState(init) {
      const i = hookIndex++
      if (!(i in hookState)) hookState[i] = typeof init === 'function' ? init() : init
      return [hookState[i], (v) => { hookState[i] = typeof v === 'function' ? v(hookState[i]) : v }]
    },
  }
  const ModuleLoader = { load: spec => { globalThis.__loaded = spec } }
  globalThis.window = { __ModuleLoader__: ModuleLoader }
  await import('../client.js')
  const mod = globalThis.__loaded.factory(() => ReactShim)

  /** A projection view whose single turn carries a plan with the given sections. */
  const planView = (groups, nextUp = []) => ({
    opts: { showWithoutTasks: true, showStatusBar: true, showTree: false, todoView: 'auto' },
    turns: {
      1: {
        n: 1, end: 'completed', tools: 1, failed: 0, files: [],
        todo: { total: 2, done: 1, doing: 0, left: 1, finished: [], rows: [], more: 0, updated: true },
        plan: { total: 2, done: 1, doing: 0, left: 1, nextUp, more: 0, stale: false, sourceTurn: 1, groups },
      },
    },
    order: [1],
    cur: null,
  })

  /** Render the card, returning it or the thrown error. */
  const render = (view, t) => {
    hookState = []
    hookIndex = 0
    try {
      return { card: mod.TurnReport({ turn: { turn: 1, end: 'completed' }, useProjection: () => view, ...t === undefined ? {} : { t } }) }
    } catch (error) {
      return { error }
    }
  }

  // Every string rendered anywhere in the tree, so a test can assert on the text
  // without knowing the element shape.
  const texts = (node, out = []) => {
    if (node === null || node === undefined || typeof node === 'boolean') return out
    if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out }
    if (Array.isArray(node)) { for (const child of node) texts(child, out); return out }
    texts(node.props?.children, out)
    return out
  }

  const statusGroups = [
    { k: 'done', t: null, titleKey: 'sbGroupDone', s: 'done', total: 1, done: 1, empty: false, children: [{ c: '甲', s: 'done', d: 0 }], collapsible: false, startOpen: false },
    { k: 'left', t: null, titleKey: 'sbGroupLeft', s: 'left', total: 1, done: 0, empty: false, children: [{ c: '乙', s: 'pending', d: 0 }], collapsible: false, startOpen: true },
  ]

  // The crash: a title-keyed section with no `t`, with the real locale lookup.
  const noT = render(planView(statusGroups))
  check('a title-keyed plan renders without throwing', noT.error, undefined)
  check('and it produces a card', noT.card !== null && noT.card !== undefined, true)
  const zhText = texts(noT.card).join(' ')
  check('the done section shows the Chinese title', zhText.includes('已完成'), true)
  check('the left section shows the Chinese title', zhText.includes('待办'), true)

  // The same render with a dictionary supplied by the host, which is the other
  // branch of `label` — the one that used to work, and must keep working.
  const withT = render(planView(statusGroups), key => ({ sbGroupDone: 'Done', sbGroupLeft: 'Pending' }[key] ?? key))
  check('a title-keyed plan renders with a host dictionary', withT.error, undefined)
  const enText = texts(withT.card).join(' ')
  check('the host dictionary is what gets rendered', enText.includes('Done') && enText.includes('Pending'), true)
  check('and no Chinese title leaks through', enText.includes('已完成'), false)

  // A user-named stage must pass through verbatim, in whatever language.
  const named = [
    { k: 'stage-0', t: '阶段一·调研', titleKey: null, s: 'done', total: 1, done: 1, empty: false, children: [{ c: '甲', s: 'done', d: 0 }], collapsible: false, startOpen: false, stage: true },
  ]
  const namedCard = render(planView(named), key => ({ sbGroupDone: 'Done' }[key] ?? key))
  check('a user-named stage is not translated', texts(namedCard.card).join(' ').includes('阶段一·调研'), true)

  // The next-up row only appears when nothing is running, and it reads `nextUp`.
  const nextUpCard = render(planView(statusGroups, [{ c: '乙', s: 'pending', d: 0 }]))
  check('a pending-only plan shows the next-up row', texts(nextUpCard.card).join(' ').includes('乙'), true)

  // An empty plan must not reach planHud at all.
  const emptyView = planView([])
  emptyView.turns[1].plan = null
  const emptyCard = render(emptyView)
  check('a turn with no plan renders', emptyCard.error, undefined)
}

console.log('assistant self-report (progress in words, not todo_write)')
{
  const cfg = { maxRows: 6, showWithoutTasks: true, showTree: false, showFiles: true, showFinished: true, showLlm: true, showStatusBar: true, todoView: 'auto' }
  const aiText = (turn, text) => ['assistant/message', {
    turn, step: 1, message: { role: 'assistant', content: [{ type: 'text', text }], source: { provider: 'p', model: 'm' } },
  }]
  const collected = await fold([
    ['turn/start', { turn: 1 }],
    aiText(1, '先看一下代码，准备开始修复。'),
    ['tool/call', { turn: 1, step: 1, callId: 'c1', name: 'edit', arguments: '{"file_path":"a.js"}' }],
    aiText(1, '✅ 超时重试的 bug 已修复\n```\nconsole.log("已通过测试")\n```\n> 全部通过（别人说的）\n| 测试 | 已通过 |\n|---|---|\n收尾前再跑一遍检查。'),
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('only the closing assistant text is scanned', collected.wire.turns['1'].assistantReport, ['✅ 超时重试的 bug 已修复'])

  const noise = await fold([
    ['turn/start', { turn: 1 }],
    aiText(1, [
      '```js',
      'assert(result).toBe("已全部通过")',
      '```',
      '| 指标 | 已完成 |',
      '|---|---|',
      '> 已完成部分整理（引用）',
      '尚未完成最终验证，待修复剩余问题。',
      '这一步没做完，接下来还要继续。',
    ].join('\n')),
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('code/tables/quotes/negations are all excluded', noise.wire.turns['1'].assistantReport, null)

  const multi = await fold([
    ['turn/start', { turn: 1 }],
    aiText(1, '- 接口联调已完成。\n- 单元测试全部通过，覆盖率 90%。\n- 文档已更新并推送到远端。'),
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  const reps = multi.wire.turns['1'].assistantReport
  check('completion lines are kept and trimmed', Array.isArray(reps) && reps.length === 2, true)
  check('newest claims win when capped', reps, ['单元测试全部通过，覆盖率 90%', '文档已更新并推送到远端'])

  const en = await fold([
    ['turn/start', { turn: 1 }],
    aiText(1, 'I have completed the migration. All tests passing now. Ready to merge?'),
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('English completion claims are extracted', en.wire.turns['1'].assistantReport !== null && en.wire.turns['1'].assistantReport.length >= 1, true)

  // Real-session noise categories found during replay — each must stay out:
  // cwd footers, conditional promises, comparison commentary, quoted topic labels.
  const realNoise = await fold([
    ['turn/start', { turn: 1 }],
    aiText(1, [
      '如果你选 A，我立刻提交推送',
      '`cwd = D:\\Agent\\Agent Workspace\\DSH`；本次写入 = `file.js`',
      '五个关键视觉元素都在。比旧图（只有「已完成 5 项」）强得多',
      '1（收尾）已完成：',
      '“PR 已合并”（merged）通知',
      '后果是：node --test 和 GitHub Actions 一直认为测试通过，哪怕断言失败',
    ].join('\n')),
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('replay-discovered noise (footer/conditional/comparison/label) excluded', realNoise.wire.turns['1'].assistantReport, null)
}

console.log('stale-plan honesty: unsynced badge and compact collapse')
{
  const cfg = { maxRows: 6, showWithoutTasks: true, showTree: false, showFiles: true, showFinished: true, showLlm: true, showStatusBar: true, todoView: 'auto' }
  const baseTodos = [{ content: '任务甲', status: 'in_progress' }, { content: '任务乙', status: 'pending' }]
  const events = [
    ['turn/start', { turn: 1 }],
    ['todo/write', { todos: baseTodos }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ]
  for (let n = 2; n <= 8; n++) {
    events.push(['turn/start', { turn: n }])
    if (n === 3) {
      for (let k = 0; k < 10; k++) events.push(['tool/call', { turn: n, step: k, callId: 'c' + k, name: 'edit', arguments: '{"file_path":"f' + k + '.js"}' }])
    }
    if (n === 4) {
      events.push(['tool/call', { turn: n, step: 1, callId: 'q1', name: 'read', arguments: '{"file_path":"a.js"}' }])
    }
    if (n === 8) {
      events.push(['tool/call', { turn: n, step: 1, callId: 'c', name: 'read', arguments: '{"file_path":"a.js"}' }])
    }
    events.push(['turn/end', { turn: n, reason: { kind: 'completed' } }])
  }
  const r = await fold(events, cfg)
  const p2 = r.wire.turns['2'].plan
  const p3 = r.wire.turns['3'].plan
  const p4 = r.wire.turns['4'].plan
  const p8 = r.wire.turns['8'].plan
  check('turn 2: fresh carry-over is not compact', p2.compact, false)
  check('turn 2: no work signal → not unsynced', p2.unsynced, false)
  check('turn 3: 10 tool calls without writing list → unsynced', p3.unsynced, true)
  check('turn 3: only 2 turns old → not compact', p3.compact, false)
  check('turn 4: 1 read tool is not enough for unsynced', p4.unsynced, false)
  check('turn 8: 7 turns old → compact', p8.compact, true)

  const own = await fold([
    ['turn/start', { turn: 1 }],
    ...Array.from({ length: 20 }, (_, k) => ['tool/call', { turn: 1, step: k, callId: 'c' + k, name: 'edit', arguments: '{"file_path":"x' + k + '.js"}' }]),
    ['todo/write', { todos: [{ content: '甲', status: 'in_progress' }, { content: '乙', status: 'pending' }] }],
    ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ], cfg)
  check('a turn that wrote its own list is never unsynced', own.wire.turns['1'].plan.unsynced, false)
}

console.log('client rendering of self-report, unsynced badge and compact plan')
{
  let hookState = []
  let hookIndex = 0
  const ReactShim = {
    createElement(type, props, ...children) {
      return { type, props: { ...(props ?? {}), children: children.flat(Infinity).filter(c => c != null && c !== false) } }
    },
    useState(init) {
      const i = hookIndex++
      if (!(i in hookState)) hookState[i] = typeof init === 'function' ? init() : init
      return [hookState[i], (v) => { hookState[i] = typeof v === 'function' ? v(hookState[i]) : v }]
    },
  }
  globalThis.window = { __ModuleLoader__: { load: spec => { globalThis.__loaded = spec } } }
  await import('../client.js')
  const mod = globalThis.__loaded.factory(() => ReactShim)

  const texts = (node, out = []) => {
    if (node === null || node === undefined || typeof node === 'boolean') return out
    if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out }
    if (Array.isArray(node)) { for (const child of node) texts(child, out); return out }
    texts(node.props?.children, out)
    return out
  }
  const buttons = (node, out = []) => {
    if (node === null || node === undefined || typeof node !== 'object') return out
    if (Array.isArray(node)) { for (const child of node) buttons(child, out); return out }
    if (node.type === 'button') out.push(node)
    buttons(node.props?.children, out)
    return out
  }

  const mkView = (turnNum, entry) => ({
    opts: { showWithoutTasks: true, showStatusBar: true, showTree: false, todoView: 'auto' },
    turns: { [String(turnNum)]: entry },
    order: [turnNum], cur: null,
  })
  const baseGroup = { k: 'left', t: null, titleKey: 'sbGroupLeft', s: 'left', total: 2, done: 0, empty: false, children: [{ c: '待做甲', s: 'pending', d: 0 }, { c: '待做乙', s: 'pending', d: 0 }], collapsible: true, startOpen: true }
  const renderOne = (turnNum, entry) => {
    hookState = []
    hookIndex = 0
    return mod.TurnReport({ turn: { turn: turnNum, end: 'completed' }, useProjection: () => mkView(turnNum, entry) })
  }

  // 1. Assistant report + unsynced badge.
  const r1 = renderOne(5, {
    n: 5, end: 'completed', tools: 15, failed: 0, files: ['a.js'],
    todo: null, decisions: null, sessionHasPlan: true, cleared: false,
    assistantReport: ['核心接口已全部打通，测试通过'],
    plan: { total: 2, done: 0, doing: 1, left: 1, nextUp: [], more: 0, stale: true, sourceTurn: 3, unsynced: true, compact: false, groups: [baseGroup] },
  })
  const t1 = texts(r1).join(' ')
  check('self-report claim is rendered', t1.includes('核心接口已全部打通，测试通过'), true)
  check('self-report is labelled as not from task list when plan is stale', t1.includes('未同步到清单'), true)
  check('unsynced badge is rendered', t1.includes('清单可能未同步'), true)
  check('non-compact plan still shows its sections', t1.includes('待做甲'), true)

  // 2. Compact old plan: hidden rows by default, one button expands them.
  const r2 = renderOne(20, {
    n: 20, end: 'completed', tools: 2, failed: 0, files: [],
    todo: null, decisions: null, sessionHasPlan: true, cleared: false, assistantReport: null,
    plan: { total: 2, done: 0, doing: 1, left: 1, nextUp: [], more: 0, stale: true, sourceTurn: 3, unsynced: false, compact: true, groups: [baseGroup] },
  })
  const t2 = texts(r2).join(' ')
  check('compact plan hides old rows by default', t2.includes('待做甲'), false)
  check('compact plan still shows source turn age', t2.includes('3'), true)
  // Click expand -> rows appear -> click the SAME header again -> rows disappear.
  const e20 = {
    n: 20, end: 'completed', tools: 2, failed: 0, files: [],
    todo: null, decisions: null, sessionHasPlan: true, cleared: false, assistantReport: null,
    plan: { total: 2, done: 0, doing: 1, left: 1, nextUp: [], more: 0, stale: true, sourceTurn: 3, unsynced: false, compact: true, groups: [baseGroup] },
  }
  const view20 = mkView(20, e20)
  const expandBtn = buttons(r2).find(b => b.props['data-compact-toggle'] === 'closed')
  check('compact plan renders a closed toggle button', expandBtn !== undefined, true)
  hookIndex = 0
  expandBtn.props.onClick()
  const r2Open = mod.TurnReport({ turn: { turn: 20, end: 'completed' }, useProjection: () => view20 })
  check('clicking expand reveals the carried plan rows', texts(r2Open).join(' ').includes('待做甲'), true)
  const collapseBtn = buttons(r2Open).find(b => b.props['data-compact-toggle'] === 'open')
  check('after expanding, the header is still a toggle button (not plain text)', collapseBtn !== undefined, true)
  hookIndex = 0
  collapseBtn.props.onClick()
  const r2Closed = mod.TurnReport({ turn: { turn: 20, end: 'completed' }, useProjection: () => view20 })
  check('clicking again folds the carried plan rows away', texts(r2Closed).join(' ').includes('待做甲'), false)
}

if (failures > 0) {
  console.error('\n' + failures + ' assertion(s) FAILED')
  process.exit(1)
}
console.log('\nALL ' + 'PASS')