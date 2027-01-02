/**
 * dsh-turn-report — browser half.
 *
 * Renders one card beneath every completed turn: emoji progress chips, a
 * compact metrics table, the files this turn touched, and an ASCII project
 * tree derived from the turn's todo snapshot.
 *
 * The value comes from the `turnReport` session projection — the host folds it
 * from the session log, so this module only formats a finished object.
 */

window.__ModuleLoader__.load({
  // This id must equal the name the host registers the bundle under, which is the
  // profile's dependency key — `dsh-turn-report`, not the scoped npm name. Using
  // the npm name here made the host report `could not load "dsh-turn-report":
  // loaded without registering "dsh-turn-report"` and then a duplicate-factory
  // error, so the whole client half silently failed to mount.
  id: '@nethiel/dsh-turn-report',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement

    const NS = 'turnReport'

    const copy = {
      zh: {
        title: '本轮项目汇报',
        turn: '第 {n} 轮',
        metric: '项',
        value: '值',
        tools: '工具调用',
        failed: '失败',
        files: '改动文件',
        ended: '结束状态',
        tree: '任务树',
        treeSummary: '{done}/{total} 完成',
        finished: '本轮完成',
        finishedCount: '{n} 项',
        llmCalls: '调用 {n} 次',
        llmTokens: 'in {input} / out {output}',
        llmCache: '缓存命中 {n}%',
        llmDetailInput: '未缓存输入：{n}',
        llmDetailCacheRead: '缓存读：{n}',
        llmDetailCacheWrite: '缓存写：{n}',
        llmDetailOutput: '输出：{n}',
        llmDetailTotal: '合计：{n}',
        sbPlan: '当前计划',
        sbGroupDone: '已完成',
        sbGroupDoing: '进行中',
        sbGroupLeft: '待办',
        sbGroupRest: '其他',
        assistantReport: '本轮自述',
        assistantReportNotTodo: '未同步到清单',
        sbUnsynced: '清单可能未同步',
        sbUnsyncedHint: '本轮有工具操作或助手自述完成，但清单未更新，显示的是旧计划',
        sbStale: '本轮未更新',
        sbStaleFrom: '沿用第 {n} 轮清单',
        sbStaleHint: '本轮没有写任务清单，上面是仍在生效的最近一份计划',
        sbSeenAbove: '见上方',
        sbCleared: '本轮清空了任务清单',
        sbDecisions: '本轮决定',
        emptySession: '本会话未使用任务清单（模型未调用 todo_write）',
        hudTaskProgress: '任务 {done}/{total}',
        hudGroupProgress: '已完成 {done}/{total}',
        sbAllDone: '全部完成',
        sbNext: '下一项',
        more: '还有 {n} 条未展开',
        empty: '本轮没有任务清单',
        filesLabel: '产出文件',
      },
      en: {
        title: 'Turn report',
        turn: 'Turn {n}',
        metric: 'Metric',
        value: 'Value',
        tools: 'Tool calls',
        failed: 'Failures',
        files: 'Files changed',
        ended: 'End state',
        tree: 'Project tree',
        treeSummary: '{done}/{total} done',
        finished: 'Finished this turn',
        finishedCount: '{n} items',
        llmCalls: '{n} calls',
        llmTokens: '{input} in / {output} out',
        llmCache: '{n}% cached',
        llmDetailInput: 'Uncached input: {n}',
        llmDetailCacheRead: 'Cache read: {n}',
        llmDetailCacheWrite: 'Cache write: {n}',
        llmDetailOutput: 'Output: {n}',
        llmDetailTotal: 'Total: {n}',
        sbPlan: 'Current plan',
        sbGroupDone: 'Done',
        sbGroupDoing: 'In progress',
        sbGroupLeft: 'Pending',
        sbGroupRest: 'Other',
        assistantReport: 'Reported this turn',
        assistantReportNotTodo: 'not in task list',
        sbUnsynced: 'list may be stale',
        sbUnsyncedHint: 'This turn did tool work or reported completion in words, but the task list was not updated; showing the older plan',
        sbStale: 'not updated this turn',
        sbStaleFrom: 'carried over from turn {n}',
        sbStaleHint: 'This turn wrote no task list; the newest plan still in force is shown.',
        sbSeenAbove: 'listed above',
        sbCleared: 'the task list was cleared this turn',
        sbDecisions: 'Decided this turn',
        emptySession: 'No task list has been used in this session (the model never called todo_write)',
        hudTaskProgress: 'tasks {done}/{total}',
        hudGroupProgress: '{done}/{total} done',
        sbAllDone: 'All done',
        sbNext: 'Next',
        more: '{n} more not shown',
        empty: 'No task list this turn',
        filesLabel: 'Files',
      },
    }

    /** Status glyph and colour token per todo state. */
    const STATUS = {
      done: { icon: '✅', color: 'var(--dsw-alias-state-success-primary)' },
      doing: { icon: '⏳', color: 'var(--dsw-alias-state-warn-primary)' },
      left: { icon: '⬜', color: 'var(--dsw-alias-label-tertiary)' },
    }

    const style = {
      card: {
        marginTop: 8,
        padding: '12px 14px',
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: 12,
        background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-label-primary)',
        fontSize: 13,
        lineHeight: 1.55,
      },
      head: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        flexWrap: 'wrap',
        marginBottom: 10,
      },
      title: { fontWeight: 600, fontSize: 13 },
      turnBadge: {
        fontSize: 11,
        padding: '1px 7px',
        borderRadius: 999,
        border: '1px solid var(--dsw-alias-border-l3)',
        color: 'var(--dsw-alias-label-secondary)',
      },
      chips: { marginLeft: 'auto', display: 'flex', gap: 10, fontSize: 12, fontVariantNumeric: 'tabular-nums' },
      table: {
        width: '100%',
        borderCollapse: 'collapse',
        fontSize: 12,
        marginBottom: 10,
      },
      th: {
        textAlign: 'left',
        padding: '4px 8px',
        fontWeight: 500,
        color: 'var(--dsw-alias-label-secondary)',
        borderBottom: '1px solid var(--dsw-alias-border-l2)',
      },
      td: {
        padding: '4px 8px',
        borderBottom: '1px solid var(--dsw-alias-border-l1)',
        fontVariantNumeric: 'tabular-nums',
      },
      sectionTitle: {
        display: 'flex',
        alignItems: 'baseline',
        gap: 6,
        margin: '0 0 6px',
        fontSize: 12,
        fontWeight: 600,
        color: 'var(--dsw-alias-label-secondary)',
      },
      pre: {
        margin: 0,
        padding: '8px 10px',
        borderRadius: 8,
        background: 'var(--dsw-alias-bg-module-platform)',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 12,
        lineHeight: 1.65,
        // Long tree lines scroll inside the card instead of widening it.
        overflowX: 'auto',
        maxWidth: '100%',
        boxSizing: 'border-box',
      },
      treeRow: {
        display: 'flex',
        alignItems: 'baseline',
        whiteSpace: 'nowrap',
      },
      rail: {
        // One fixed-width cell per level keeps every vertical aligned even when
        // the box-drawing glyph comes from a fallback face.
        display: 'inline-block',
        width: '1.1em',
        textAlign: 'center',
        color: 'var(--dsw-alias-label-tertiary)',
      },
      branch: {
        display: 'inline-block',
        width: '1.6em',
        textAlign: 'center',
        color: 'var(--dsw-alias-label-tertiary)',
      },
      treeText: {
        fontFamily: 'inherit',
        whiteSpace: 'nowrap',
      },
      pendingBox: {
        margin: '0 0 10px',
        padding: '8px 10px',
        borderRadius: 8,
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-module-platform)',
      },
      llmLine: {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'baseline',
        gap: 6,
        margin: '0 0 8px',
        fontSize: 12,
        color: 'var(--dsw-alias-label-secondary)',
        fontVariantNumeric: 'tabular-nums',
      },
      llmModel: {
        fontWeight: 600,
        color: 'var(--dsw-alias-label-primary)',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 11.5,
      },
      // ── plan HUD (inside the turn-end card) ───────────────────────────────
      hud: {
        margin: '0 0 10px',
        padding: '8px 10px',
        borderRadius: 8,
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-module-platform)',
        fontVariantNumeric: 'tabular-nums',
      },
      hudBar: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        flexWrap: 'wrap',
        lineHeight: 1.6,
      },
      hudProgress: {
        flex: '1 1 200px',
        minWidth: 140,
        height: 8,
        borderRadius: 4,
        background: 'var(--dsw-alias-border-l2)',
        overflow: 'hidden',
        display: 'block',
        boxSizing: 'border-box',
      },
      hudProgressFill: {
        display: 'block',
        height: '100%',
        borderRadius: 4,
        transition: 'width .25s ease',
      },
      hudCount: {
        fontWeight: 600,
        color: 'var(--dsw-alias-label-primary)',
        fontVariantNumeric: 'tabular-nums',
      },
      hudChip: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12 },
      hudChipZero: { color: 'var(--dsw-alias-label-tertiary)', fontSize: 12, opacity: 0.45 },
      hudAllDone: { color: 'var(--dsw-alias-state-success-primary, #2f9e5e)', fontSize: 12 },
      hudNextRow: {
        marginTop: 4,
        fontSize: 12,
        color: 'var(--dsw-alias-label-secondary)',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      },
      sbSection: { marginTop: 6 },
      sbSectionTitle: {
        fontSize: 11,
        color: 'var(--dsw-alias-label-tertiary)',
        letterSpacing: '.02em',
        marginBottom: 2,
      },
      sbGroupTitle: {
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        width: '100%',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-label-primary)',
        font: 'inherit',
        textAlign: 'left',
        cursor: 'pointer',
        padding: '4px 8px',
        borderRadius: 6,
        marginTop: 3,
      },
      sbGroupTitleOpen: {
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        width: '100%',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-module-platform)',
        color: 'var(--dsw-alias-label-primary)',
        font: 'inherit',
        textAlign: 'left',
        cursor: 'pointer',
        padding: '4px 8px',
        borderRadius: 6,
        marginTop: 3,
      },
      sbChevron: {
        display: 'inline-block',
        width: '1em',
        textAlign: 'center',
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: 9,
        lineHeight: 1,
      },
      sbGroupLabel: { fontWeight: 600 },
      // An empty HUD slot: present, but visibly inert.
      sbGroupEmpty: {
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        width: '100%',
        border: '1px dashed var(--dsw-alias-border-l2)',
        background: 'transparent',
        padding: '4px 8px',
        borderRadius: 6,
        marginTop: 3,
        boxSizing: 'border-box',
        opacity: 0.55,
        cursor: 'default',
      },
      sbGroupLabelEmpty: { fontWeight: 400, color: 'var(--dsw-alias-label-tertiary)' },
      // A section whose rows already appear in the finished block above.
      sbGroupSuppressed: {
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        width: '100%',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'transparent',
        padding: '4px 8px',
        borderRadius: 6,
        marginTop: 3,
        boxSizing: 'border-box',
        opacity: 0.7,
        cursor: 'default',
      },
      sbSeenAbove: {
        marginLeft: 'auto',
        fontSize: 10,
        color: 'var(--dsw-alias-label-tertiary)',
      },
      sbCleared: {
        fontSize: 12,
        color: 'var(--dsw-alias-label-secondary)',
        padding: '2px 0',
      },
      sbDecision: {
        fontSize: 12,
        lineHeight: 1.6,
        color: 'var(--dsw-alias-label-primary)',
        borderLeft: '2px solid var(--dsw-alias-border-l2)',
        paddingLeft: 8,
        margin: '2px 0',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      },
      sbStale: {
        marginLeft: 6,
        padding: '0 5px',
        borderRadius: 6,
        border: '1px solid var(--dsw-alias-border-l2)',
        fontSize: 10,
        fontWeight: 400,
        color: 'var(--dsw-alias-label-tertiary)',
        letterSpacing: '0.02em',
      },
      sbGroupCount: {
        marginLeft: 'auto',
        fontSize: 11,
        color: 'var(--dsw-alias-label-tertiary)',
        fontVariantNumeric: 'tabular-nums',
        background: 'var(--dsw-alias-bg-module-platform)',
        borderRadius: 6,
        padding: '0 5px',
      },
      sbRow: {
        padding: '1px 0 1px 14px',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      },
      pendingRow: {
        display: 'flex',
        alignItems: 'baseline',
        gap: 6,
        fontSize: 12.5,
        lineHeight: 1.7,
      },
      pendingIcon: { flex: '0 0 auto' },
      pendingText: { flex: '1 1 auto', minWidth: 0 },
      files: {
        margin: '0 0 10px',
        display: 'flex',
        flexWrap: 'wrap',
        gap: 6,
        fontSize: 12,
        color: 'var(--dsw-alias-label-secondary)',
        maxWidth: '100%',
      },
      file: {
        padding: '1px 7px',
        borderRadius: 6,
        border: '1px solid var(--dsw-alias-border-l2)',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        // A chip never grows past the card; the full path stays in its tooltip.
        maxWidth: '100%',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        fontSize: 11,
      },
      more: { marginTop: 4, fontSize: 11, color: 'var(--dsw-alias-label-tertiary)' },
      // Explains an otherwise-empty card. Dimmer than body text but not as faint as
      // the overflow counter, because it is the only thing the card is saying.
      selfReportBox: {
        marginTop: 6,
        padding: '6px 10px',
        borderRadius: 6,
        border: '1px dashed var(--dsw-alias-border-l2, #d6d9e0)',
        background: 'var(--dsw-alias-fill-l1, rgba(127,127,127,0.04))',
      },
      selfReportTitle: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        fontSize: 12,
        fontWeight: 600,
        color: 'var(--dsw-alias-label-secondary)',
        marginBottom: 3,
      },
      selfReportTag: {
        fontSize: 11,
        fontWeight: 400,
        color: 'var(--dsw-alias-label-tertiary)',
      },
      selfReportRow: {
        fontSize: 12.5,
        lineHeight: 1.55,
        color: 'var(--dsw-alias-label-primary)',
        marginTop: 2,
      },
      sbUnsynced: {
        fontSize: 11,
        lineHeight: '18px',
        padding: '0 7px',
        borderRadius: 10,
        background: 'rgba(214, 146, 24, 0.13)',
        color: 'var(--dsw-alias-state-warning-primary, #b5740b)',
        whiteSpace: 'nowrap',
      },
      sbCompactToggleBtn: {
        background: 'transparent',
        border: 'none',
        padding: 0,
        margin: 0,
        font: 'inherit',
        color: 'inherit',
        cursor: 'pointer',
      },
      emptyNote: {
        marginTop: 2,
        fontSize: 12,
        lineHeight: 1.6,
        color: 'var(--dsw-alias-label-secondary)',
      },
    }

    /**
     * Fill `{name}` placeholders in a locale string.
     * @param {string} text - the template.
     * @param {object} params - replacement values.
     * @returns {string} the filled text.
     */
    function fmt(text, params) {
      return String(text).replace(/\{(\w+)\}/g, (_, key) => (params[key] === undefined ? '' : String(params[key])))
    }

    /**
     * Compact token count: 999 → `999`, 1234 → `1.2k`, 468123 → `468k`.
     * @param {number} value - the count.
     * @returns {string} the display form.
     */
    function shortTokens(value) {
      const n = typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
      if (n < 1000) return String(n)
      if (n < 10000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k'
      if (n < 1000000) return Math.round(n / 1000) + 'k'
      return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M'
    }

    /**
     * Cache hit share of the prompt, as a whole percent.
     * @param {object} usage - the turn's token buckets.
     * @returns {number | null} the percent, or null when the prompt was empty.
     */
    function cacheHitPercent(usage) {
      const prompt = (usage.input ?? 0) + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0)
      if (prompt <= 0) return null
      return Math.round(((usage.cacheRead ?? 0) / prompt) * 100)
    }

    /**
     * One-line token summary: `input / output` plus cache hit when known.
     * @param {object} usage - the turn's token buckets.
     * @param {function} label - locale lookup.
     * @returns {string} the summary.
     */
    function tokenSummary(usage, label) {
      const shown = fmt(label('llmTokens'), {
        input: shortTokens(usage.input),
        output: shortTokens(usage.output),
      })
      const hit = cacheHitPercent(usage)
      return hit === null ? shown : shown + ' · ' + fmt(label('llmCache'), { n: hit })
    }

    /**
     * Full breakdown for the hover title, where exact numbers belong.
     * @param {object} usage - the turn's token buckets.
     * @param {function} label - locale lookup.
     * @returns {string} the tooltip text.
     */
    function tokenDetail(usage, label) {
      // Sum the buckets we display rather than echoing the provider's total: if a
      // provider reports an inconsistent total, a tooltip whose parts do not add
      // up reads as a bug.
      const sum = (usage.input ?? 0) + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0) + (usage.output ?? 0)
      return [
        fmt(label('llmDetailInput'), { n: usage.input ?? 0 }),
        fmt(label('llmDetailCacheRead'), { n: usage.cacheRead ?? 0 }),
        fmt(label('llmDetailCacheWrite'), { n: usage.cacheWrite ?? 0 }),
        fmt(label('llmDetailOutput'), { n: usage.output ?? 0 }),
        fmt(label('llmDetailTotal'), { n: sum }),
      ].join('\n')
    }

    /**
     * Turn the flat todo rows into tree rows carrying a rail prefix and an indent.
     *
     * The rails are drawn as per-level segments with CSS indent rather than as a
     * padded string: box-drawing glyphs (`│ ├─ └─`) only join when every glyph
     * comes from one monospace face, and a fallback face breaks the alignment.
     * Splitting the prefix into one span per level makes each segment's width
     * explicit, so the verticals line up under any font.
     * @param {object[]} rows - rows of `{ s, c, d }`.
     * @returns {object[]} rows of `{ s, c, d, rail }` where rail is one string per level.
     */
    function treeLines(rows) {
      const lines = []
      const lastAt = []
      for (let index = 0; index < rows.length; index += 1) {
        const row = rows[index]
        const depth = Math.max(0, Math.min(Number(row.d) || 0, lastAt.length))
        lastAt.length = depth
        let isLast = true
        for (let next = index + 1; next < rows.length; next += 1) {
          const nextDepth = Number(rows[next].d) || 0
          if (nextDepth > depth) continue
          isLast = nextDepth < depth
          break
        }
        const rail = []
        for (let level = 0; level < depth; level += 1) rail.push(lastAt[level] === true ? '  ' : '│ ')
        const branch = depth === 0 && rows.length === 1 ? '' : isLast ? '└─' : '├─'
        const status = STATUS[row.s] ?? STATUS.left
        lines.push({ s: row.s, c: row.c, d: depth, rail, branch, icon: status.icon })
        lastAt[depth] = isLast
      }
      return lines
    }

    /**
     * Render the completed-turn card.
     * @param {object} props - slot props.
     * @returns {object | null} the card, or null when this turn has no report.
     */
    function TurnReport(props) {
      const { turn, useProjection, t } = props
      // Keep the hook call unconditional: returning before it on a missing view
      // would change the hook count on the next render (React #310).
      let view
      try {
        view = useProjection('turnReport')
      } catch {
        view = undefined
      }
      // Explicit fold overrides per section. Absent keys fall back to the default
      // (finished sections folded, active ones open).
      const [overrides, setOverrides] = React.useState(() => new Map())
      const toggleSection = (index, open) => {
        setOverrides((current) => {
          const next = new Map(current)
          next.set(index, open)
          return next
        })
      }
      if (view === undefined || view === null || view.turns === undefined) return null
      if (turn === undefined || turn.end === undefined) return null
      const entry = view.turns[String(turn.turn)]
      if (entry === undefined || entry === null) return null

      const opts = view.opts ?? {}
      const todo = entry.todo
      if (todo === null && opts.showWithoutTasks !== true) return null

      // Decide the todo area up front: the header's plan-wide chips belong to the
      // whole-plan view only. In the default view the card reports what this turn
      // finished, and the live plan counts live in the built-in input-dock panel.
      const finished = Array.isArray(todo?.finished) ? todo.finished : []
      const todoView = opts.todoView ?? 'auto'
      const showsWholePlan = opts.showTree !== false
        && todo !== null && todo.rows.length > 0
        && (todoView === 'both' || todoView === 'tree')
      const showFinished = opts.showFinished !== false && finished.length > 0
        && (todoView === 'both' || todoView === 'auto')

      const label = typeof t === 'function' ? t : key => (copy.zh[key] ?? key)
      const head = []
      head.push(h('span', { key: 't', style: style.title }, '📊 ' + label('title')))
      head.push(h('span', { key: 'n', style: style.turnBadge }, fmt(label('turn'), { n: entry.n })))

      if (showsWholePlan) {
        const chips = []
        if (todo.done > 0) chips.push(h('span', { key: 'd' }, '✅ ' + todo.done))
        if (todo.doing > 0) chips.push(h('span', { key: 'g' }, '⏳ ' + todo.doing))
        if (todo.left > 0) chips.push(h('span', { key: 'l' }, '⬜ ' + todo.left))
        if (chips.length > 0) head.push(h('span', { key: 'c', style: style.chips }, chips))
      }

      // One line of execution facts: which model answered, how many times it was
      // asked, and what it cost. The built-in usage panel shows a turn total but
      // never the call count, and this line stays readable without opening anything.
      const llm = entry.llm
      let llmLine = null
      if (opts.showLlm !== false && llm !== null && llm !== undefined && (llm.calls ?? 0) > 0) {
        const parts = []
        const routes = Array.isArray(llm.models) && llm.models.length > 0 ? llm.models : []
        if (routes.length > 0) {
          parts.push(h('span', {
            key: 'm',
            style: style.llmModel,
            title: routes.join(', '),
          }, routes.map(route => String(route).split('/').pop()).join(' + ')))
        }
        parts.push(h('span', { key: 'c' }, fmt(label('llmCalls'), { n: llm.calls })))
        const usage = llm.usage ?? {}
        if ((usage.total ?? 0) > 0) {
          parts.push(h('span', { key: 't', title: tokenDetail(usage, label) }, tokenSummary(usage, label)))
        }
        llmLine = h('div', { key: 'llm', style: style.llmLine }, '⚙️ ', parts)
      }

      const rows = [
        [label('tools'), String(entry.tools ?? 0)],
      ]
      // A failure count of zero is good news and needs no row; showing "失败 0" on
      // every clean turn just makes the table longer without saying anything.
      if ((entry.failed ?? 0) > 0) rows.push([label('failed'), String(entry.failed)])
      if (opts.showFiles !== false) rows.push([label('files'), String((entry.files ?? []).length)])
      rows.push([label('ended'), String(entry.end ?? 'completed')])

      const table = h('table', { style: style.table, key: 'table' }, [
        h('thead', { key: 'h' }, h('tr', null, [
          h('th', { key: 'a', style: style.th }, label('metric')),
          h('th', { key: 'b', style: style.th }, label('value')),
        ])),
        h('tbody', { key: 'b' }, rows.map((row, index) => h('tr', { key: String(index) },
          h('td', { style: style.td }, row[0]),
          h('td', { style: style.td }, row[1])))),
      ])

      const blocks = []
      if (llmLine !== null) blocks.push(llmLine)
      blocks.push(table)

      if (opts.showFiles !== false && Array.isArray(entry.files) && entry.files.length > 0) {
        blocks.push(h('div', { key: 'files', style: style.files },
          h('span', { key: 'l' }, '📄 ' + label('filesLabel')),
          entry.files.map((file, index) => h('code', { key: String(index), style: style.file, title: file }, file))))
      }

      // The card reports what this turn FINISHED, never the current list.
      // The built-in input-dock panel already renders the live list and its
      // counts, so repeating it here would be pure duplication; "newly finished"
      // is the one todo fact that panel does not have.
      let finishedBox = null
      if (showFinished) {
        finishedBox = h('div', { key: 'finished', style: style.pendingBox },
          h('div', { key: 'h', style: style.sectionTitle },
            h('span', null, '📝 ' + label('finished')),
            h('span', { style: style.turnBadge }, fmt(label('finishedCount'), {
              n: finished.length + (todo.finishedMore ?? 0),
            }))),
          finished.map((row, index) => h('div', { key: String(index), style: style.pendingRow, 'data-finished': '1' },
            h('span', { key: 'i', style: style.pendingIcon }, '✅'),
            h('span', { key: 'c', style: style.pendingText }, row.c))),
          (todo.finishedMore ?? 0) > 0
            ? h('div', { key: 'm', style: style.more }, '… ' + fmt(label('more'), { n: todo.finishedMore }))
            : null)
        blocks.push(finishedBox)
      }

      // Assistant's own completion claims, quoted from its closing message.
      //
      // Why a separate block and not merged into "本轮完成": checkmarks come from
      // `todo_write`, which most turns never touch. Showing words alongside a list
      // without distinguishing their source would read as "the task list updated".
      // Labelled explicitly, they explain what happened on turns where the list is
      // silent, while making clear the list itself was not updated.
      if (opts.showStatusBar !== false && Array.isArray(entry.assistantReport) && entry.assistantReport.length > 0) {
        const claims = entry.assistantReport
        blocks.push(h('div', { key: 'assistant-report', style: style.selfReportBox, 'data-assistant-report': '1' },
          h('div', { key: 'h', style: style.selfReportTitle },
            h('span', null, '🗣 ' + label('assistantReport')),
            entry.plan === null || entry.plan.stale !== true
              ? null
              : h('span', { key: 'tag', style: style.selfReportTag }, label('assistantReportNotTodo'))),
          claims.map((text, index) => h('div', {
            key: String(index),
            style: style.selfReportRow,
            title: text,
          }, text))))
      }

      // The plan HUD: progress strip and the plan by section, each section foldable.
      // `entry.plan` is this turn's own list when it wrote one; otherwise the newest
      // list still in force, flagged `stale` so the HUD can say "this turn did not
      // update the plan" instead of silently repeating identical blocks.
      //
      // When the finished block already lists exactly the rows a finished section
      // would show, that section is redundant — the same five lines appeared twice
      // on every all-done turn. Such a section is passed to the HUD as
      // `suppressed`, which renders its heading and count but not its rows.
      const plan = entry.plan ?? null
      // Decisions the person stated this turn, quoted verbatim. This sits above the
      // plan because it explains WHY the plan may differ from the previous turn —
      // and it is the only block that survives a turn whose task list did not change.
      if (opts.showStatusBar !== false && Array.isArray(entry.decisions) && entry.decisions.length > 0) {
        blocks.push(h('div', { key: 'decisions', style: style.hud },
          h('div', { key: 'h', style: style.sbSectionTitle }, '💬 ' + label('sbDecisions')),
          entry.decisions.map((text, index) => h('div', {
            key: String(index),
            style: style.sbDecision,
            'data-decision': '1',
            title: text,
          }, '“' + text + '”'))))
      }
      // A cleared plan is news: say so, rather than falling silent. Silence here is
      // indistinguishable from "no plan ever existed", which is a different fact.
      if (opts.showStatusBar !== false && plan === null && entry.cleared === true) {
        blocks.push(h('div', { key: 'cleared', style: style.hud },
          h('div', { key: 'h', style: style.sbSectionTitle }, '📋 ' + label('sbPlan')),
          h('div', { key: 'c', style: style.sbCleared }, '🗑 ' + label('sbCleared'))))
      }
      if (opts.showStatusBar !== false && plan !== null && plan.total > 0) {
        const finishedKeys = new Set(finished.map(row => row.c))
        const sections = plan.groups.map((group) => {
          // Only a FULLY completed section can be covered by the finished block.
          // Testing coverage without the completeness condition suppressed a 0/1
          // pending section too, because its single row's text happened to match a
          // finished row from a DIFFERENT section with the same name. The section
          // kept its heading but lost its rows and its expander, so pending work
          // became invisible.
          const fullyDone = group.total > 0 && group.done === group.total
          const covered = finishedBox !== null
            && fullyDone
            && group.children.length === group.total
            && group.children.every(row => finishedKeys.has(row.c))
          return covered ? { ...group, suppressed: true } : group
        })
        blocks.push(planHud({ ...plan, groups: sections }, label, overrides, toggleSection))
      }

      if (showsWholePlan) {
        const lines = treeLines(todo.rows)
        const tree = [
          h('div', { key: 'h', style: style.sectionTitle },
            h('span', null, '📦 ' + label('tree')),
            h('span', { style: style.turnBadge }, fmt(label('treeSummary'), { done: todo.done, total: todo.total }))),
          h('div', { key: 'p', style: style.pre }, lines.map((line, index) => h('div', {
            key: String(index),
            style: style.treeRow,
            'data-depth': String(line.d),
          },
          line.rail.map((segment, level) => h('span', { key: 'r' + level, style: style.rail }, segment)),
          h('span', { style: style.branch }, line.branch),
          h('span', { style: style.treeText }, line.icon + ' ' + line.c)))),
        ]
        if (todo.more > 0) tree.push(h('div', { key: 'm', style: style.more }, '… ' + fmt(label('more'), { n: todo.more })))
        blocks.push(h('div', { key: 'tree' }, tree))
      }

      // Two different silences, and the reader needs to tell them apart:
      //   - this turn wrote no list, but the session has used one → nothing to add
      //   - the session has NEVER used a list → say so, or the empty card reads as
      //     "the plugin is broken" rather than "this conversation never planned"
      //
      // The test is "no plan block was rendered", not "the card has only one block":
      // a card that also lists touched files has two blocks and would otherwise stay
      // silent about why the plan area is missing.
      const renderedPlan = blocks.some(block => block?.props?.['data-plan'] !== undefined
        || block?.props?.['data-stale'] !== undefined)
      if (todo === null && plan === null && !renderedPlan) {
        blocks.push(h('div', {
          key: 'empty',
          style: style.emptyNote,
          'data-no-plan': entry.sessionHasPlan === true ? 'turn' : 'session',
        }, entry.sessionHasPlan === true ? label('empty') : label('emptySession')))
      }

      return h('section', {
        style: style.card,
        'data-turn-report': String(entry.n),
        'aria-label': label('title') + ' ' + fmt(label('turn'), { n: entry.n }),
      }, head, blocks)
    }

    /**
     * Game-style status bar under the composer: a plan progress strip that stays
     * put across turns, with one collapsible section per first-level task group.
     *
     * It shows a focused slice (what just finished, what is next), not the whole
     * list — the built-in panel above the composer already owns the full list.
     /**
     * Game-HUD plan strip rendered INSIDE the turn-end card.
     *
     * It sits with the card rather than pinned near the composer: the plan belongs
     * to the turn that just ended, and the conversation column is where a reader
     * looks for "what did that turn do". A plain function, not a component, so it
     * adds no hooks of its own — the card owns the fold state.
     * @param {object} plan - this turn's frozen plan snapshot.
     * @param {function} label - locale lookup.
     * @param {Map<number, boolean>} overrides - reader-opened/closed sections.
     * @param {function} toggle - record one section's explicit fold state.
     * @returns {object} the block.
     */
    function planHud(plan, label, overrides, toggle) {
      /**
       * Title of a plan section. A section the user named arrives as `t`; the
       * catch-all and the status buckets arrive as a locale key instead, so an
       * English UI does not show a Chinese section name.
       *
       * Defined inside `planHud` on purpose: it needs this call's `label`, which is
       * a parameter here. A previous revision defined it beside `planHud` and called
       * `label(...)` from there — an out-of-scope reference that threw
       * `ReferenceError: label is not defined` on every card whose plan had a
       * title-keyed section, i.e. the common case. Syntax checks and the fold test
       * both passed, because neither rendered this function.
       * @param {object} group - the section.
       * @returns {string} the title to render.
       */
      const groupTitle = (group) => {
        if (typeof group?.t === 'string' && group.t !== '') return group.t
        if (typeof group?.titleKey === 'string') return label(group.titleKey)
        return ''
      }
      const pct = plan.total > 0 ? Math.round((plan.done / plan.total) * 100) : 0
      const allDone = plan.left === 0 && plan.doing === 0
      const bar = h('div', { key: 'bar', style: style.hudBar },
        h('span', {
          key: 'p',
          // A 0% rail is just an empty grey strip, which reads as "broken" rather
          // than "nothing done yet"; a dashed outline says 0% on purpose.
          style: pct === 0
            ? { ...style.hudProgress, border: '1px dashed var(--dsw-alias-border-l3, #c9ccd1)' }
            : style.hudProgress,
        },
          h('span', {
            style: {
              ...style.hudProgressFill,
              width: pct + '%',
              background: allDone
                ? 'var(--dsw-alias-state-success-primary, #2f9e5e)'
                : 'var(--dsw-alias-state-business-primary, #3f6fd8)',
            },
          })),
        h('span', { key: 'n', style: style.hudCount }, fmt(label('hudTaskProgress'), { done: plan.done, total: plan.total })),
        // The three counters are a fixed HUD readout: a game bar does not hide the
        // "0" slots, and a missing group read as "the plugin lost my todo". They are
        // always present; a zero is dimmed rather than dropped.
        h('span', { key: 'd', style: plan.done > 0 ? style.hudChip : style.hudChipZero }, '✅ ' + plan.done),
        h('span', { key: 'g', style: plan.doing > 0 ? style.hudChip : style.hudChipZero }, '⏳ ' + plan.doing),
        h('span', { key: 'l', style: plan.left > 0 ? style.hudChip : style.hudChipZero }, '⬜ ' + plan.left),
        allDone ? h('span', { key: 'a', style: style.hudAllDone }, '✨ ' + label('sbAllDone')) : null)

      const parts = [bar]
      // No separate "next up" line: the in-progress section below already lists
      // that exact item, and repeating it three lines above said it twice. The next
      // item is only worth its own row when no in-progress section will show it —
      // i.e. when everything left is still just pending.
      const hasRunningSection = plan.groups.some(group => group.k === 'doing' && group.total > 0)
      if (!allDone && !hasRunningSection && plan.nextUp.length > 0) {
        parts.push(h('div', {
          key: 'next',
          style: style.hudNextRow,
          title: plan.nextUp.map(row => row.c).join('\n'),
        }, '⏭ ' + label('sbNext') + '：' + plan.nextUp[0].c))
      }

      const sections = plan.groups.map((group, index) => {

        // Finished work starts folded — it is already listed as "本轮完成" above.
        // Exception: when it is the ONLY non-empty section, folding it leaves the
        // card looking empty, so open it. Pending and in-progress always open.
        const populated = plan.groups.filter(candidate => candidate.empty !== true)
        const onlyGroup = populated.length === 1 && populated[0] === group
        // A section's default open state also respects an old carried plan: the
        // outer compact fold normally hides the whole old plan, and when a reader
        // opens it they get the sections in their own useful default order.
        const defaultOpen = group.startOpen !== false || onlyGroup
        // Key fold state by section key + title, never by array index: two
        // sections whose index shifts when a section is suppressed would otherwise
        // inherit each other's open/closed state.
        const sectionKey = String(group.k ?? index) + ':' + groupTitle(group)
        const isOpen = group.empty === true
          ? false
          : overrides.has(sectionKey) ? overrides.get(sectionKey) : defaultOpen

        // A section whose rows are already listed verbatim in the "本轮完成" block above
        // shows its heading and count only — no chevron, since there is nothing new to
        // reveal. This is what stops an all-done turn from printing the same five
        // lines twice.
        if (group.suppressed === true) {
          return h('div', {
            key: 'g' + index,
            style: style.sbGroupSuppressed,
            'data-group': group.k,
            'data-suppressed': '1',
            title: label('sbSeenAbove'),
          },
          h('span', { key: 'i' }, (STATUS[group.s] ?? STATUS.left).icon),
          h('span', { key: 't', style: style.sbGroupLabel }, groupTitle(group)),
          h('span', { key: 'n', style: style.sbGroupCount }, fmt(label('hudGroupProgress'), { done: group.done, total: group.total })),
          h('span', { key: 'h', style: style.sbSeenAbove }, label('sbSeenAbove')))
        }

        // An empty slot stays visible but goes flat: no chevron, no button, no
        // click target. It reports "0 here", not "you can open this".
        if (group.empty === true) {
          return h('div', {
            key: 'g' + index,
            style: style.sbGroupEmpty,
            'data-group': group.k,
            'data-empty': '1',
          },
          h('span', { key: 'i' }, (STATUS[group.s] ?? STATUS.left).icon),
          h('span', { key: 't', style: style.sbGroupLabelEmpty }, groupTitle(group)),
          h('span', { key: 'n', style: style.sbGroupCount }, '0'))
        }

        return h('div', { key: 'g' + index, 'data-group': group.k },
          h('button', {
            type: 'button',
            style: isOpen ? style.sbGroupTitleOpen : style.sbGroupTitle,
            'aria-expanded': isOpen ? 'true' : 'false',
            'data-toggle': group.k,
            onClick: () => { toggle(sectionKey, !isOpen) },
          },
          h('span', { key: 'c', style: style.sbChevron }, isOpen ? '▼' : '▶'),
          h('span', { key: 'i' }, (STATUS[group.s] ?? STATUS.left).icon),
          h('span', { key: 't', style: style.sbGroupLabel }, groupTitle(group)),
          h('span', { key: 'n', style: style.sbGroupCount }, fmt(label('hudGroupProgress'), { done: group.done, total: group.total }))),
          isOpen
            ? group.children.map((row, childIndex) => h('div', {
              key: String(childIndex),
              style: { ...style.sbRow, paddingLeft: 24 + (row.d ?? 0) * 12 },
              'data-child': group.k,
            },
            (STATUS[row.s] ?? STATUS.left).icon + ' ' + row.c))
            : null)
      })

      // Old carried plans collapse to a single clickable line by default.
      //
      // When ten turns in a row do not write `todo_write` — the normal case (93%
      // of turns write no list) — repeating a 15-row plan block on every card made
      // the whole card look stuck on a list from long ago. Collapsing keeps the age
      // and the headline count visible, and one click opens the sections.
      const compactKey = '__planCompact'
      const useCompact = plan.compact === true
        && overrides.get(compactKey) !== true

      parts.push(h('div', { key: 'groups', style: style.sbSection },
        h('div', { key: 'h', style: style.sbSectionTitle },
          // The outer fold button stays a button in BOTH states. A previous
          // version swapped it for plain text once expanded, so a user who opened
          // the old plan could never fold it away again.
          plan.compact === true
            ? h('button', {
              type: 'button',
              style: style.sbCompactToggleBtn,
              'aria-expanded': useCompact ? 'false' : 'true',
              onClick: () => toggle(compactKey, useCompact),
              'data-compact-toggle': useCompact ? 'closed' : 'open',
            }, (useCompact ? '▶ ' : '▼ ') + '📋 ' + label('sbPlan'))
            : h('span', null, '📋 ' + label('sbPlan')),
          plan.stale === true
            ? h('span', {
              key: 's',
              style: style.sbStale,
              title: label('sbStaleHint'),
            }, plan.sourceTurn === undefined || plan.sourceTurn === null
              ? label('sbStale')
              : fmt(label('sbStaleFrom'), { n: plan.sourceTurn }))
            : null,
          // Unsynced badge: the card sees real work (tool calls or the assistant's
          // own completion words) while the list itself did not move. Say so in an
          // amber pill rather than leaving the reader to wonder which is right.
          plan.unsynced === true
            ? h('span', { key: 'u', style: style.sbUnsynced, title: label('sbUnsyncedHint'), 'data-unsynced': '1' }, label('sbUnsynced'))
            : null,
          useCompact
            ? h('span', { key: 'cc', style: style.sbGroupCount }, fmt(label('hudGroupProgress'), { done: plan.done, total: plan.total }))
            : null),
        useCompact ? null : sections))
      if (plan.more > 0 && !useCompact) parts.push(h('div', { key: 'more', style: style.more }, '… ' + fmt(label('more'), { n: plan.more })))

      return h('div', {
        key: 'plan',
        style: plan.stale === true ? { ...style.hud, opacity: useCompact ? 0.85 : 0.92 } : style.hud,
        'data-stale': plan.stale === true ? '1' : undefined,
        'data-compact': useCompact ? '1' : undefined,
      }, parts)
    }

    /**
     * Register the card and its dictionaries.
     * @param {object} ctx - client context.
     * @returns {void}
     */
    function apply(ctx) {
      if (ctx.locale !== undefined) {
        ctx.effect(() => ctx.locale.register(NS, { zh: copy.zh, en: copy.en }), 'turn-report: dictionaries')
      }
      ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
        name: 'conversation.chat.turnTail',
        id: '@nethiel/dsh-turn-report',
        order: -10,
        locale: NS,
      }, TurnReport))
    }

    return { inject: ['slots', 'locale'], apply, TurnReport, planHud, treeLines }
  },
})

