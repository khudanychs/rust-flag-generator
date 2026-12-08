# Flag Generator — Working Guidelines

Read [CONTEXT.md](CONTEXT.md) first for the current architecture, generation pipelines, stored data, and relevant tests.

- Use pnpm for JavaScript dependencies and project scripts. Use Cargo for the Rust crate. See `package.json` for script definitions.
- Preserve deterministic replay of existing seeds and stored review data. Introduce a new seed edition when a generator change would alter the design produced by an existing seed.
- Keep symbol geometry local and record asset provenance in `ASSET_CREDITS.md`.
- Check changed behavior through its normal entry points. For visual changes, inspect rendered output alongside the relevant regression tests.
- Update the relevant section of `CONTEXT.md` in the same change as a key feature, compatibility change, or architectural decision. Keep this file for durable working conventions.
