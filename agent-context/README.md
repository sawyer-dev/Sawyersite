# Agent context

Tracked plans, decisions, and progress for agent-assisted development. This keeps context in sync across workstations through Git. Agents should read this directory before starting non-trivial work and update it as work proceeds.

## Layout

- `plans/` - one file per initiative, named `YYYY-MM-DD-short-name.md`. Each plan carries its own status and progress checklist.
- `decisions/` - one short file per durable decision, named `NNNN-short-name.md` (what was decided, why, alternatives rejected).

## Conventions

- Plans start with a `Status` line: `proposed`, `in progress`, `done`, or `abandoned`.
- Tick checklist items as steps complete and add a dated line under `Progress log`.
- Record a new decision file when a choice changes architecture, tooling, or hosting. Link it from the plan.
- Never store secrets, credentials, IP addresses, or personal data here. This repository is public.
- Do not rely on agent session memory for anything that another workstation needs. Put it here.

## Index

| Plan                                                           | Status      |
| -------------------------------------------------------------- | ----------- |
| [Self-hosted Fastify API](plans/2026-12-29-self-hosted-api.md) | in progress |

| Decision                                                                |
| ----------------------------------------------------------------------- |
| [0001 API layout and hosting](decisions/0001-api-layout-and-hosting.md) |
