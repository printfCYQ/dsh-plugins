window.__ModuleLoader__.load({
  id: 'dsh-code-lens',
  factory(require) {
    const React = require('react');
    const { useState, useId } = React;
    const h = React.createElement;

    /** Locale namespace for the layer's visible text. */
    const NS = 'code-lens';

    const zh = {
      'fold.expand': '展开全部（{lines} 行）',
      'fold.collapse': '收起',
      'linenumbers': '行号',
    };
    const en = {
      'fold.expand': 'Expand all ({lines} lines)',
      'fold.collapse': 'Collapse',
      'linenumbers': 'Line numbers',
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

    /** Visible line count of one fence body. The slot contract strips the closing newline; trim defensively anyway. */
    function countLines(code) {
      if (typeof code !== 'string' || code === '') return 0;
      const body = code.endsWith('\n') ? code.slice(0, -1) : code;
      return body.split('\n').length;
    }

    /**
     * Resolve the meta chip text for one fence: a `title=...` word wins
     * (quotes stripped), otherwise the info string's remainder shows as-is.
     * @param {string | undefined} meta - the fence meta, as the author wrote it.
     * @returns {string | undefined} the chip text, or undefined for no meta.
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
     * once the document settles past the threshold. The meta chip applies
     * regardless of folding whenever the author wrote a meta string.
     * @param {{ lang?: string, code?: string, streaming?: boolean, meta?: string }} fence - the slot's owner props.
     * @param {{ thresholdLines?: number, excludedLangs?: string[] }} [config] - smoke and future-config overrides.
     * @returns {{ fold: boolean, lineCount: number, gutter: boolean, metaChip: string | undefined }}
     */
    function planLens(fence, config = {}) {
      const { lang, code, streaming, meta } = fence ?? {};
      const threshold = typeof config.thresholdLines === 'number' && config.thresholdLines > 0
        ? config.thresholdLines
        : DEFAULT_THRESHOLD_LINES;
      const excluded = Array.isArray(config.excludedLangs) && config.excludedLangs.length > 0
        ? new Set(config.excludedLangs)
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
    ].join('\n');

    /**
     * The lens layer around one Markdown fence. Zero-intrusion default: a
     * fence with nothing to show renders the host's block untouched — the
     * layer adds no DOM at all. Enhancements wrap the host block exactly
     * once inside their own containers; the content stays in the DOM
     * (findable, copyable) in every state.
     */
    function CodeLensLayer(props) {
      const { lang, code, streaming, children, t } = props;
      const [expanded, setExpanded] = useState(false);
      const [gutterOn, setGutterOn] = useState(false);
      const bodyId = useId();
      const plan = planLens(props);
      if (!plan.fold && plan.metaChip === undefined) return children ?? null;
      const folded = plan.fold && !expanded;
      const label = typeof t === 'function'
        ? (folded ? t('fold.expand', { lines: plan.lineCount }) : t('fold.collapse'))
        : (folded ? `Expand all (${plan.lineCount} lines)` : 'Collapse');
      const gutterLabel = typeof t === 'function' ? t('linenumbers') : 'Line numbers';
      const wrapperProps = {
        className: 'cl-wrap' + (gutterOn && plan.gutter ? ' cl-linenum' : ''),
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
            'aria-pressed': gutterOn,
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

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'code-lens: dictionaries');
        ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
          name: 'conversation.chat.markdown.fence',
          id: 'dsh-code-lens/wrap',
          order: -10,
          locale: NS,
        }, CodeLensLayer));
      },
      /** Harness-only exports: the smoke suite pins the decision matrix and constants. The loader reads only inject/apply. */
      __test: {
        planLens,
        countLines,
        parseMeta,
        EXCLUDED_LANGS: [...EXCLUDED_LANGS],
        NO_GUTTER_LANGS: [...NO_GUTTER_LANGS],
        DEFAULT_THRESHOLD_LINES,
      },
    };
  },
});
