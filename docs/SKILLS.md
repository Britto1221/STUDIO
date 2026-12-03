# Skills

Cloned (shallow) on 2026-12-03, reviewed (README, SKILL.md, scripts) and copied project-locally to `.claude/skills/`.
Only Markdown guidance is used. Bundled scripts were **not executed** (some download browsers or call external
services); none of the copied skills ship hooks, and no plugin was installed.

| Repository | Commit | Installed skill(s) | Used for |
|---|---|---|---|
| DietrichGebert/ponytail | `ebd8654c2c627f721eb8f9c0d1bd4090a29f9e10` | already installed user-level (`ponytail`, `ponytail-review`, `ponytail-audit`) — same version family, not duplicated | Minimal-code discipline, reviews |
| nextlevelbuilder/ui-ux-pro-max-skill | `eceaaca451febd5d6928f7edde90809ad20d7831` | `ui-ux-pro-max` | Dashboard/productivity layout, UX checklists |
| Leonxlnx/taste-skill | `952435f63acece7d2fcb4b4d3c1786c1c43603e0` | `taste-skill` (name: `design-taste-frontend`) | Anti-generic design direction (adapted to a tool, not a landing page) |
| pbakaus/impeccable | `1b869a1e565a7e7961b5b1f7698a85e11700f84e` | `impeccable` | Critique, accessibility, polish passes |
| emilkowalski/skills | `f2a50de0df80919bea4a498af1c7d2b38bce5ebf` | `emil-design-eng`, `animate`, `review-animations` | Motion timing, easing, restraint |
| anthropics/skills | `6e83444ffacecd38b93d1be8381967de84a427f6` | `frontend-design`, `webapp-testing` | Visual direction; Playwright testing approach. `skill-creator` not needed |
| vercel-labs/agent-skills | `5a37a6329fbad3666c3207392a6a7c0110e92efb` | already installed user-level as `vercel-react-best-practices`, `web-design-guidelines`, `vercel-composition-patterns` | React/Next performance, interface guidelines |
| supabase/agent-skills | `c9be0e931b7930f7d02126d04774d904c381e7d7` | `supabase-postgres-best-practices` | Schema, indexes, RLS performance (`(select auth.uid())`) |
| obra/superpowers | `22f0b463e7a5e579904dd6211a520321035526f7` | `dispatching-parallel-agents`, `test-driven-development`, `systematic-debugging`, `verification-before-completion`, `using-git-worktrees`, `requesting-code-review` | Orchestration, TDD for calculators, verification before claiming done |

Not installed: Ponytail/Impeccable multi-editor copies, Superpowers hooks/plugin manifest, UI UX Pro Max CLI,
taste-skill image/photo scripts, Anthropic document skills — out of scope.

The Studio K upgrade uses the host installations of Ponytail and UI UX Pro Max. The UI UX Pro Max
CLI was run against the Next.js workflow. Studio K's existing ivory, stone, and olive tokens remain
the design source for the authenticated interface.

| Additional skill | Verified revision | Installation and use |
|---|---|---|
| [Hugging Face Transformers.js skill](https://github.com/huggingface/skills/tree/b76dfd959d2b2efdd4ccd385df702a962b659cf2/skills/transformers-js) | `b76dfd959d2b2efdd4ccd385df702a962b659cf2` | Project-local `.claude/skills/transformers-js/` with references. Used for pinned model selection, worker inference, caching and release of model resources. |
| [Transformers.js in-repository skill](https://github.com/huggingface/transformers.js/tree/367b140f273584c35c2c70aecc2c44c38aa33b9c/.ai/skills/transformers-js) | `367b140f273584c35c2c70aecc2c44c38aa33b9c` | Consulted for runtime configuration and model options. One project-local Transformers.js installation is enough. |

The [Vision evaluation](VISION-EVALUATION.md) records the separate source clones, implementation choices, and model licenses.
