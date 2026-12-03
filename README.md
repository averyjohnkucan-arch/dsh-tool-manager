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

## Install

This release targets DeepSeek Harness `0.2.2-rc.4`.

```sh
dsh plugin --profile web add /absolute/path/to/dsh-tool-manager --config.ignore-scripts=true
```

Run checks with:

```sh
npm test
npm run check
```
