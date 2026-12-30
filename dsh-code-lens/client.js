window.__ModuleLoader__.load({
  id: 'dsh-code-lens',
  factory(require) {
    const React = require('react');
    const { useState, useId, useEffect, useRef, useLayoutEffect, useSyncExternalStore } = React;
    const h = React.createElement;

    /** Locale namespace for the layer's visible text. */
    const NS = 'code-lens';

    const zh = {
      'fold.expand': '展开全部（{lines} 行）',
      'fold.collapse': '收起',
      'linenumbers': '行号',
      'fullscreen': '全屏',
      'fullscreen.close': '关闭',
      'fullscreen.copy': '复制',
      'fullscreen.copied': '已复制',
      'copyFence': '复制为代码块',
      'copyFence.copied': '已复制',
      'settings.unavailable': '设置服务不可达，请改在 profile patch 中编辑。',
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
      'fullscreen': 'Fullscreen',
      'fullscreen.close': 'Close',
      'fullscreen.copy': 'Copy',
      'fullscreen.copied': 'Copied',
      'copyFence': 'Copy as code block',
      'copyFence.copied': 'Copied',
      'settings.unavailable': 'The settings service is not reachable; edit the profile patch instead.',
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

    /** Built-in defaults, used whenever the settings route is unreachable. */
    const DEFAULTS = { thresholdLines: DEFAULT_THRESHOLD_LINES, gutterDefault: false, excludedLangs: [] };

    /** Nearest scrollable ancestor, for keeping the viewport anchored across layout changes. */
    function findScrollParent(el) {
      let node = el && el.parentElement;
      while (node) {
        if (typeof getComputedStyle === 'function') {
          const overflowY = getComputedStyle(node).overflowY;
          if ((overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') && node.scrollHeight > node.clientHeight) {
            return node;
          }
        }
        node = node.parentElement;
      }
      return typeof document !== 'undefined' && document.scrollingElement ? document.scrollingElement : null;
    }

    /**
     * Prefix-safe route URL: resolves against the page's own directory so a
     * reverse-proxy deployment keeps the request under its prefix, and rides
     * the paired-remote channel prefix when this page carries one.
     */
    function routeUrl(path) {
      const prefix = globalThis.__DSH_REMOTE_CHANNEL_BOOT__ !== undefined ? 'remote/' : '';
      return new URL(prefix + path.replace(/^\/+/, ''), new URL('.', document.baseURI));
    }

    /** Module-level settings snapshot shared by the lens layer and the settings rows. */
    const settingsStore = {
      snapshot: { status: 'loading', value: undefined, revision: undefined, writable: false },
      listeners: new Set(),
      update(next) {
        settingsStore.snapshot = next;
        for (const listener of settingsStore.listeners) listener();
      },
      subscribe(listener) {
        settingsStore.listeners.add(listener);
        return () => settingsStore.listeners.delete(listener);
      },
      getSnapshot() { return settingsStore.snapshot; },
    };

    /** Load the settings view through the plugin's own authenticated route. */
    async function loadSettings() {
      try {
        const response = await fetch(routeUrl('code-lens/api/settings'));
        const body = await response.json();
        if (!response.ok || body.ok === false) throw new Error(body?.error?.message ?? `HTTP ${response.status}`);
        settingsStore.update({
          status: 'ready',
          value: body.view.value ?? {},
          revision: body.view.revision,
          writable: body.view.writable !== false,
        });
      } catch (_unreachable) {
        settingsStore.update({ status: 'unavailable', value: undefined, revision: undefined, writable: false });
      }
    }

    /** Save one field patch through the plugin's own authenticated route. */
    async function saveSetting(field, value, expectedRevision) {
      try {
        const response = await fetch(routeUrl('code-lens/api/settings'), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ patch: { [field]: value }, expectedRevision }),
        });
        const body = await response.json();
        if (!response.ok || body.ok === false) throw new Error(body?.error?.message ?? `HTTP ${response.status}`);
        settingsStore.update({
          status: 'ready',
          value: body.view.value ?? {},
          revision: body.view.revision,
          writable: true,
        });
        return true;
      } catch (_failed) {
        void loadSettings();
        return false;
      }
    }

    /** Fullscreen viewer store: null = closed, otherwise { lang, code }. */
    const fullscreenStore = {
      snapshot: null,
      listeners: new Set(),
      open(lang, code) {
        fullscreenStore.snapshot = { lang: typeof lang === 'string' ? lang : '', code: typeof code === 'string' ? code : '' };
        for (const listener of fullscreenStore.listeners) listener();
      },
      close() {
        fullscreenStore.snapshot = null;
        for (const listener of fullscreenStore.listeners) listener();
      },
      subscribe(listener) {
        fullscreenStore.listeners.add(listener);
        return () => fullscreenStore.listeners.delete(listener);
      },
      getSnapshot() { return fullscreenStore.snapshot; },
    };

    /**
     * Per-page expanded memory for folding (V4c): the conversation
     * virtualizes, so a scrolled-away fence remounts and would otherwise
     * collapse again. Content-hash keyed, capped, in-memory only.
     */
    const expandedMemory = new Map();
    const EXPANDED_MEMORY_CAP = 200;

    /** Stable-enough key for one fence: language, line count, and the body head. */
    function fenceKey(lang, code) {
      return `${typeof lang === 'string' ? lang : ''}:${countLines(code)}:${typeof code === 'string' ? code.slice(0, 40) : ''}`;
    }

    /** Record one fence's expanded choice; the oldest entry falls off the cap. */
    function rememberExpanded(key, expanded) {
      if (expanded) expandedMemory.set(key, true);
      else expandedMemory.delete(key);
      if (expandedMemory.size > EXPANDED_MEMORY_CAP) {
        const oldest = expandedMemory.keys().next().value;
        if (oldest !== undefined) expandedMemory.delete(oldest);
      }
    }

    /** Normalize one settings snapshot into the decision config, defaults filling every gap. */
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
     * exposes `code > .line` in both its streaming and settled arms. The
     * fullscreen viewer opts back into pointer events (the overlay layer is
     * click-through) and mirrors the host Modal behavior: Escape closes.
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
      '.cl-pref-note { color: var(--dsw-alias-label-secondary); font-size: 12px; margin-top: 8px; }',
      '.cl-selection-btn { font: inherit; font-size: 12px; color: var(--dsw-alias-label-secondary); background: none; border: none; padding: 4px 8px; cursor: pointer; white-space: nowrap; }',
      '.cl-selection-btn:hover { color: var(--dsw-alias-label-primary); }',
      '.cl-fs-backdrop { position: fixed; inset: 0; z-index: 50; background: color-mix(in srgb, var(--dsw-alias-bg-base) 72%, transparent); pointer-events: auto; display: flex; align-items: center; justify-content: center; padding: 24px; }',
      '.cl-fs-card { display: flex; flex-direction: column; width: min(1100px, 92vw); max-height: 88vh; background: var(--dsw-alias-markdown-code-block); border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg, 12px); overflow: hidden; }',
      '.cl-fs-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 9px 14px; background: var(--dsw-alias-markdown-code-block-banner); font-size: 11px; line-height: 18px; -webkit-user-select: none; user-select: none; }',
      '.cl-fs-lang { font-family: var(--ds-font-family-code); color: var(--dsw-alias-label-primary); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.cl-fs-actions { display: flex; gap: 8px; flex: none; }',
      '.cl-fs-body { flex: 1 1 auto; overflow: auto; padding: 16px; }',
      '.cl-fs-body pre { margin: 0; font: var(--dsw-font-markdown-code-block); color: var(--dsw-alias-label-primary); white-space: pre; }',
    ].join('\n');

    /**
     * Styles carried by the settings rows themselves: the rows must look
     * right on ANY surface at ANY time — including before the conversation
     * has rendered an enhanced fence (the lens layer's own <style> only
     * exists while one does).
     */
    const ROWS_STYLE = [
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
      '.cl-pref-note { color: var(--dsw-alias-label-secondary); font-size: 12px; margin-top: 8px; }',
    ].join('\n');

    /** Styles for the fullscreen viewer, carried by the viewer itself. */
    const FS_STYLE = [
      '.cl-fs-backdrop { position: fixed; inset: 0; z-index: 50; background: color-mix(in srgb, var(--dsw-alias-bg-base) 72%, transparent); pointer-events: auto; display: flex; align-items: center; justify-content: center; padding: 24px; }',
      '.cl-fs-card { display: flex; flex-direction: column; width: min(1100px, 92vw); max-height: 88vh; background: var(--dsw-alias-markdown-code-block); border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg, 12px); overflow: hidden; }',
      '.cl-fs-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 9px 14px; background: var(--dsw-alias-markdown-code-block-banner); font-size: 11px; line-height: 18px; -webkit-user-select: none; user-select: none; }',
      '.cl-fs-lang { font-family: var(--ds-font-family-code); color: var(--dsw-alias-label-primary); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.cl-fs-actions { display: flex; gap: 8px; flex: none; }',
      '.cl-fs-body { flex: 1 1 auto; overflow: auto; padding: 16px; }',
      '.cl-fs-body pre { margin: 0; font: var(--dsw-font-markdown-code-block); color: var(--dsw-alias-label-primary); white-space: pre; }',
    ].join('\n');

    /** Inline styles for the selection-pill button: it renders inside the host's pill, where no plugin stylesheet is guaranteed. */
    const SELECTION_BTN_STYLE = {
      display: 'inline-block',
      font: 'inherit',
      fontSize: '12px',
      color: 'var(--dsw-alias-label-secondary)',
      background: 'none',
      border: 'none',
      padding: '4px 8px',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
    };

    /**
     * The lens layer around one Markdown fence. Zero-intrusion default: a
     * fence with nothing to show renders the host's block untouched — the
     * layer adds no DOM at all. Enhancements wrap the host block exactly
     * once inside their own containers; the content stays in the DOM
     * (findable, copyable) in every state. Settings ride the shared snapshot
     * store; an unreachable route falls back to the built-in defaults.
     * Expansion choices persist across virtualized remounts through the
     * per-page memory map (V4c).
     */
    function CodeLensLayer(props) {
      const { lang, code, streaming, children, t } = props;
      const snap = useSyncExternalStore(settingsStore.subscribe, settingsStore.getSnapshot);
      const cfg = snapConfig(snap);
      const wrapRef = useRef(null);
      const pendingAnchor = useRef(null);
      /** Remember where the wrapper sits in the viewport so the toggle can restore it after the layout change. */
      const captureAnchor = () => {
        const el = wrapRef.current;
        if (!el || typeof el.getBoundingClientRect !== 'function') return;
        const scroller = findScrollParent(el);
        if (!scroller || typeof scroller.scrollTop !== 'number') return;
        pendingAnchor.current = { scroller, top: el.getBoundingClientRect().top };
      };
      // After a toggle's DOM settles, shift the scroll container so the wrapper
      // keeps its viewport position (expand/collapse/gutter all change height).
      useLayoutEffect(() => {
        const anchor = pendingAnchor.current;
        if (!anchor || !wrapRef.current || typeof wrapRef.current.getBoundingClientRect !== 'function') return;
        pendingAnchor.current = null;
        const delta = wrapRef.current.getBoundingClientRect().top - anchor.top;
        if (delta !== 0) anchor.scroller.scrollTop += delta;
      });
      const key = fenceKey(lang, code);
      const [expanded, setExpanded] = useState(() => expandedMemory.get(key) === true);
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
      const toggleExpanded = () => {
        captureAnchor();
        setExpanded((value) => {
          rememberExpanded(key, !value);
          return !value;
        });
      };
      const label = typeof t === 'function'
        ? (folded ? t('fold.expand', { lines: plan.lineCount }) : t('fold.collapse'))
        : (folded ? `Expand all (${plan.lineCount} lines)` : 'Collapse');
      const gutterLabel = typeof t === 'function' ? t('linenumbers') : 'Line numbers';
      const fullscreenLabel = typeof t === 'function' ? t('fullscreen') : 'Fullscreen';
      const wrapperProps = {
        ref: wrapRef,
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
        // line-number and fullscreen entries live in the expanded action row).
      } else if (folded) {
        children_.push(h('button', {
          type: 'button',
          className: 'cl-toggle',
          'aria-expanded': false,
          'aria-controls': bodyId,
          onClick: toggleExpanded,
        }, label));
      } else {
        children_.push(h('div', { className: 'cl-actions' },
          h('button', {
            type: 'button',
            className: 'cl-toggle',
            'aria-pressed': gutterActive,
            onClick: () => {
              captureAnchor();
              setGutterOn((value) => !value);
            },
          }, gutterLabel),
          h('button', {
            type: 'button',
            className: 'cl-toggle',
            onClick: () => fullscreenStore.open(lang, code),
          }, fullscreenLabel),
          h('button', {
            type: 'button',
            className: 'cl-toggle',
            'aria-expanded': true,
            'aria-controls': bodyId,
            onClick: toggleExpanded,
          }, label),
        ));
      }
      return h('div', wrapperProps, children_);
    }

    /**
     * V4a: the selection pill's "copy as code block" action. The pill hosts
     * Quote plus these secondary actions; consuming the selection clears it
     * and dismisses the surface.
     */
    function CopySelectionAsFence({ readText, clearSelection, dismiss, t }) {
      const [copied, setCopied] = useState(false);
      const onCopy = () => {
        const text = typeof readText === 'function' ? readText() : null;
        if (text === null || text === '') return;
        const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
        if (clip === undefined) return;
        void clip.writeText(`\`\`\`markdown\n${text}\n\`\`\``).then(() => {
          setCopied(true);
          setTimeout(() => {
            setCopied(false);
            if (typeof clearSelection === 'function') clearSelection();
            if (typeof dismiss === 'function') dismiss();
          }, 350);
        });
      };
      return h('button', {
        type: 'button',
        className: 'cl-selection-btn',
        style: SELECTION_BTN_STYLE,
        'data-action-ongoing': copied || undefined,
        'aria-label': typeof t === 'function' ? t('copyFence') : 'Copy as code block',
        onClick: onCopy,
      }, copied
        ? (typeof t === 'function' ? t('copyFence.copied') : 'Copied')
        : (typeof t === 'function' ? t('copyFence') : 'Copy as code block'));
    }

    /**
     * V4b: the frame-wide fullscreen viewer. The overlay layer is
     * click-through, so the backdrop opts back into pointer events; the card
     * shows the fence body in plain monospace with copy and close, and
     * Escape closes (the host Modal behavior).
     */
    function FullscreenViewer({ t }) {
      const snap = useSyncExternalStore(fullscreenStore.subscribe, fullscreenStore.getSnapshot);
      const [copied, setCopied] = useState(false);
      useEffect(() => {
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined;
        const onKey = (event) => {
          if (event.key === 'Escape' && fullscreenStore.getSnapshot() !== null) fullscreenStore.close();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, []);
      if (snap === null || snap === undefined) return null;
      const label = typeof t === 'function' ? t('fullscreen.close') : 'Close';
      const copyLabel = typeof t === 'function' ? t('fullscreen.copy') : 'Copy';
      const onCopy = () => {
        const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
        if (clip === undefined) return;
        void clip.writeText(snap.code).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1000);
        });
      };
      return h('div', {
        className: 'cl-fs-backdrop',
        role: 'dialog',
        'aria-label': typeof t === 'function' ? t('fullscreen') : 'Fullscreen',
        onClick: () => fullscreenStore.close(),
      },
      h('style', null, FS_STYLE),
      h('div', { className: 'cl-fs-card', onClick: (event) => event.stopPropagation() },
        h('div', { className: 'cl-fs-head' },
          h('div', { className: 'cl-fs-lang' }, snap.lang),
          h('div', { className: 'cl-fs-actions' },
            h('button', { type: 'button', className: 'cl-toggle', onClick: onCopy }, copied ? (typeof t === 'function' ? t('fullscreen.copied') : 'Copied') : copyLabel),
            h('button', { type: 'button', className: 'cl-toggle', onClick: () => fullscreenStore.close() }, label))),
        h('div', { className: 'cl-fs-body' }, h('pre', null, snap.code))));
    }

    /** Two-column preference row shell shared by the three settings rows. */
    function prefRow(title, description, control) {
      return h('div', { className: 'cl-pref-row' },
        h('style', null, ROWS_STYLE),
        h('div', { className: 'cl-pref-text' },
          h('div', { className: 'cl-pref-title' }, title),
          h('div', { className: 'cl-pref-desc' }, description)),
        control);
    }

    /** Settings → General → Display: the fold threshold selector. */
    function ThresholdRow({ t }) {
      const snap = useSyncExternalStore(settingsStore.subscribe, settingsStore.getSnapshot);
      const cfg = snapConfig(snap);
      const options = [20, 40, 60, 80];
      return prefRow(
        t('settings.threshold.title'), t('settings.threshold.desc'),
        h('select', {
          className: 'cl-pref-select',
          value: String(options.includes(cfg.thresholdLines) ? cfg.thresholdLines : 40),
          disabled: snap.writable !== true,
          onChange: (event) => { void saveSetting('thresholdLines', Number(event.target.value), snap.revision) },
          'aria-label': t('settings.threshold.title'),
        }, options.map((count) => h('option', { key: count, value: String(count) }, t('settings.threshold.option', { lines: count })))),
      );
    }

    /** Settings → General → Display: the default gutter switch. */
    function GutterDefaultRow({ t }) {
      const snap = useSyncExternalStore(settingsStore.subscribe, settingsStore.getSnapshot);
      const on = snapConfig(snap).gutterDefault;
      return prefRow(
        t('settings.gutter.title'), t('settings.gutter.desc'),
        h('button', {
          type: 'button', className: 'cl-switch', role: 'switch', 'aria-checked': on,
          'aria-label': t('settings.gutter.title'), disabled: snap.writable !== true,
          onClick: () => { void saveSetting('gutterDefault', !on, snap.revision) },
        }, h('span', { className: 'cl-switch-knob' })),
      );
    }

    /** Settings → General → Display: the excluded-language input. */
    function ExcludedLangsRow({ t }) {
      const snap = useSyncExternalStore(settingsStore.subscribe, settingsStore.getSnapshot);
      const langs = snapConfig(snap).excludedLangs;
      const [draft, setDraft] = useState(undefined);
      const text = draft ?? langs.join(', ');
      const commit = () => {
        const next = text.split(/[,\s]+/).map((item) => item.trim().toLowerCase()).filter((item) => item !== '');
        setDraft(undefined);
        if (JSON.stringify(next) !== JSON.stringify(langs)) void saveSetting('excludedLangs', next, snap.revision);
      };
      return prefRow(
        t('settings.excluded.title'), t('settings.excluded.desc'),
        h('input', {
          className: 'cl-pref-input', value: text, spellCheck: false,
          placeholder: t('settings.excluded.placeholder'), disabled: snap.writable !== true,
          'aria-label': t('settings.excluded.title'),
          onChange: (event) => setDraft(event.target.value),
          onBlur: commit,
          onKeyDown: (event) => { if (event.key === 'Enter') commit(); },
        }),
      );
    }

    /** Status note under the three rows, mirroring the firewall settings page. */
    function SettingsStatusRow({ t }) {
      const snap = useSyncExternalStore(settingsStore.subscribe, settingsStore.getSnapshot);
      if (snap.status === 'ready') return null;
      const text = snap.status === 'unavailable' ? t('settings.unavailable') : '';
      if (text === '') return null;
      return h('div', { className: 'cl-pref-note' }, h('style', null, ROWS_STYLE), text);
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'code-lens: dictionaries');
        void loadSettings();
        ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
          name: 'conversation.chat.markdown.fence',
          id: 'dsh-code-lens/wrap',
          order: -10,
          locale: NS,
        }, CodeLensLayer));
        ctx.slots.inject('conversation.chat.selection-actions', () => ctx.slots.register({
          name: 'conversation.chat.selection-actions', id: 'code-lens-copy-fence', order: 20, locale: NS,
        }, CopySelectionAsFence));
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay', id: 'dsh-code-lens:fullscreen', order: 90, locale: NS,
        }, FullscreenViewer));
        ctx.slots.inject('settings.general.group.display.item', () => ctx.slots.register({
          name: 'settings.general.group.display.item', id: 'code-lens-threshold', order: 40, locale: NS,
        }, ThresholdRow));
        ctx.slots.inject('settings.general.group.display.item', () => ctx.slots.register({
          name: 'settings.general.group.display.item', id: 'code-lens-gutter', order: 41, locale: NS,
        }, GutterDefaultRow));
        ctx.slots.inject('settings.general.group.display.item', () => ctx.slots.register({
          name: 'settings.general.group.display.item', id: 'code-lens-excluded', order: 42, locale: NS,
        }, ExcludedLangsRow));
        ctx.slots.inject('settings.general.group.display.item', () => ctx.slots.register({
          name: 'settings.general.group.display.item', id: 'code-lens-status', order: 43, locale: NS,
        }, SettingsStatusRow));
      },
      /** Harness-only exports: the smoke suite pins the decisions, stores, and memory. The loader reads only inject/apply. */
      __test: {
        planLens,
        countLines,
        parseMeta,
        snapConfig,
        settingsStore,
        fullscreenStore,
        loadSettings,
        saveSetting,
        fenceKey,
        rememberExpanded,
        expandedMemory,
        EXPANDED_MEMORY_CAP,
        EXCLUDED_LANGS: [...EXCLUDED_LANGS],
        NO_GUTTER_LANGS: [...NO_GUTTER_LANGS],
        DEFAULT_THRESHOLD_LINES,
      },
    };
  },
});
