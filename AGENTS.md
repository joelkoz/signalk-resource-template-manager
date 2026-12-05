# Agent instructions

`signalk-resource-template-manager` is a Signal K server plugin and web app. It
is the reference **template provider** of the Structured Resources contract: it
stores resource templates (custom resource type `templates`) and lets a user
create and edit waypoint templates in a browser.

These instructions are for AI agents and humans who change this code or study
it as an example.

## Read first, in this order

1. `REQUIREMENTS.md` — the authoritative implementation spec and test plan.
   Every behaviour of the provider and the web app is defined there.
2. The contracts it implements:
   - Structured Resources (core contract):
     <https://github.com/SignalK/signalk-server/issues/3407>
   - Structured Waypoints (waypoint profile; `icon`, `icons`, `skIcon`):
     <https://github.com/SignalK/signalk-server/issues/3077>
   - Symbols API:
     <https://github.com/SignalK/freeboard-sk/blob/master/docs/api/symbols-api.md>
3. `README.md` — the user-facing description. Keep developer material out of
   it; it belongs here and in `REQUIREMENTS.md`.

## Repository layout

```text
src/            server plugin (TypeScript → plugin/, CommonJS)
  shared/       the template contract: types, key split, validation, glob, units,
                built-in waypoint ids, views.
                Imported by the server AND the web app — the one place a
                contract rule lives.
web/            React + Vite web app (→ public/)
  src/lib/      pure, DOM-free logic; unit-tested under Node
  src/icons/    Freeboard-SK built-in icons copied for previews (+ NOTICE.md)
assets/         app icon (committed; declared as signalk.appIcon). The web
                build copies it into public/assets/ (vite.config.ts), where
                the admin Webapps page loads it — keep both.
docs/screenshots/  App Store screenshots (declared in signalk.screenshots and
                packed via `files`; the README links them by raw GitHub URL).
                JPEG, fit within 800×600.
test/           node --test suites
plugin/         build output, gitignored — do not edit
public/         build output, gitignored — do not edit
```

## Build, test, run

```sh
npm install
npm run build        # server → plugin/, web → public/
npm run build:server # server only
npm run build:web    # web only
npm test             # build server + type-check web + compile shared/lib + node --test
```

`npm test` must pass on **Node 22 and 24** (the CI matrix). With nvm:
`nvm exec 22 npm test`.

Web development with live reload:

```sh
SK_URL=http://localhost:3000 npm run dev -- --port 5181 --strictPort
```

Vite proxies `/signalk` to `SK_URL` (default `http://localhost:3000`). Log in to
that server's admin UI in the same browser first: the app relies on the
server's session cookie. Point `SK_URL` at a server you own; the dev page writes
templates to it.

To try the plugin in a server, link this checkout into the server's
`node_modules` (`npm link` or a symlink named `signalk-resource-template-manager`),
build, and restart that server.

## Engineering rules

- **Templates are written only through the standard Resources API**
  (`PUT`/`DELETE /signalk/v2/api/resources/templates/<key>`). The web app
  dogfoods the contract. There are no plugin routes. If one is ever needed,
  it must be something the Resources API cannot do, and the reason goes in this
  section.
- **Writes from the web app always pass
  `?provider=signalk-resource-template-manager`.** Otherwise a new key lands in
  whichever plugin registered `templates` first.
- **Validate in the browser before writing.** The server replaces a provider's
  rejection message with a generic 404, so the web app runs the shared
  validator (`src/shared/validate.ts`) and shows its own messages. Never add a
  rule on one side only.
- **Never drop data the editor did not write.** Unknown template members,
  unknown schema keywords, nested/array/`readOnly` properties and icon patterns
  round-trip verbatim (#3407 §1.9). Any change to the schema ↔ form mapping
  needs a round-trip test.
- **An override of a built-in waypoint type never has required fields.**
  `src/shared/builtins.ts` holds Freeboard-SK's built-in ids. The validator
  rejects `required` on such a template (import included), the store drops
  it on load (the file keeps it until the next save), and the editor
  disables Required (`requiredEditable` in `web/src/lib/fields.ts`). The match
  ignores case on purpose (REQUIREMENTS §4.2). Keep the id list in step with
  Freeboard-SK's `BUILTIN_WAYPOINT_TEMPLATES`.
- **Ids are immutable once saved.** Waypoints store the id in `type`;
  renaming it orphans them. "New → Start from" is how a user gets a new id.
- **Saved property names may be renamed, but never silently.** Waypoints
  store values under the property name, so a rename loses that data. A saved
  name stays locked until the user unlocks it, and the editor shows the
  data-loss warning (`unlockedKeyWarning` / `renameWarning` in
  `web/src/lib/fields.ts`) for as long as it is unlocked or renamed.
- **Storage file names are SHA-256 hashes of the key**, never the key itself:
  keys contain `:` (invalid on Windows) and are case-sensitive (collide on
  case-insensitive file systems).
- **A number that holds a physical quantity declares `x-sk-category`**, a
  Signal K Unit Preferences category (`depth`, `speed`, …). The unit is
  implied: the value is stored in the category's base unit and displayed in
  the user's preferred unit for that category. There is no unit keyword —
  don't write, read or special-case one. The category list comes from the
  server; `src/shared/units.ts` holds only the fallback core list and helpers.
- **View rules come from `signalk-template-views`**, the reference
  implementation of #3407 §1.7: validation (`src/shared/views.ts`) and
  rendering (the Preview). Never reimplement a view rule here; a rule the
  package lacks belongs in the package. It is a runtime `dependency`
  because the server's validator `require()`s it.
- **Rendered views are untrusted.** Show them only through `ViewMarkdown`,
  whose options live in `web/src/lib/markdown.ts` (`react-markdown`, raw HTML
  skipped, unsafe URLs filtered) and are tested; never inject rendered
  output as HTML.
- **Unit formulas are parsed, never evaluated as code.** `web/src/lib/formula.ts`
  accepts arithmetic only; no `eval` or `Function`.
- **Symbol images load through `<img src>`.** Never inject SVG markup into the
  DOM.
- **No runtime dependency on any chartplotter's files or URLs.** The built-in
  icon previews are copies (see `web/src/icons/NOTICE.md`).
- Server logging: `app.debug` for tracing, `app.error` for problems; no
  `console.log`. Build scripts write to stderr only (`prepare` redirects the
  build's stdout) so `npm pack --dry-run --json` stays parseable on npm 10.
- Web-app libraries are `devDependencies` (bundled into `public/`). Only
  modules the server `require()`s at runtime go in `dependencies`.
- Keep `"signalk-plugin-enabled-by-default": true`: the plugin needs no
  configuration.
- Do not change the version number in a contributor PR.

## Releasing

The maintainer publishes to npm **by hand**, with 2FA. There is no publish
workflow and no `NPM_TOKEN` secret, so pushing a tag publishes nothing. An
agent never runs `npm publish` and never pushes a tag.

1. A release PR (`chore(release): prepare X.Y.Z for npm`) bumps `version` in
   `package.json` and adds a user-facing `CHANGELOG.md` entry: what the
   release offers, not a commit list. A pre-1.0 caret range (`^0.x.y`) never
   picks up the next minor of `signalk-template-views`, so bump it here when
   the release needs it.
2. After it merges, the maintainer publishes from that exact merge commit,
   once its `SignalK Plugin CI` run is green. The registry score's plugin-CI
   check looks for a CI run on the exact published commit, so publish that
   commit even if `main` has moved on. Publish from a throwaway worktree, so
   the primary checkout stays on `main` and no stale build output (`tsc`
   never empties `plugin/`) reaches the tarball:

   ```sh
   git fetch origin
   git worktree add --detach ../publish <merge-sha>
   cd ../publish
   npm pkg get version         # must be the release version
   npm ci                      # prepare builds plugin/ and public/
   npm publish --dry-run       # read the file list
   npm publish
   cd - && git worktree remove ../publish
   ```

3. The App Store's Changelog tab shows the repo's GitHub Releases when there
   are any, and falls back to the packaged `CHANGELOG.md` otherwise.

## One change, one worktree, one session

- **Keep the primary checkout on `main`, clean and built.** A developer's local
  Signal K server usually loads the plugin by linking that checkout into its
  `node_modules` (see *Build, test, run*). Whatever is checked out and built there
  is what the server runs after its next restart, so it must only ever be
  merged code. Never switch branches in it to do work.
- **Do every change in its own `git worktree`** on a new branch from an
  up-to-date `main`, one change per worktree. Remove the worktree and delete
  the branch once the change has landed on `main`.
- **Start each change in a fresh agent session.** Don't carry one long-lived
  session from change to change. This file and `REQUIREMENTS.md` are the
  project's memory: anything a later session needs to know (a rule, a decision,
  a trap you hit) goes into them as part of the change, never only into a
  session's context.

## Pull requests

- Title: `type(scope): short imperative description`, lowercase, no period
  (`feat(editor): …`, `fix(provider): …`).
- One logical change per PR, with tests for new behaviour.
- `npm test` green on Node 22 and 24 before pushing.

### Local code review before the PR

Before opening a PR (and before requesting any hosted review such as
CodeRabbit), ask the maintainer whether to run a local code review of the
branch. **If you are running unattended, always run it**; don't wait to ask.
A docs-only change has no code to review; skip it.

The review is a second pair of eyes with no stake in the code. The session
that wrote a change reads its own intent into the diff, so the review is done
by someone else:

1. **Commit first.** The review covers commits, not the working tree. Record
   the exact range: the merge base with `main` to `HEAD`. Check that the log
   holds only this change's commits.
2. **Hand it to a fresh reviewer.** Start a separate agent with an empty
   context, on the most capable model available. Make it a code reviewer
   covering correctness, readability, architecture, security and performance.
   Give it only:
   - the checkout path and the commit range;
   - what the change is for: the issue, or a one-line statement of intent, so
     it can judge whether the code does what was asked, not just style;
   - this file and `REQUIREMENTS.md`, as the rules the change must follow.

   **Never give it the author's reasoning**: no design notes, no "I did X
   because Y", no known limitations. They make the reviewer agree with the
   author. It works **read-only**: no edits, commits, pushes or installs. It
   may run `npm test` to check a finding.
3. **Get findings in a fixed shape**, most severe first: severity (Critical,
   Major, Minor or Nit), `path:line`, the problem and the input or state that
   triggers it, the suggested fix, and its confidence. "No findings" comes
   with a list of what was checked. Keep the report outside the repository.
4. **The authoring session triages.** It holds the context, so it verifies
   each finding against the code before acting; the reviewer read the diff
   cold and can be wrong. Every finding gets one disposition:
   - **Fix:** a new commit, never an amend or squash.
   - **Reject:** a one-line reason. Keep it: a hosted reviewer often raises
     the same point, and the rebuttal is already written.
   - **Ask the maintainer:** product or scope calls, not correctness.

   `npm test` must be green again after the fixes.
5. **A second round is the exception.** Review the new commits again only
   when the fixes were substantial: new logic or a changed approach, not nit
   cleanups. Two rounds at most.
6. **Report** one row per finding: severity, location, problem, and its
   disposition (fixed with the commit, rejected with the reason, or the
   question for the maintainer). Questions go first.

This review costs no hosted-review budget, so it runs first and catches the
cheap problems.

### Review needed before merge

Until the 1.0 release, a PR needs **one** review of any kind before it is
merged: this local review **or** a hosted one such as CodeRabbit. A hosted
review is a bonus: don't hold a merge waiting for it or for its rate limit.
If one lands after the merge, still fix or rebut its findings. Revisit this
rule at 1.0.
