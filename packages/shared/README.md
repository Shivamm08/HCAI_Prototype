# Shared code

`@fairvoyage/shared` holds the types and helpers that both the API server and the web app use, so that the two always agree on the shape of the data.

| File | Contents |
|---|---|
| `src/types.ts` | The data model: trips, members, messages, wishes, ideas, conflicts, polls, plan versions and profiles, and the shapes the API sends and receives (see section 9 of [`docs/SPEC.md`](../../docs/SPEC.md)) |
| `src/constants.ts` | Shared constants, for example icon names (given as lucide-react component names) |
| `src/format.ts` | Pure formatting helpers for dates, amounts and text. Dates are ISO calendar dates (`yyyy-mm-dd`) |
| `src/index.ts` | Exports everything |

The package has no build step. Both apps import its TypeScript source directly, for example `import type { Trip } from '@fairvoyage/shared'`, and their own tools compile it.

To change a type, edit `src/types.ts`, then run `npm run typecheck` at the repository root. TypeScript then lists every place in the server and the web app that has to follow.
