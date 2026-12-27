window.__ModuleLoader__.load({
  id: 'dsh-secret-firewall',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useCallback } = React;

    /** Settings namespace: this bundle's patch mounts the entry with this id. */
    const NS = 'secret-firewall';

    /** Segment choices and list fields, described once. */
    const TOGGLES = [
      { field: 'masking', key: 'masking' },
      { field: 'maskMessages', key: 'maskMessages' },
    ];
    const SEGMENTS = [
      { field: 'readGuard', key: 'readGuard', options: ['ask', 'deny', 'off'] },
      { field: 'neverPolicyAction', key: 'neverPolicyAction', options: ['allow', 'deny'] },
    ];
    const LISTS = [
      { field: 'maskAllowPaths', key: 'maskAllowPaths' },
      { field: 'allowPaths', key: 'allowPaths' },
      { field: 'sensitivePaths', key: 'sensitivePaths' },
      { field: 'extraPatterns', key: 'extraPatterns' },
    ];

    const EN = {
      nav: 'Secret firewall',
      loading: 'Loading settings…',
      unavailable: 'The settings service is not reachable; edit the profile patch instead.',
      readOnly: 'The settings service is not accepting writes right now.',
      masking: 'Mask tool results',
      maskingDesc: 'Replace API keys, tokens, and private keys in tool results before they enter the session.',
      maskMessages: 'Mask step messages',
      maskMessagesDesc: 'Mask secret-shaped text in messages entering each step, at log write time.',
      readGuard: 'Sensitive-path reads',
      readGuardDesc: 'Ask before the read tool or shells touch a sensitive path; deny blocks them; off disables the guard.',
      neverPolicyAction: 'Under a never policy',
      neverPolicyActionDesc: 'What a sensitive-path call does when the session approval policy is never.',
      segAsk: 'Ask', segDeny: 'Deny', segOff: 'Off', segAllow: 'Allow',
      maskAllowPaths: 'Masking exemptions',
      maskAllowPathsDesc: 'Paths whose tool results keep their real values (one pattern per line). The read guard still applies.',
      allowPaths: 'Read-guard allowlist',
      allowPathsDesc: 'Paths the read guard never asks about (one pattern per line).',
      sensitivePaths: 'Sensitive paths',
      sensitivePathsDesc: 'Paths the read guard asks about (one pattern per line).',
      extraPatterns: 'Extra secret patterns',
      extraPatternsDesc: 'Additional JavaScript regular expressions, masked as [REDACTED:custom] (one per line).',
      saved: 'Saved', saving: 'Saving…',
      textareaHint: 'One entry per line; changes save when the field loses focus.',
    };
    const ZH = {
      nav: '密钥防火墙',
      loading: '正在加载设置…',
      unavailable: '设置服务不可用，请改在 profile patch 中编辑。',
      readOnly: '设置服务当前不接受写入。',
      masking: '遮蔽工具结果',
      maskingDesc: '工具结果进入会话前，替换其中的 API 密钥、令牌和私钥。',
      maskMessages: '遮蔽步进消息',
      maskMessagesDesc: '进入每一步的消息在落日志前遮蔽密钥形状文本。',
      readGuard: '敏感路径读取',
      readGuardDesc: 'read 工具或 shell 触及敏感路径前询问；deny 直接拒绝；off 关闭守卫。',
      neverPolicyAction: '在 never 策略下',
      neverPolicyActionDesc: '会话审批策略为 never 时，敏感路径调用的处理方式。',
      segAsk: '询问', segDeny: '拒绝', segOff: '关闭', segAllow: '放行',
      maskAllowPaths: '脱敏豁免',
      maskAllowPathsDesc: '这些路径的工具结果保留真实值（每行一个模式），读取确认仍然生效。',
      allowPaths: '读取守卫白名单',
      allowPathsDesc: '读取守卫不再询问的路径（每行一个模式）。',
      sensitivePaths: '敏感路径',
      sensitivePathsDesc: '读取守卫会询问的路径（每行一个模式）。',
      extraPatterns: '自定义密钥正则',
      extraPatternsDesc: '额外的 JavaScript 正则，命中内容遮蔽为 [REDACTED:custom]（每行一条）。',
      saved: '已保存', saving: '保存中…',
      textareaHint: '每行一条；输入框失焦时保存。',
    };

    const STYLE = [
      '.sfw-page { color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 1.5; max-width: 640px; }',
      '.sfw-section-title { font-size: 15px; font-weight: 600; margin: 0 0 4px; }',
      '.sfw-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 12px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }',
      '.sfw-row-main { min-width: 0; }',
      '.sfw-row-title { font-weight: 600; }',
      '.sfw-row-desc { color: var(--dsw-alias-label-secondary); font-size: 12px; margin-top: 2px; }',
      '.sfw-switch { flex: none; width: 38px; height: 22px; border-radius: 11px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); position: relative; cursor: pointer; padding: 0; margin-top: 2px; }',
      '.sfw-switch[aria-checked="true"] { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }',
      '.sfw-switch[disabled] { cursor: default; opacity: .6; }',
      '.sfw-switch-knob { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--dsw-alias-bg-base); transition: left .15s ease; }',
      '.sfw-switch[aria-checked="true"] .sfw-switch-knob { left: 18px; }',
      '.sfw-seg { flex: none; display: flex; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; overflow: hidden; margin-top: 2px; }',
      '.sfw-seg button { border: 0; background: transparent; color: var(--dsw-alias-label-secondary); padding: 4px 12px; cursor: pointer; font: inherit; font-size: 12px; }',
      '.sfw-seg button[aria-pressed="true"] { background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-bg-base); }',
      '.sfw-seg button[disabled] { cursor: default; opacity: .6; }',
      '.sfw-list-block { padding: 12px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }',
      '.sfw-list-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }',
      '.sfw-area { display: block; width: 100%; box-sizing: border-box; min-height: 64px; margin-top: 8px; font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 8px; resize: vertical; }',
      '.sfw-area:focus { outline: none; border-color: var(--dsw-alias-brand-primary); }',
      '.sfw-note { color: var(--dsw-alias-label-secondary); font-size: 12px; margin-top: 8px; }',
      '.sfw-error { color: var(--dsw-alias-state-error-primary); font-size: 12px; margin-top: 8px; }',
      '.sfw-ok { color: var(--dsw-alias-state-success-primary); font-size: 12px; margin-top: 8px; }',
    ].join('\n');

    /** Shield glyph for the settings nav, theme-aware through the brand token. */
    function ShieldIcon({ size }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 36 36', 'aria-hidden': true,
        style: { display: 'block' },
      }, h('path', {
        fill: 'var(--dsw-alias-brand-primary)', fillRule: 'evenodd',
        d: 'M18 3.2 L28.8 7.4 L28.8 16.6 C28.8 23.9 24.2 29.5 18 32 C11.8 29.5 7.2 23.9 7.2 16.6 L7.2 7.4 Z M14.6 14.8 a3.4 3.4 0 1 0 6.8 0 a3.4 3.4 0 1 0 -6.8 0 Z M18 17.2 L15.8 23.8 L20.2 23.8 Z',
      }));
    }

    function apply(ctx) {
      const lang = () => {
        const preferred = ctx.locale?.language ?? (typeof navigator !== 'undefined' ? navigator.language : 'en');
        return String(preferred).toLowerCase().startsWith('zh') ? ZH : EN;
      };
      const t = (key) => lang()[key] ?? EN[key];

      const settings = () => ctx.remote?.settings;
      const describeOnce = async () => {
        const response = await settings().describe();
        if (!response.ok) throw new Error(response.error?.message ?? 'settings.describe failed');
        return response.value;
      };

      /** Load, render, and save one namespace's volatile form. */
      function SectionPage() {
        const [view, setView] = useState(undefined); // { value, revision, writable } | undefined
        const [failed, setFailed] = useState(null);
        const [busy, setBusy] = useState(false);
        const [savedAt, setSavedAt] = useState(0);
        const [error, setError] = useState(null);
        const [drafts, setDrafts] = useState({});
        const viewRef = useRef(undefined);
        viewRef.current = view;

        const refresh = useCallback(async () => {
          try {
            const documentView = await describeOnce();
            const row = documentView.namespaces.find((candidate) => candidate.ns === NS);
            if (row === undefined) {
              setFailed('missing');
              setView(undefined);
              return;
            }
            setFailed(null);
            setView({ value: row.value ?? {}, revision: row.revision, writable: documentView.writable !== false });
          } catch (error) {
            setFailed('error');
            setError(error instanceof Error ? error.message : String(error));
          }
        }, []);

        useEffect(() => { void refresh(); }, [refresh]);
        useEffect(() => {
          if (typeof ctx.remote?.$on !== 'function') return undefined;
          return ctx.remote.$on('settings/document-updated', () => { void refresh(); });
        }, [refresh]);

        const value = view?.value ?? {};

        const save = useCallback(async (field, nextValue) => {
          const current = viewRef.current;
          if (current === undefined || current.writable === false) return false;
          setBusy(true);
          setError(null);
          try {
            const response = await settings().update(NS, { [field]: nextValue }, current.revision);
            if (!response.ok) throw new Error(response.error?.message ?? 'settings.update failed');
            const row = response.value;
            setView({ value: row?.value ?? current.value, revision: row?.revision, writable: true });
            setSavedAt(Date.now());
            return true;
          } catch (error) {
            setError(error instanceof Error ? error.message : String(error));
            void refresh();
            return false;
          } finally {
            setBusy(false);
          }
        }, [refresh]);

        const setField = (field, nextValue) => save(field, nextValue);

        const draftOf = (field, list) => {
          if (drafts[field] !== undefined) return drafts[field];
          const current = Array.isArray(value[field]) ? value[field] : [];
          return list ?? current.join('\n');
        };
        const commitDraft = (field) => {
          const text = drafts[field];
          if (text === undefined) return;
          const next = text.split('\n').map((row) => row.trim()).filter((row) => row !== '');
          const current = Array.isArray(value[field]) ? value[field] : [];
          const same = JSON.stringify(next) === JSON.stringify(current);
          setDrafts((previous) => ({ ...previous, [field]: undefined }));
          if (!same) void setField(field, next);
        };

        const children = [];
        children.push(h('style', null, STYLE));
        children.push(h('h2', { className: 'sfw-section-title' }, `${t('nav')} · v4`));

        if (failed === 'missing') {
          children.push(h('p', { className: 'sfw-note' }, t('unavailable')));
          return h('div', { className: 'sfw-page' }, children);
        }
        if (failed === 'error' && view === undefined) {
          children.push(h('p', { className: 'sfw-error' }, `${t('unavailable')} ${error ?? ''}`));
          return h('div', { className: 'sfw-page' }, children);
        }
        if (view === undefined) {
          children.push(h('p', { className: 'sfw-note' }, t('loading')));
          return h('div', { className: 'sfw-page' }, children);
        }

        for (const toggle of TOGGLES) {
          const meta = lang();
          const enabled = value[toggle.field] === undefined ? true : value[toggle.field] === true;
          children.push(h('div', { className: 'sfw-row', key: toggle.field },
            h('div', { className: 'sfw-row-main' },
              h('div', { className: 'sfw-row-title' }, meta[toggle.key]),
              h('div', { className: 'sfw-row-desc' }, meta[`${toggle.key}Desc`] ?? '')),
            h('button', {
              type: 'button', className: 'sfw-switch', role: 'switch', 'aria-checked': enabled,
              disabled: busy || view.writable === false,
              onClick: () => { void setField(toggle.field, !enabled); },
            }, h('span', { className: 'sfw-switch-knob' })),
          ));
        }

        for (const segment of SEGMENTS) {
          const meta = lang();
          const current = value[segment.field];
          children.push(h('div', { className: 'sfw-row', key: segment.field },
            h('div', { className: 'sfw-row-main' },
              h('div', { className: 'sfw-row-title' }, meta[segment.key]),
              h('div', { className: 'sfw-row-desc' }, meta[`${segment.key}Desc`] ?? '')),
            h('div', { className: 'sfw-seg', role: 'group' },
              segment.options.map((option) => h('button', {
                type: 'button', key: option,
                'aria-pressed': current === option,
                disabled: busy || view.writable === false,
                onClick: () => { void setField(segment.field, option); },
              }, meta[`seg${option.charAt(0).toUpperCase()}${option.slice(1)}`] ?? option))),
          ));
        }

        for (const list of LISTS) {
          const meta = lang();
          children.push(h('div', { className: 'sfw-list-block', key: list.field },
            h('div', { className: 'sfw-list-head' },
              h('div', { className: 'sfw-row-main' },
                h('div', { className: 'sfw-row-title' }, meta[list.key]),
                h('div', { className: 'sfw-row-desc' }, meta[`${list.key}Desc`] ?? ''))),
            h('textarea', {
              className: 'sfw-area', spellCheck: false, disabled: busy || view.writable === false,
              value: draftOf(list.field),
              onChange: (event) => setDrafts((previous) => ({ ...previous, [list.field]: event.target.value })),
              onBlur: () => commitDraft(list.field),
            }),
            h('div', { className: 'sfw-note' }, t('textareaHint')),
          ));
        }

        children.push(h('div', { className: 'sfw-note' },
          view.writable === false ? t('readOnly') : (busy ? t('saving') : (error !== null ? h('span', { className: 'sfw-error' }, error) : (savedAt > 0 ? t('saved') : '')))));
        if (error !== null) children.push(h('div', { className: 'sfw-error' }, error));

        return h('div', { className: 'sfw-page' }, children);
      }

      ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
        name: 'settings.section.icon',
        id: NS,
        order: 130,
        label: () => t('nav'),
      }, ({ size }) => h(ShieldIcon, { size })));

      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: NS,
        order: 130,
        label: () => t('nav'),
      }, SectionPage));
    }

    return {
      inject: ['remote', 'remote.settings', 'slots', 'locale'],
      apply,
    };
  },
});
