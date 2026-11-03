---
name: conventional-commits
description: Writes Git commit messages in Conventional Commits with a 50-character imperative subject, optional body, and issue footer. Use when the user asks for a commit, a commit message, or Conventional Commits.
---

# Conventional commits

Read the diff before writing the message. Keep the subject on the main change.

The subject completes this sentence: "If I apply this commit, this commit will..."

## Format

```
type(scope): subject

body

footer
```

Leave a blank line between subject, body, and footer. Omit body and footer when they add nothing.

## Subject

- English, imperative present: `add`, not `added` or `adds`.
- Lowercase after the colon.
- No trailing period and no ellipsis.
- At most 50 characters, including the type and scope.

## Scope

Optional. Name the package or module. Use `frontend` or `backend` when the change is only on one side: `feat(frontend): add car filter`, `feat(backend): add car filter`.

## Types

- `feat`: user-facing feature
- `fix`: user-facing bug fix
- `perf`: performance
- `build`: build or package-manager tasks
- `ci`: continuous integration
- `docs`: documentation
- `refactor`: production code change that is not a feature or a fix
- `style`: formatting only
- `test`: tests only
- `chore`: maintenance with no production behavior change

## Body

Use it when the subject is not enough. Explain what changed and why, not how. Wrap lines at 72 characters. Normal punctuation is allowed here.

## Footer

Add an issue reference only when the user gives one: `closes #123` or `Resolves: #123`.

If the change breaks a contract, add:

```
BREAKING CHANGE: short description of what breaks
```

## Examples

```
feat(auth): add JWT authentication
```

```
fix(payment): handle timeout in gateway

Retry when the service does not respond so the
transaction does not fail open.

closes #123
```
