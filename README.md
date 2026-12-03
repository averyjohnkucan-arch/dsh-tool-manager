# DSH Tool Manager

Tool Manager controls whether registered plugin tools and skills are **Loaded** in the model context or **Hidden** behind Tool Selection.

- Registered tools and model-invocable plugin skills appear in **Settings → Tool Manager**.
- Tools shipped by DSH stay loaded automatically.
- New third-party tools and skills default to hidden. The model can search for both by task or keyword. A selected skill appears in that conversation's native skill catalog and can be read with `skill`. Explicit user slash commands retain their original invocation policy.
- `tool_selection` is the only Tool Manager schema and always stays loaded.
- One search call locally shortlists up to eight tools, runs a constrained auxiliary selector with reasoning off when supported, and loads its choices into the conversation.
- Global Loaded settings apply to every conversation. Search selections belong to the current conversation and clear on successful compaction.

The model receives one short prompt line such as:

> 24 additional tools and 3 registered skills are available through tool_selection.

It can then use:

```text
tool_selection(task="edit formulas in a spreadsheet", keywords=["spreadsheet", "formulas", "cells"])
```

Search ranking is local and deterministic. When several tools match, a bounded auxiliary request to the current model selects the smallest useful set. It requests reasoning Off/None when the model advertises it, otherwise it uses that model's default. The selector can only return exact shortlisted names and never receives executable task tools. The conversation receives only a bare receipt such as `Model selected office_write_range.`; shortlist and selector details remain audit metadata.

## Install in DeepSeek Harness Web

For Harness `0.2.2-rc.5`, open **Plugins → Add plugin** and paste this release URL. Choose **Install**, then **Enable now**.

```text
https://github.com/averyjohnkucan-arch/dsh-tool-manager/releases/download/v1.0.0-rc5.1/dsh-tool-manager-1.0.0-rc5.1.tgz
```

Open **Settings → Tool Manager** to choose which registered tools and skills should start loaded. In a new conversation, the built-in `dsh-doc` entry can appear even for “hi”. Harness lists its description so the model knows where to find its own documentation. The full instructions are read when the model calls `skill`. Browser actions are callable tools and appear in the model’s tool list. Other plugins’ model-invocable skills can be found through `tool_selection`.

The plugin uses the model configured in Harness for searches with multiple matches. Installation downloads the plugin and its JavaScript dependencies. There are no additional model weights or API keys to set up.

The original [RC4.4 package and checksum](https://github.com/averyjohnkucan-arch/dsh-tool-manager/releases/tag/v1.0.0-rc4.4) are available for Harness `0.2.2-rc.4`.

## Development

Use Node.js 24.22.3 and pnpm. Run `pnpm install --frozen-lockfile`, `npm test`, and `npm run check` from the repository root. Create the installable archive with `npm pack --ignore-scripts`.
