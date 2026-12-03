# Compatibility

Tool Manager `1.0.0-rc5.1` targets DeepSeek Harness `0.2.2-rc.5`. The restore checks use Linux and Node.js 24.22.3. The [RC4 release](https://github.com/averyjohnkucan-arch/dsh-tool-manager/releases/tag/v1.0.0-rc4.4) targets Harness `0.2.2-rc.4`.

The plugin uses the Harness tool registry, tool restrictions, system prompt, session projection, Web server, agent, and settings APIs. It filters the skill registry’s scoped `snapshot` and `get` results for model-invocable third-party skills. Disabling the plugin restores those methods. Built-in and personal skills keep their native visibility.

The plugin recognizes official tools from their installed `@deepseek-ai/*` packages and a fallback list for tools created by the host. Browser and Harness tools stay loaded. Third-party selections are scoped to the conversation and clear on successful compaction.
