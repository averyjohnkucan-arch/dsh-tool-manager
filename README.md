# Skill Manager for DeepSeek Harness

Open **Settings → Skill Manager** to see the skills Harness has registered. Each model-invocable skill starts **In catalog**. The model sees its name and description and can read its instructions with the native `skill` tool. Skills discovered later follow the same default.

Choose **Hidden until searched** on any row to save the choice immediately. The model can find that skill by calling `skill_search` with a name or a few words about the task. Search ranks the hidden skills available in that workspace locally. It returns up to eight summaries. The matches appear in that conversation’s native skill catalog on the next model step. A fresh conversation starts with the saved visibility choices again. Model instructions are read only when the skill is opened or explicitly invoked.

For example, hide a project skill named `ledger-guide` and start a chat. Its description stays out of the initial catalog. A model looking for bookkeeping guidance can call `skill_search(query="reconcile account balances")`, then `skill(name="ledger-guide")`.

## Install

This bundle supports DeepSeek Harness Web **0.2.2-rc.4** and **0.2.2-rc.5**. Open **Plugins → Add plugin** and paste this release URL. Choose **Install**, then **Enable now**. You can also enter the absolute path to a downloaded archive or a local checkout.

```text
https://github.com/averyjohnkucan-arch/dsh-tool-manager/releases/download/v2.0.0/dsh-tool-manager-2.0.0.tgz
```

If Tool Manager 1.x is already installed, open its entry in **Plugins** and choose **Uninstall** before adding this release. Restart Harness after replacing the package and refresh the browser. Then open **Settings → Skill Manager**.

The package keeps the original `dsh-tool-manager` identifier so Harness recognizes the upgrade. Explicitly hidden skill names from Tool Manager carry over. The old preference file is preserved for rollback. The original [RC4 release](https://github.com/averyjohnkucan-arch/dsh-tool-manager/releases/tag/v1.0.0-rc4.4) and [RC5 release](https://github.com/averyjohnkucan-arch/dsh-tool-manager/releases/tag/v1.0.0-rc5.2) remain available.

## What appears where

- The tool list comes directly from Harness. Built-in and plugin tools that the agent’s preset exposes, including browser tools, retain their normal availability. Skill Manager adds one tool, `skill_search`.
- Settings brings together the global registry, registered workspace directories, and live agent registries. This includes bundled skills such as `dsh-doc`, user and project skills in `.agents/skills` or `.dsh/skills`, custom providers, and plugin-contributed skills. A project’s registered definitions appear together under the same name when several workspaces supply it.
- The setting applies by skill name across the profile. A model search uses the requesting agent’s registry, working directory, invocation policy, and normal precedence for duplicate names. A skill that only a person can invoke is marked **Manual only** in Settings and keeps its normal slash command.
- Visibility controls discovery. Exact-name reads and user slash gestures retain native Harness behavior. Search adds matches only to the requesting conversation in that workspace. Successful compaction clears its search discoveries. Hiding a skill changes the next catalog and cannot retract information a chat has already received.

## Development

Use Node.js 24 and pnpm. Run `pnpm install --frozen-lockfile`, `pnpm run check`, and `pnpm test`. Build the installable archive with `npm pack --ignore-scripts`.
