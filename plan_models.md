# Models and effort

| Milestone | Model | Effort
| --- | --- | --- |
| M0 Skeleton and proofs | Sonnet 5.5 | medium |
| M1 Data format, serializer, model | Opus 5.5 | high |
| Gate A: review of the format | Fable 5.2 | high |
| M2 Oracle, example data, migration tool | Opus 5.5 | high |
| M3a Direct ports of pure rules | Sonnet 5.5 | medium |
| M3b Money, charges, HTML sanitiser | Opus 5.5 | high |
| M4a Repository, scopes, lookups | Opus 5.5 | high |
| M4b Contracts, tenders, journals, todos | Opus 5.5 | high |
| Gate B: review of the write side | Fable 5.2 | high |
| M5 Shell, navigation, page patterns | Opus 5.5 | medium |
| M6a, M6b Scope, settings and contract pages | Sonnet 5.5 | medium |
| M6c Tender, journal and todo pages | Opus 5.5 | medium |
| M7 Budgeting and tender plan editing | Opus 5.5 | high |
| M8a Report data | Opus 5.5 | high |
| M8b Dashboard and report pages | Sonnet 5.5 | medium |
| M9 Parity audit and hardening | Fable 5.2 (fixes: Opus 5.5 at medium) | high |
| M10 Documentation, cut-over, release | Sonnet 5.5 (cut-over: Opus 5.5) | medium |

- Opus 5.5 is the default. It stays at high effort where a mistake would be silent or hard to undo: the file format, money arithmetic, the sanitiser and writes without transactions.

- Sonnet 5.5 takes the translation work whose criteria are objective (vectors, side-by-side pages).

- Fable 5.2 is only for the two review gates and the audit, where finding the problem is the hard part.

- Escalation: if a milestone fails its criteria twice, repeat it one model up before raising effort. xhigh is for diagnosing a failure; max is not used.

- Haiku 5.5 leads no milestone; it suits sub-agents that search the original.
Parallel work: M3a with M3b, and M6a–c with M8a, can run in separate worktrees.
