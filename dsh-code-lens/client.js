window.__ModuleLoader__.load({
  id: 'dsh-code-lens',
  factory(require) {
    const React = require('react');
    const { useState, useId } = React;
    const h = React.createElement;

    /** Locale namespace for the layer's visible text. */
    const NS = 'code-lens';

    /**
     * Settings namespace: the settings service projects each mounted entry
     * under its loader entry id (dsh-settings `ns: entry.options.id`), which
     * is the cordis.patch.yml insert id — NOT the plugin's name export.
     */
    const SETTINGS_NS = 'dsh-code-lens';

    const zh = {
      'fold.expand': '展开全部（{lines} 行）',
      'fold.collapse': '收起',
      'linenumbers': '行号',
      'settings.threshold.title': '折叠阈值',
      'settings.threshold.desc': '超过该行数的已完结代码块收拢',
      'settings.threshold.option': '{lines} 行',
      'settings.gutter.title': '默认行号',
      'settings.gutter.desc': '展开长代码块时默认显示行号沟槽',
      'settings.excluded.title': '排除语言',
      'settings.excluded.desc': '这些语言的代码块永不折叠（逗号分隔）',
      'settings.excluded.placeholder': '如 ts, python',
    };
    const en = {
      'fold.expand': 'Expand all ({lines} lines)',
      'fold.collapse': 'Collapse',
      'linenumbers': 'Line numbers',
      'settings.threshold.title': 'Fold threshold',
      'settings.threshold.desc': 'Settled blocks beyond this line count fold',
      'settings.threshold.option': '{lines} lines',
      'settings.gutter.title': 'Line numbers by default',
      'settings.gutter.desc': 'Show the gutter when a folded block expands',
      'settings.excluded.title': 'Excluded languages',
      'settings.excluded.desc': 'Blocks in these languages never fold (comma-separated)',
      'settings.excluded.placeholder': 'e.g. ts, python',
    };

    /**
     * Fences whose rendered output is not plain code must never be wrapped:
     * `math` settles into a host-rendered formula, and `action-card` fences
     * render the host's interactive cards (P3: the dispatch key is the fence
     * language word, see ChatView's renderCode delegate). Diff rows carry
     * their own block-level layout, so they also get no line-number gutter.
     */
    const EXCLUDED_LANGS = new Set(['math', 'action-card']);
    const NO_GUTTER_LANGS = new Set(['diff', 'patch']);

    /** Settled blocks with more lines than this fold. */
    const DEFAULT_THRESHOLD_LINES = 40;

    /** Built-in defaults, used whenever the settings namespace is not served. */
    const DEFAULTS = { thresholdLines: DEFAULT_THRESHOLD_LINES, gutterDefault: false, excludedLangs: [] };

    /** A constant hook stand-in so the layer stays callable without the settings wiring. */
    const NO_SETTINGS_HOOK = (select) => select(undefined);

    /** Normalize one configForms snapshot into the decision config, defaults filling every gap. */
    function snapConfig(snap) {
      const value = snap !== undefined && snap !== null && snap.status === 'ready' ? snap.value : undefined;
      return {
        thresholdLines: typeof value?.thresholdLines === 'number' && value.thresholdLines > 0
          ? value.thresholdLines
          : DEFAULTS.thresholdLines,
        gutterDefault: value?.gutterDefault === true,
        excludedLangs: Array.isArray(value?.excludedLangs)
          ? value.excludedLangs.filter((item) => typeof item === 'string' && item !== '')
          : DEFAULTS.excludedLangs,
      };
    }

    /** Visible line count of one fence body. The slot contract strips the closing newline; trim defensively anyway. */
    function countLines(code) {
      if (typeof code !== 'string' || code === '') return 0;
      const body = code.endsWith('\n') ? code.slice(0, -1) : code;
      return body.split('\n').length;
    }

    /**
     * Resolve the meta chip text for one fence: a `title=...` word wins
     * (quotes stripped), otherwise the info string's remainder shows as-is.
     */
    function parseMeta(meta) {
      if (typeof meta !== 'string' || meta.trim() === '') return undefined;
      const match = /(?:^|\s)title\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+))/i.exec(meta);
      if (match) return match[1] ?? match[2] ?? match[3];
      return meta.trim();
    }

    /**
     * Pure enhancement decision for one fence. A streaming document never
     * folds (the block keeps growing); a non-code language never folds (the
     * host's math/action-card layers replace the body); everything else folds
     * once the document settles past the configured threshold. The meta chip
     * applies regardless of folding whenever the author wrote a meta string.
     */
    function planLens(fence, config = {}) {
      const { lang, code, streaming, meta } = fence ?? {};
      const threshold = typeof config.thresholdLines === 'number' && config.thresholdLines > 0
        ? config.thresholdLines
        : DEFAULTS.thresholdLines;
      const excluded = Array.isArray(config.excludedLangs) && config.excludedLangs.length > 0
        ? new Set(config.excludedLangs.map((item) => String(item).toLowerCase()))
        : EXCLUDED_LANGS;
      const lineCount = countLines(code);
      const language = typeof lang === 'string' && lang !== '' ? String(lang).toLowerCase() : undefined;
      const fold = streaming === true
        ? false
        : language !== undefined && !excluded.has(language) && lineCount > threshold;
      const gutter = language !== undefined
        && !NO_GUTTER_LANGS.has(language)
        && !excluded.has(language)
        && lineCount > 0;
      return { fold, lineCount, gutter, metaChip: parseMeta(meta) };
    }

    /**
     * Component-local styles; unmounting the wrapper removes them, and only
     * enhanced blocks carry them. Colors ride the host theme tokens; the fade
     * resolves to the host code-block background so the folded tail blends in.
     * The gutter rules mirror the host's `.numbered` CSS counter approach
     * (CodeBlock.module.css), scoped under our own wrapper class — the host
     * exposes `code > .line` in both its streaming and settled arms.
     */
    const STYLE = [
      '.cl-wrap { --cl-code-bg: var(--dsw-alias-markdown-code-block); position: relative; }',
      '.cl-meta { display: flex; align-items: baseline; gap: 6px; min-width: 0; margin-bottom: 4px; font-size: 11px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }',
      '.cl-meta-chip { font-family: var(--ds-font-family-code); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.cl-wrap[data-cl-folded] .cl-body { position: relative; max-height: 20.5lh; overflow: hidden; }',
      '.cl-wrap[data-cl-folded] .cl-body::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 4em; background: linear-gradient(to bottom, transparent, var(--cl-code-bg)); pointer-events: none; }',
      '.cl-actions { display: flex; align-items: center; gap: 8px; margin-top: 4px; }',
      '.cl-toggle { font: inherit; font-size: 12px; line-height: 1.4; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; padding: 2px 12px; cursor: pointer; }',
      '.cl-wrap[data-cl-folded] .cl-toggle { position: absolute; right: 12px; bottom: 10px; z-index: 2; color: var(--dsw-alias-label-primary); }',
      '.cl-actions .cl-toggle { position: static; }',
      '.cl-toggle[aria-pressed="true"] { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-brand-primary); }',
      '.cl-toggle:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l1); }',
      '.cl-toggle:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }',
      '.cl-linenum .cl-body :where(pre) code { display: block; counter-reset: source-line; }',
      '.cl-linenum .cl-body :where(pre) code > .line { position: relative; display: block; min-height: 1lh; padding-inline-start: calc(var(--cl-ln-width, 3ch) + 12px); counter-increment: source-line; white-space: var(--dsl-code-block-line-white-space, pre-wrap); }',
      '.cl-linenum .cl-body :where(pre) code > .line::before { content: counter(source-line); position: absolute; inset-inline-start: 0; width: var(--cl-ln-width, 3ch); text-align: end; color: var(--dsw-alias-label-tertiary); user-select: none; }',
      '.cl-pref-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 0; }',
      '.cl-pref-text { min-width: 0; }',
      '.cl-pref-title { font-weight: 600; }',
      '.cl-pref-desc { color: var(--dsw-alias-label-secondary); font-size: 12px; margin-top: 2px; }',
      '.cl-pref-select { font: inherit; font-size: 12px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; padding: 4px 8px; cursor: pointer; }',
      '.cl-pref-input { font: inherit; font-size: 12px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; padding: 4px 8px; width: 200px; }',
      '.cl-pref-input:focus { outline: none; border-color: var(--dsw-alias-brand-primary); }',
      '.cl-switch { flex: none; width: 38px; height: 22px; border-radius: 11px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); position: relative; cursor: pointer; padding: 0; }',
      '.cl-switch[aria-checked="true"] { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }',
      '.cl-switch-knob { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--dsw-alias-bg-base); transition: left .15s ease; }',
      '.cl-switch[aria-checked="true"] .cl-switch-knob { left: 18px; }',
    ].join('\n');

    /**
     * The lens layer around one Markdown fence. Zero-intrusion default: a
     * fence with nothing to show renders the host's block untouched — the
     * layer adds no DOM at all. Enhancements wrap the host block exactly
     * once inside their own containers; the content stays in the DOM
     * (findable, copyable) in every state. The settings hook arrives through
     * the slot's InjectFace; without the settings wiring the built-in
     * defaults apply.
     */
    function CodeLensLayer(props) {
      const { lang, code, streaming, children, t, useCodeLens } = props;
      const snap = (useCodeLens ?? NO_SETTINGS_HOOK)((snapshot) => snapshot);
      const cfg = snapConfig(snap);
      const [expanded, setExpanded] = useState(false);
      const [gutterOn, setGutterOn] = useState(() => cfg.gutterDefault === true);
      const bodyId = useId();
      const plan = planLens({ lang, code, streaming, meta: props.meta }, {
        thresholdLines: cfg.thresholdLines,
        excludedLangs: cfg.excludedLangs,
      });
      if (!plan.fold && plan.metaChip === undefined) return children ?? null;
      const folded = plan.fold && !expanded;
      const gutterActive = gutterOn && plan.gutter;
      if (gutterOn && !plan.gutter) setGutterOn(false);
      const label = typeof t === 'function'
        ? (folded ? t('fold.expand', { lines: plan.lineCount }) : t('fold.collapse'))
        : (folded ? `Expand all (${plan.lineCount} lines)` : 'Collapse');
      const gutterLabel = typeof t === 'function' ? t('linenumbers') : 'Line numbers';
      const wrapperProps = {
        className: 'cl-wrap' + (gutterActive ? ' cl-linenum' : ''),
        'data-cl-folded': folded || undefined,
        style: { '--cl-ln-width': `${Math.max(2, String(plan.lineCount).length)}ch` },
      };
      const children_ = [h('style', null, STYLE)];
      if (plan.metaChip !== undefined) {
        children_.push(h('div', { className: 'cl-meta' }, h('span', { className: 'cl-meta-chip' }, plan.metaChip)));
      }
      children_.push(h('div', { className: 'cl-body', id: bodyId }, children));
      if (!plan.fold) {
        // Meta-only block: no folding controls, nothing else to offer (the
        // line-number entry lives in the expanded block's action row).
      } else if (folded) {
        children_.push(h('button', {
          type: 'button',
          className: 'cl-toggle',
          'aria-expanded': false,
          'aria-controls': bodyId,
          onClick: () => setExpanded(true),
        }, label));
      } else {
        children_.push(h('div', { className: 'cl-actions' },
          h('button', {
            type: 'button',
            className: 'cl-toggle',
            'aria-pressed': gutterActive,
            onClick: () => setGutterOn((value) => !value),
          }, gutterLabel),
          h('button', {
            type: 'button',
            className: 'cl-toggle',
            'aria-expanded': true,
            'aria-controls': bodyId,
            onClick: () => setExpanded(false),
          }, label),
        ));
      }
      return h('div', wrapperProps, children_);
    }

    /** Two-column preference row shell shared by the three settings rows. */
    function prefRow(title, description, control) {
      return h('div', { className: 'cl-pref-row' },
        h('div', { className: 'cl-pref-text' },
          h('div', { className: 'cl-pref-title' }, title),
          h('div', { className: 'cl-pref-desc' }, description)),
        control);
    }

    /** Settings → General → Display: the fold threshold selector. */
    function ThresholdRow({ useCodeLens, setThreshold, t }) {
      const snap = (useCodeLens ?? NO_SETTINGS_HOOK)((snapshot) => snapshot);
      const cfg = snapConfig(snap);
      const options = [20, 40, 60, 80];
      return prefRow(
        t('settings.threshold.title'), t('settings.threshold.desc'),
        h('select', {
          className: 'cl-pref-select',
          value: String(options.includes(cfg.thresholdLines) ? cfg.thresholdLines : 40),
          onChange: (event) => setThreshold(Number(event.target.value)),
          'aria-label': t('settings.threshold.title'),
        }, options.map((lines) => h('option', { key: lines, value: String(lines) }, t('settings.threshold.option', { lines })))),
      );
    }

    /** Settings → General → Display: the default gutter switch. */
    function GutterDefaultRow({ useCodeLens, setGutterDefault, t }) {
      const snap = (useCodeLens ?? NO_SETTINGS_HOOK)((snapshot) => snapshot);
      const on = snapConfig(snap).gutterDefault;
      return prefRow(
        t('settings.gutter.title'), t('settings.gutter.desc'),
        h('button', {
          type: 'button', className: 'cl-switch', role: 'switch', 'aria-checked': on,
          'aria-label': t('settings.gutter.title'),
          onClick: () => setGutterDefault(!on),
        }, h('span', { className: 'cl-switch-knob' })),
      );
    }

    /** Settings → General → Display: the excluded-language input. */
    function ExcludedLangsRow({ useCodeLens, setExcludedLangs, t }) {
      const snap = (useCodeLens ?? NO_SETTINGS_HOOK)((snapshot) => snapshot);
      const langs = snapConfig(snap).excludedLangs;
      const [draft, setDraft] = useState(langs.join(', '));
      const commit = () => {
        const next = draft.split(/[,\s]+/).map((item) => item.trim().toLowerCase()).filter((item) => item !== '');
        if (JSON.stringify(next) !== JSON.stringify(langs)) setExcludedLangs(next);
      };
      return prefRow(
        t('settings.excluded.title'), t('settings.excluded.desc'),
        h('input', {
          className: 'cl-pref-input', value: draft, spellCheck: false,
          placeholder: t('settings.excluded.placeholder'),
          'aria-label': t('settings.excluded.title'),
          onChange: (event) => setDraft(event.target.value),
          onBlur: commit,
          onKeyDown: (event) => { if (event.key === 'Enter') commit(); },
        }),
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'code-lens: dictionaries');
        // Settings wiring through the module-level configForms inject (the
        // chat pattern). The rows exist only while the Host serves the
        // namespace; the fence layer always registers and falls back to the
        // built-in defaults when the mirror is not serving yet.
        const settingsWire = { form: undefined };
        const configForms = ctx.configForms;
        if (configForms !== undefined) {
          settingsWire.form = configForms.get(SETTINGS_NS);
          const form = settingsWire.form;
          const setField = (field) => (value) => { void form.set(field, value) };
          // The settings rows only exist while the Host serves the namespace.
          const disposers = [];
          configForms.whileServed([SETTINGS_NS], () => {
            disposers.push(ctx.slots.inject('settings.general.group.display.item', () => ctx.slots.register({
              name: 'settings.general.group.display.item', id: 'code-lens-threshold', order: 40, locale: NS,
              inject: () => ({ hooks: { codeLens: form }, setThreshold: setField('thresholdLines') }),
            }, ThresholdRow)));
            disposers.push(ctx.slots.inject('settings.general.group.display.item', () => ctx.slots.register({
              name: 'settings.general.group.display.item', id: 'code-lens-gutter', order: 41, locale: NS,
              inject: () => ({ hooks: { codeLens: form }, setGutterDefault: setField('gutterDefault') }),
            }, GutterDefaultRow)));
            disposers.push(ctx.slots.inject('settings.general.group.display.item', () => ctx.slots.register({
              name: 'settings.general.group.display.item', id: 'code-lens-excluded', order: 42, locale: NS,
              inject: () => ({ hooks: { codeLens: form }, setExcludedLangs: setField('excludedLangs') }),
            }, ExcludedLangsRow)));
            return () => disposers.forEach((dispose) => dispose());
          });
        }
        ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
          name: 'conversation.chat.markdown.fence',
          id: 'dsh-code-lens/wrap',
          order: -10,
          locale: NS,
          inject: () => (settingsWire.form === undefined
            ? undefined
            : { hooks: { codeLens: settingsWire.form } }),
        }, CodeLensLayer));
      },
      /** Harness-only exports: the smoke suite pins the decision matrix and constants. The loader reads only inject/apply. */
      __test: {
        planLens,
        countLines,
        parseMeta,
        snapConfig,
        EXCLUDED_LANGS: [...EXCLUDED_LANGS],
        NO_GUTTER_LANGS: [...NO_GUTTER_LANGS],
        DEFAULT_THRESHOLD_LINES,
      },
    };
  },
});
