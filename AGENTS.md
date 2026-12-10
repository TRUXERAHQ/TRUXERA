<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, from this file's directory run `npx --no-install next internal agent-feedback-instructions` once without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

<!-- BEGIN:truxera-engineering -->

## TRUXERA Engineering Rules

### Research before change

- Read the relevant existing implementation, framework utilities, `docs/`, and tests before editing.
- State assumptions when behavior is unclear.
- Follow existing patterns before introducing new abstractions.

### Plan before non-trivial change

- List intended files and verification steps before implementing.
- Avoid unrelated refactors and drive-by edits.

### Security

- Never expose secrets, tokens, API keys, credentials, or decrypted integration credentials in logs, reports, commits, or screenshots.
- Use the existing credential vault (`src/integrations/vault.ts`) and `redactSecrets` (`src/integrations/errors.ts`) mechanisms.
- Preserve organization/tenant isolation and server-side authorization on every change.

### Staging-first

- Do not deploy production as part of normal development.
- User-facing changes must be verified on staging before any production consideration.

### Verification

- Run the appropriate checks: `npx tsc --noEmit`, `npm test`, `npm run lint`, `npm run build` (or `npm run verify` for the fast subset).
- Re-read the final diff with fresh context.
- Check error paths, authorization, secret handling, and copy/behavior honesty.
- Report exact verification results.

### Completion rule

An implementation is not complete merely because code compiles. It is complete only after verification and a clear report of remaining external/manual steps.

<!-- END:truxera-engineering -->
