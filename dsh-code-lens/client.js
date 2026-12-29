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
    };
    const en = {
      'fold.expand': 'Expand all ({lines} lines)',
      'fold.collapse': 'Collapse',
    };

    /**
     * Fences whose rendered output is not plain code must never be wrapped:
     * `math` settles into a host-rendered formula, and `action-card` fences
     * render the host's interactive cards (P3: the dispatch key is the fence
     * language word, see ChatView's renderCode delegate).
     */
    const EXCLUDED_LANGS = new Set(['math', 'action-card']);

    /** Settled blocks with more lines than this fold. */
    const DEFAULT_THRESHOLD_LINES = 40;

    /** Visible line count of one fence body. The slot contract strips the closing newline; trim defensively anyway. */
    function countLines(code) {
      if (typeof code !== 'string' || code === '') return 0;
      const body = code.endsWith('\n') ? code.slice(0, -1) : code;
      return body.split('\n').length;
    }

    /**
     * Pure folding decision for one fence. A streaming document never folds
     * (the block keeps growing); a non-code language never folds (the host's
     * math/action-card layers replace the body); everything else folds once
     * the document settles past the threshold.
     * @param {{ lang?: string, code?: string, streaming?: boolean }} fence - the slot's owner props.
     * @param {{ thresholdLines?: number, excludedLangs?: string[] }} [config] - smoke and future-config overrides.
     * @returns {{ fold: boolean, lineCount: number }}
     */
    function planLens(fence, config = {}) {
      const { lang, code, streaming } = fence ?? {};
      const threshold = typeof config.thresholdLines === 'number' && config.thresholdLines > 0
        ? config.thresholdLines
        : DEFAULT_THRESHOLD_LINES;
      const excluded = Array.isArray(config.excludedLangs) && config.excludedLangs.length > 0
        ? new Set(config.excludedLangs)
        : EXCLUDED_LANGS;
      const lineCount = countLines(code);
      const fold = streaming === true
        ? false
        : typeof lang === 'string' && lang !== ''
          && !excluded.has(String(lang).toLowerCase())
          && lineCount > threshold;
      return { fold, lineCount };
    }

    /**
     * Component-local styles; unmounting the wrapper removes them, and only
     * foldable blocks carry them. Colors ride the host theme tokens; the fade
     * resolves to the host code-block background so the folded tail blends in.
     */
    const STYLE = [
      '.cl-wrap { --cl-code-bg: var(--dsw-alias-markdown-code-block); position: relative; }',
      '.cl-wrap[data-cl-folded] .cl-body { position: relative; max-height: 20.5lh; overflow: hidden; }',
      '.cl-wrap[data-cl-folded] .cl-body::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 4em; background: linear-gradient(to bottom, transparent, var(--cl-code-bg)); pointer-events: none; }',
      '.cl-toggle { font: inherit; font-size: 12px; line-height: 1.4; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; padding: 2px 12px; cursor: pointer; }',
      '.cl-wrap[data-cl-folded] .cl-toggle { position: absolute; right: 12px; bottom: 10px; z-index: 2; color: var(--dsw-alias-label-primary); }',
      '.cl-wrap:not([data-cl-folded]) .cl-toggle { display: inline-block; margin-top: 2px; }',
      '.cl-toggle:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l1); }',
      '.cl-toggle:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }',
    ].join('\n');

    /**
     * The lens layer around one Markdown fence. Zero-intrusion default: a
     * fence the lens does not fold renders the host's block untouched — the
     * layer adds no DOM at all. A foldable block wraps the host block in a
     * clip container with a gradient fade and an expand/collapse pill; the
     * content stays in the DOM (findable, copyable) and the host's block
     * renders exactly once inside it.
     */
    function CodeLensLayer(props) {
      const { lang, code, streaming, children, t } = props;
      const [expanded, setExpanded] = useState(false);
      const bodyId = useId();
      const plan = planLens({ lang, code, streaming });
      if (!plan.fold) return children ?? null;
      const folded = !expanded;
      const label = typeof t === 'function'
        ? (folded ? t('fold.expand', { lines: plan.lineCount }) : t('fold.collapse'))
        : (folded ? `Expand all (${plan.lineCount} lines)` : 'Collapse');
      return h('div', { className: 'cl-wrap', 'data-cl-folded': folded || undefined },
        h('style', null, STYLE),
        h('div', { className: 'cl-body', id: bodyId }, children),
        h('button', {
          type: 'button',
          className: 'cl-toggle',
          'aria-expanded': !folded,
          'aria-controls': bodyId,
          onClick: () => setExpanded((value) => !value),
        }, label),
      );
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
        EXCLUDED_LANGS: [...EXCLUDED_LANGS],
        DEFAULT_THRESHOLD_LINES,
      },
    };
  },
});
