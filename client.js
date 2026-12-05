window.__ModuleLoader__.load({
  id: 'dsh-tool-manager',
  factory(require) {
    const React = require('react');
    const {createElement: h, useEffect, useRef, useState, useSyncExternalStore} = React;
    const namespace = 'skill-manager';
    const dictionaries = {
      en: {
        title: 'Skill Manager',
        intro: 'Skills start in the model’s catalog. Choose “Hidden until searched” to let the model discover one with skill_search. Each choice applies to that skill name across this profile.',
        filter: 'Filter registered skills', refresh: 'Refresh', loading: 'Loading skills…',
        inCatalog: 'In catalog', hidden: 'Hidden until searched', manual: 'Manual only', unavailable: 'Model access disabled',
        availability: 'Catalog visibility for {name}', count: '{shown} of {total} skills',
        empty: 'Harness has no registered skills in these workspaces.', noMatches: 'No skills match this filter.', clear: 'Clear filter',
        saving: 'Saving…', saved: 'Saved. {name} · {mode}', saveError: 'Could not confirm the change. Refresh to see the saved setting.',
        loadError: 'Could not load skills. Try refreshing.', partial: 'Some providers are unavailable. Refresh to check them again.',
        project: 'Project', personal: 'User', bundled: 'Bundled', runtime: 'Plugin', custom: 'Custom',
        manualHelp: 'Invoke this skill with /{name}.', lockedHelp: 'The provider controls invocation for this skill.',
      },
      zh: {
        title: '技能管理器',
        intro: '默认情况下，技能显示在模型目录中。选择“搜索前隐藏”后，模型可用 skill_search 查找技能。每个设置适用于此配置中所有同名技能。',
        filter: '筛选已注册的技能', refresh: '刷新', loading: '正在加载技能…',
        inCatalog: '显示在目录中', hidden: '搜索前隐藏', manual: '仅限手动调用', unavailable: '模型无法调用',
        availability: '{name} 的目录可见性', count: '显示 {shown} 项，共 {total} 项',
        empty: '这些工作区中没有已注册的技能。', noMatches: '没有匹配的技能。', clear: '清除筛选',
        saving: '正在保存…', saved: '已保存。{name} · {mode}', saveError: '未能确认更改。请刷新以查看已保存的设置。',
        loadError: '未能加载技能。请尝试刷新。', partial: '部分提供程序暂时不可用，请刷新后重试。',
        project: '项目', personal: '用户', bundled: '内置', runtime: '插件', custom: '自定义',
        manualHelp: '用 /{name} 调用此技能。', lockedHelp: '此技能的调用方式由提供程序控制。',
      },
    };
    const css = `
.dsm {width:100%; min-width:0; color:var(--dsw-alias-label-primary); font:inherit; font-size:14px}
.dsm * {box-sizing:border-box}
.dsm h2 {font-size:18px; line-height:1.3; margin:0 0 6px}
.dsm p {margin:0; line-height:1.45}
.dsm-intro,.dsm-source,.dsm-count,.dsm-status {color:var(--dsw-alias-label-secondary)}
.dsm-toolbar {display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin:16px 0 8px}
.dsm button,.dsm input,.dsm select {font:inherit; color:inherit; background:var(--dsw-alias-bg-base); border:1px solid var(--dsw-alias-border-l1); border-radius:6px; padding:6px 9px; min-height:32px}
.dsm input {min-width:8rem; flex:1}
.dsm select {max-width:100%}
.dsm button {cursor:pointer}
.dsm :disabled {opacity:.65; cursor:default}
.dsm :is(button,input,select):focus-visible {outline:2px solid var(--dsw-alias-state-business-primary); outline-offset:2px}
.dsm-count,.dsm-source,.dsm-status {font-size:12px}
.dsm-row {display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:start; gap:6px 16px; padding:12px 0; border-bottom:1px solid var(--dsw-alias-border-l1)}
.dsm-name {font-weight:600; overflow-wrap:anywhere}
.dsm-definition {margin-top:5px}
.dsm-description,.dsm-source {overflow-wrap:anywhere}
.dsm-source {margin-top:2px!important}
.dsm-status:not(:empty),.dsm-error,.dsm-empty {margin:8px 0!important}
.dsm-error {color:var(--dsw-alias-state-error-primary)}
.dsm-manual {color:var(--dsw-alias-label-secondary); padding:6px 0}
@media(max-width:600px) {.dsm-row {grid-template-columns:1fr}.dsm-row select {width:fit-content}.dsm-manual {padding:0}}
`;
    function sourceText(definition, t) {
      const {source, provider, path} = definition;
      const group = source.startsWith('project-') ? 'project' : source.startsWith('user-') ? 'personal' : source;
      const label = ['project', 'personal', 'bundled', 'runtime', 'custom'].includes(group) ? t(group) : group;
      return [label, provider !== 'runtime' && provider !== 'filesystem' ? provider : '', path].filter(Boolean).join(' · ');
    }

    const endpoint = 'api/skillManager/settings';
    async function request(signal, change) {
      const options = {credentials: 'same-origin', signal};
      if (change) {
        Object.assign(options, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(change)});
      }
      const response = await fetch(endpoint, options);
      if (!response.ok) throw Error(String(response.status));
      return response.json();
    }

    function Page({locale, t}) {
      useSyncExternalStore(listener => locale.subscribe(listener), () => locale.getSnapshot());
      const [data, setData] = useState(null);
      const [query, setQuery] = useState('');
      const [busy, setBusy] = useState(false);
      const [problem, setProblem] = useState('');
      const [saved, setSaved] = useState(null);
      const pending = useRef(null);

      async function update(change) {
        if (pending.current) return;
        const controller = new AbortController();
        pending.current = controller;
        setBusy(change ? 'saving' : 'loading');
        setProblem('');
        setSaved(null);
        try {
          const value = await request(AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]), change);
          if (controller.signal.aborted) return;
          setData(value);
          if (change) setSaved(change);
        } catch {
          if (!controller.signal.aborted) setProblem(change ? 'saveError' : 'loadError');
        } finally {
          if (pending.current === controller) {
            pending.current = null;
            setBusy(false);
          }
        }
      }
      useEffect(() => {
        update();
        return () => { pending.current?.abort(); pending.current = null; };
      }, []);

      const filter = query.trim().toLowerCase();
      const rows = data?.skills.filter(skill => [skill.name, ...skill.definitions.flatMap(def =>
        [def.description, sourceText(def, t)])].join(' ').toLowerCase().includes(filter)) ?? [];
      const status = busy ? t(busy)
        : saved ? t('saved', {name: saved.name, mode: t(saved.hidden ? 'hidden' : 'inCatalog')}) : '';
      function row(skill) {
        const canChange = skill.definitions.some(def => def.modelInvocable);
        const userInvocable = skill.definitions.some(def => def.userInvocable);
        return h('div', {className: 'dsm-row', key: skill.name},
          h('div', null, h('div', {className: 'dsm-name'}, skill.name),
            ...skill.definitions.map((def, index) => h('div', {className: 'dsm-definition', key: index},
              h('p', {className: 'dsm-description'}, def.description),
              h('p', {className: 'dsm-source'}, sourceText(def, t),
                canChange && !def.modelInvocable ? ' · ' + t(def.userInvocable ? 'manual' : 'unavailable') : '')))),
          canChange
            ? h('select', {'aria-label': t('availability', {name: skill.name}), disabled: Boolean(busy),
              value: skill.hidden ? 'hidden' : 'inCatalog',
              onChange: event => update({name: skill.name, hidden: event.target.value === 'hidden'})},
                h('option', {value: 'inCatalog'}, t('inCatalog')), h('option', {value: 'hidden'}, t('hidden')))
            : h('span', {className: 'dsm-manual', title: t(userInvocable ? 'manualHelp' : 'lockedHelp', {name: skill.name})},
                userInvocable ? t('manual') + ' · /' + skill.name : t('unavailable')));
      }
      return h('section', {className: 'dsm'}, h('style', null, css),
        h('h2', null, t('title')), h('p', {className: 'dsm-intro'}, t('intro')),
        h('div', {className: 'dsm-toolbar'},
          h('input', {type: 'search', 'aria-label': t('filter'), placeholder: t('filter'), value: query,
            onChange: event => setQuery(event.target.value)}),
          h('button', {type: 'button', disabled: Boolean(busy), onClick: () => update()}, t('refresh'))),
        h('p', {className: 'dsm-status', role: 'status'}, status),
        problem && h('p', {className: 'dsm-error', role: 'alert'}, t(problem)),
        data && !data.complete && h('p', {className: 'dsm-status'}, t('partial')),
        data && h('p', {className: 'dsm-count', 'aria-live': 'polite', 'aria-atomic': true}, t('count', {shown: rows.length, total: data.skills.length})),
        data && !rows.length && h('div', {className: 'dsm-empty'}, h('p', null, t(data.skills.length ? 'noMatches' : 'empty')),
          query && h('button', {type: 'button', onClick: () => setQuery('')}, t('clear'))),
        ...rows.map(row));
    }
    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(namespace, dictionaries));
        const t = ctx.locale.bind(namespace);
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: 'skill-manager', order: 65, label: () => t('title'),
        }, () => h(Page, {locale: ctx.locale, t})));
      },
    };
  },
});
