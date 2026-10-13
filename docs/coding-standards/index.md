# Coding Standards

Reusable rules for any TypeScript web project, for developers and AI agents. They name no repository paths, packages or versions; frameworks appear only as examples. Each repository binds these rules to its tools in its own project and package guides.

| Topic | File | Applies to |
| --- | --- | --- |
| General | [general.md](general.md) | All code |
| Naming | [naming.md](naming.md) | All code |
| TypeScript | [typescript.md](typescript.md) | TypeScript and JavaScript |
| Testing | [testing.md](testing.md) | Adding or changing behavior or tests |
| API design | [api-design.md](api-design.md) | RPC/HTTP contracts and their consumers |
| Database | [database.md](database.md) | Schemas, queries, migrations |
| Frontend | [frontend.md](frontend.md) | Web UI |
| Form data flow | [form-data-flow.md](form-data-flow.md) | API/model conversion, form submission and cached models |

## Precedence

- A project or package guide may bind or narrow a rule here; it may not silently contradict it. An intentional exception names the rule, the reason and the removal condition.
- If rules conflict with each other or with a requirement, or a rule proves unworkable, stop and ask the owner.

## Maintaining these documents

- Portability test: a rule belongs here only if another TypeScript project could adopt it unchanged. Otherwise it belongs in a project or package guide.
- One rule, one home. Other documents link to it instead of restating it.
- One imperative rule per bullet, at most two sentences. State the reason when the rule is not obvious.
- Keep implementation status out of these files. Mechanical policy lives in linter, formatter and compiler configuration; document only its reasons and traps.
- Change a rule and the code that follows it in the same change.
