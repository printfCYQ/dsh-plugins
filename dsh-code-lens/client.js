window.__ModuleLoader__.load({
  id: 'dsh-code-lens',
  factory(require) {
    const React = require('react');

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
     * P2 bare layer: pass the host's code block through unchanged, producing
     * no DOM of its own. Fold, meta, and line numbers land once this layer has
     * proven itself live in a real session. Per the slot contract the layer
     * renders `children` exactly once; a missing payload degrades to nothing
     * rather than crashing the entry (a crashed slot entry silently abdicates).
     */
    function CodeLensLayer(props) {
      return props.children ?? null;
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
    };
  },
});
