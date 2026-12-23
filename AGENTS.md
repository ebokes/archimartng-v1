# Archimart coding rules

- Inspect existing code and project instructions before making changes. Follow the repository's current Next.js App Router, TypeScript, Tailwind CSS, Drizzle ORM, and Better Auth conventions.
- Work on one small, testable task at a time. Avoid unnecessary dependencies and abstractions.
- Keep V1 changes within its approved admin-managed lead-generation scope. V2 work follows the approved Phase 1 direction and `docs/ARCHIMART_V2_PRD.md`; treat the PRD's proposed details as pending decisions. The V1 target launch is 31 December 2026.
- Never expose credentials, secrets, or full connection strings in code, logs, documentation, or replies.
- Use only the verified Neon `development` branch for development database work. Never access or modify production without explicit authorization.
- Never apply migrations without explicit approval. Generate and review SQL before requesting approval to apply it.
- Never enable public administrator registration. Every protected **administrator** server operation must validate the Better Auth session **and** an active record in `admins`. Future client and professional operations must validate the session, active account, required role, approval when needed, and record ownership. Middleware, layouts, and hidden UI are insufficient authorization.
- Run relevant tests, lint, and TypeScript checks after changes. Report files changed, validation results, and remaining issues.
- Update `docs/ARCHIMART_CONTEXT.md` after meaningful completed milestones, marking work complete only when verified.

## Routine development workflow

1. At the start of a development task, read `docs/CURRENT_STATE.md` and check the Git working state. Use it as the short current checkpoint; consult only the relevant sections of the detailed documents it links. Preserve unrelated work.
2. Work in related, explicitly approved feature batches with a clear verification boundary. Avoid repeated repository-wide analysis and unnecessary reruns of completed tests. Run checks that address the current change and required gates.
3. Record detailed verification evidence once in the appropriate authoritative plan, acceptance, audit, or procedure document. Update `docs/CURRENT_STATE.md` at meaningful, verified milestones; update `docs/ARCHIMART_CONTEXT.md` where its project history needs the milestone. Keep automated results, operator-reported browser observations, and independent development database checks distinct.
4. Give concise milestone reports covering the result, evidence, open issues, and next task. Development verification does not establish Preview or Production readiness.
5. Keep separate explicit approvals for each state-changing manual test and for migrations. A batch approval does not waive an action-specific approval or any preflight. Keep saved feature gates disabled unless separately authorized; temporary local gates do not authorize public or Vercel activation.

See `docs/CURRENT_STATE.md` for the routine startup checkpoint and `docs/ARCHIMART_CONTEXT.md` for detailed product history. The [launch checklist](docs/LAUNCH_CHECKLIST.md) tracks release requirements separately.

## Local development server during manual browser testing

These requirements apply to all current and future Archimart manual browser tests:

1. Start the local development server before requesting operator browser interaction.
2. Confirm the server is running and reachable.
3. Give the operator the exact URL and route to visit.
4. Use a persistent development process that remains running after Codex responds.
5. Keep the server running while awaiting operator feedback, approval, or test results.
6. Do not automatically stop the server between testing stages or Codex responses.
7. Before requesting another browser test, check whether the server is still running and restart it if needed.
8. Preserve the required temporary feature gates throughout the approved testing session.
9. Never assume the operator completed a test without explicit confirmation.
10. Stop the server only when the operator explicitly requests shutdown, confirms the testing session is complete, or a security or database safety issue requires shutdown.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
