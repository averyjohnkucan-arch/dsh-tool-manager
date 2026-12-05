# Compatibility

Skill Manager 2.0.0 targets DeepSeek Harness Web 0.2.2-rc.4 and 0.2.2-rc.5. The suite exercises both plugin startup orders with the real Harness skill registry, filesystem provider, native tool executor, session projection, and skill-catalog producer.

Both supported versions build their chat skill catalog from a scoped registry snapshot during `agent/pre-step`. They do not provide a public catalog filter. The adapter filters that snapshot within the asynchronous pre-step call, preserves the native catalog history and update messages, and restores the registry method when the plugin unloads. A later Harness version needs a compatibility check at this boundary.

Settings uses the Harness authenticated owner API. Choices are saved per profile in `$DSH_HOME/dsh-skill-manager/<profile>/skills.json`. If the bundle is configured with a custom `dataDir`, it reads and writes its own preferences in that directory. On first use it imports explicit hidden skill names from the legacy settings file. Search discoveries are derived from successful tool-result events in the conversation. Search uses local ranking and makes no auxiliary model request.
