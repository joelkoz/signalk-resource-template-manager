# Requirements: Signal K Waypoint Template Manager

This is the authoritative implementation spec and test plan for
`signalk-resource-template-manager`. It is written for the agents and humans who
build, change or review the plugin. User-facing material belongs in `README.md`.

## 1. Purpose and scope

The plugin is the reference **template provider** of the Structured Resources
contract, plus a web app to create and edit templates.

- **Core contract (Structured Resources):**
  <https://github.com/SignalK/signalk-server/issues/3407>. A *resource
  template* declares, as a JSON Schema, the typed fields a resource's existing
  properties bag contains. A resource opts in by putting the template id in its
  root `type`. Templates are themselves resources of the custom type
  `templates`.
- **Waypoint profile (Structured Waypoints):**
  <https://github.com/SignalK/signalk-server/issues/3077>. Defines the symbol
  members `icon` / `icons` and the `skIcon` drawing hint.
- **Symbols API:**
  <https://github.com/SignalK/freeboard-sk/blob/master/docs/api/symbols-api.md>.
  Defines symbol aliases, roles, and how built-in ids versus qualified aliases
  are persisted.

Read those three documents before changing anything in this repository. Where
this file and a contract document disagree, the contract wins and this file is
the bug.

The plugin:

- registers a read/write resource provider for the custom type `templates`;
- stores templates, and only templates. It never reads or writes the
  structured resources (waypoints) themselves, except a read-only count used for
  change-safety warnings (§7.9);
- ships a responsive web app that edits **waypoint** templates;
- is client-agnostic. It is a Signal K plugin, not a plugin of any one
  chartplotter. Freeboard-SK is its first consumer.

### 1.1 Out of scope for v1

- Editing templates for notes, routes, regions or custom types in the UI. The
  provider accepts them (they are in scope of the contract), the UI lists and
  edits only `resourceType: "waypoints"`.
- Creating overrides of a client's built-in templates (bare ids such as
  `pob`) in the UI. The provider accepts bare ids (from import or a direct
  write), the UI only creates namespaced ids, and an override can never mark
  fields required (§4.2).
- Views other than `detail` and `summary`. Other view names round-trip only
  (§4).
- Validating waypoints against templates (#3407 open question 4).
- Authoring icon patterns (`custom:poi_*`). Patterns round-trip only (§7.6).
- Authoring nested objects, arrays and `readOnly` fields. They round-trip
  only (§7.5).
- A plotter-extension panel. The web app is standalone; its responsive layout
  lets a host open it in a frame (for example through a companion-apps plugin)
  with no extra code.

## 2. Package and runtime

| Item | Value |
|---|---|
| npm name / plugin id | `signalk-resource-template-manager` |
| First npm release | `0.9.0` (published by hand; see AGENTS.md *Releasing*) |
| License | Apache-2.0 |
| Node | `>=22.5.0` (CI matrix: Node 22 and 24) |
| Keywords | `signalk-node-server-plugin`, `signalk-webapp`, `signalk-category-utility`, `signalk-category-chart-plotters`, plus search keywords |
| Enabled by default | top-level `"signalk-plugin-enabled-by-default": true` — the plugin needs no configuration |
| Plugin entry | `plugin/index.js` (compiled from `src/`) |
| Web app | built to `public/`, served by the server at `/signalk-resource-template-manager/` |
| Plugin data | `app.getDataDirPath()` |

Build output (`plugin/`, `public/`) is gitignored and shipped through the
`files` whitelist. `prepare` runs the build with stdout redirected to stderr
(`npm run build 1>&2`) so `npm pack --dry-run --json` stays parseable on npm 10.

The only runtime `dependencies` are modules the plugin `require()`s on the
server: `signalk-template-views`, which the shared validator (§5) calls to
check views (it ships CommonJS as well as ESM). Web app libraries (React,
`@rjsf/*`, `react-markdown`, `remark-gfm`, the `mdast`/`micromark` GFM parser,
Vite) are `devDependencies`: they are bundled into `public/` at build time.

The plugin exposes a JSON schema for its configuration (an empty object in v1;
the plugin has no options). This keeps the registry's "exposes a schema" check
green.

## 3. Repository layout

```text
src/                 server plugin (TypeScript, CommonJS) → plugin/
  index.ts           plugin entry: lifecycle, provider registration
  provider.ts        the four Resource Provider methods
  store.ts           one JSON file per template in the data dir
  shared/            the template contract, imported by BOTH server and web
    types.ts         Template and related types
    key.ts           key <-> (resourceType, id) split/join, id grammar
    validate.ts      validation (errors + warnings), §5
    builtins.ts      built-in waypoint ids and the override rule, §4.2
    glob.ts          icon glob matcher, §7.6
    units.ts         x-sk-category: fallback category list + helpers, §7.4
    views.ts         views (signalk-template-views), worded per view, §5
web/                 React + Vite web app → public/
  index.html
  src/
    main.tsx, App.tsx
    api.ts           Resources API client (§6)
    lib/             pure, DOM-free logic (tested under Node, §9)
    components/      React components
    icons/           copied Freeboard-SK built-in icons + NOTICE (§7.7)
assets/              app icon (committed, declared as signalk.appIcon)
test/                node --test suites
```

`src/shared/` is the single source of the contract rules. The web app imports
it directly (Vite resolves `../../src/shared/...`); the server compiles it into
`plugin/shared/`. Never duplicate a validation rule on one side only.

## 4. The template resource

Shape (from #3407 §1.5 and #3077 §1.3; members this plugin understands):

```jsonc
{
  "resourceType": "waypoints",          // REQUIRED
  "id": "custom:marina",                // REQUIRED, the value a waypoint puts in `type`
  "name": "Marina",                     // REQUIRED, display name
  "description": "Full-service marina", // optional
  "schema": {                           // REQUIRED, JSON Schema over the bag
    "type": "object",
    "properties": {
      "fuelDiesel": { "type": "boolean", "title": "Diesel" },
      "minDepth":   { "type": "number",  "title": "Minimum depth", "x-sk-category": "depth", "minimum": 0 },
      "vhfChannel": { "type": "string",  "title": "VHF channel", "maxLength": 4 },
      "fuel":       { "type": "string",  "title": "Fuel", "enum": ["none", "diesel", "gas", "both"] }
    },
    "required": ["vhfChannel"]
  },
  "summary": ["minDepth", "vhfChannel"], // optional, ordered subset of field names
  "icon": "marina",                      // optional, default symbol (Symbols API ref)
  "icons": ["marina", "custom:poi_*"],   // optional, allowed symbols (globs)
  "includeDescription": true,            // optional, default false (see below)
  "views": {                             // optional, rendered displays (#3407 §1.7)
    "detail":  { "text": "{{#minDepth}}Depth **{{minDepth}}**{{/minDepth}}" },
    "summary": { "text": "{{vhfChannel}}{{#fuelDiesel}} · diesel{{/fuelDiesel}}" }
  }
}
```

`includeDescription` says whether data entry for a resource of this type
offers the resource's own root `description` (which, like `name`, lives at the
resource root, outside the property bag). `true`: offer it. Absent or
`false`: a conforming client leaves the Description field out of its
data-entry form for resources of this type. It never deletes or hides a
description a resource already has; it only does not prompt for one. `name`
is always offered and has no such switch. The editor's **New → Blank**
template starts with `includeDescription: true`; a copy keeps its source's
setting.

`views` maps a view name to `{ "text": <Mustache template>, "format"?:
"text/markdown" }` (#3407 §1.7). `detail` renders the template-data part of a
waypoint's details and `summary` one line for lists and popups; both are
optional, and a client without view support uses `summary` and its own field
display. The view language (tag names, formats, comparisons, `@` members,
escaping) is defined by #3407 §1.7 and implemented by the
`signalk-template-views` package, which this plugin uses for every view rule:
validation (§5) and the Preview (§7.4). It never reimplements them. The
editor authors `detail` and `summary` (§7.4); any other view name, any other
member of a view, and `format` round-trip verbatim.

On the wire the provider adds `$source: "signalk-resource-template-manager"`
and `timestamp` (ISO 8601, last write). Neither is stored from a request body:
the provider strips any incoming `$source` / `timestamp` and sets its own.

**Unknown members are preserved.** Any template member, schema keyword or
property keyword the plugin does not recognise is stored and returned verbatim,
and the editor never drops it on save (§7.10).

### 4.1 Key and id

- Resource key = `<resourceType>:<id>`, split at the **first** colon (#3407
  §1.5). `waypoints:custom:marina` → (`waypoints`, `custom:marina`);
  `waypoints:marina` → (`waypoints`, `marina`).
- `resourceType`: non-empty, matches `^[A-Za-z0-9_-]+$` (so it contains no `:`
  and no path characters).
- `id`: non-empty, no whitespace, no `/`, `\` or NUL, does not start or end
  with `:`, and if it contains `:` the part before the first `:` (the
  namespace) matches `^[A-Za-z0-9_-]+$`. Bare ids (no `:`) are accepted
  (shared vocabulary, §1.1). Comparison is exact and case-sensitive; the
  plugin never normalises an id. The one exception is the built-in override
  check (§4.2), which ignores case.
- Ids created by the UI are `<namespace>:<id>`, entered as two fields:
  - **Namespace**: required, `^[A-Za-z0-9_-]+$`, default `custom`. Any
    namespace is allowed (an organisation or vendor may use its own).
  - **Id**: required, no whitespace, `:`, `/`, `\` or NUL. Until the user
    types in it, it follows the name: the name lowercased, runs of characters
    outside `[a-z0-9]` collapsed to `-`, and leading/trailing `-` trimmed.
    The user's own entry is kept as typed (no case change).
  - A bare id (no namespace) cannot be created in the UI (§1.1).

### 4.2 Overrides of built-in waypoint types

A `waypoints` template whose id is the bare id of a chartplotter's built-in
waypoint type overrides that built-in (#3407 §1.5). The built-ins are
Freeboard-SK's: `waypoint`, `pseudoaton`, `whale`, `pob`, `start-boat`,
`start-pin` (`src/shared/builtins.ts`). The contract leaves "built-in" to
each client and publishes no list, so this one is copied from Freeboard-SK
and must be kept in step with it.

This plugin matches those ids **without case**, which is stricter than
Freeboard-SK: it overrides a built-in only on an exact id. Legacy waypoints
carry mixed-case types such as `pseudoAtoN`. A template with that exact id
is not an override in Freeboard-SK, but it claims those waypoints by exact
match, so the same rule applies to it.

An override **cannot make any field required**. Waypoints of a built-in type
were saved before the override existed, and every untyped or unmatched
waypoint shows as `waypoint`; a required field would make them impossible to
save, and users must be able to add data to them later. Freeboard-SK treats
every field of an override as optional. This plugin enforces the same rule:
validation error 13 on write (including import, §7.10), `required` removed on
load (§6.1), and the editor's Required checkbox disabled (§7.4).

Removing `required` on load changes what every client is served, based on one
client's list of built-ins, which bends §1's client-agnostic stance. It is
kept because the alternative is worse: a hand-edited or copied-in file would
otherwise serve a template that no client can honour.

The Signal K server replaces a provider's rejection with its own generic
error, so a direct `PUT` gets that error rather than error 13's text; the web
app runs the validator first and shows the message itself.

## 5. Validation

`src/shared/validate.ts` returns `{ errors: string[], warnings: string[] }` for
a candidate template and the key it is written under. The provider rejects a
write with any error; warnings are logged with `app.debug` and the write
proceeds. The web app shows both, blocks save on errors, and shows warnings
inline.

Errors (from #3407 §1.6 and §1.9):

1. Body is not a JSON object.
2. Missing `resourceType`, `id`, `name` or `schema`, or any of them of the
   wrong JSON type (`name` must be a non-empty string).
3. `resourceType` or `id` fails the grammar in §4.1.
4. The key does not equal `<body.resourceType>:<body.id>`.
5. `schema.type !== "object"`.
6. `schema.properties`, when present, is not an object.
7. A property name is reserved: matches `^sk[A-Z]`, equals `readOnly`, or, for
   `resourceType: "routes"`, equals `coordinatesMeta`.
8. `schema.additionalProperties` is present and not `true`. (`false` closes the
   bag; a schema object would also constrain it. Absent or `true` only.)
9. `schema.required`, when present, is not an array of strings.
10. `summary`, when present, is not an array of strings.
11. `icon`, when present, is not a non-empty string; `icons`, when present, is
    not an array of non-empty strings.
12. `includeDescription`, when present, is not a boolean.
13. The template overrides a built-in waypoint type (§4.2) and its
    `schema.required` is not empty.
14. A property name in `schema.properties` does not match
    `^[A-Za-z_][A-Za-z0-9_:-]*$` (#3407 §1.8): ASCII letters, digits, `_`,
    `:` and `-`, not starting with a digit, `:` or `-`. Views (#3407 §1.7)
    give `.`, `|`, `@`, whitespace and braces a meaning. The message names the
    property. A name that fails this rule is not also checked against error 7
    or warning 1. The rule covers declared names only: the bag stays open, and
    names in `required`, `summary` or a nested definition are not declared
    fields (warnings 2 and 3 still apply to the first two).
15. `views` breaks a rule of #3407 §1.9, as `validateViews` from
    `signalk-template-views` reports it: `views` is not an object; a view is
    not an object or has no string `text`; a `format` other than
    `text/markdown`; `text` that is not valid Mustache, nests sections more
    than 64 deep, uses a partial or a delimiter change, puts a format in a
    section tag, or uses a comma list outside a section tag or with a
    specifier. The message starts with the view: `Detail view: …`,
    `Summary view: …`, or `View "<name>": …` for any other name. An absent
    `views` is valid.

Warnings:

1. The schema declares a property named `name`, `description` or `type`
   (#3407 §1.6: root metadata stays at the root).
2. A `summary` entry names a field the schema does not declare.
3. A `required` entry names a field the schema does not declare.
4. `icon` is set, `icons` is set, and `icon` matches none of the `icons`
   entries (§7.6 glob rules).
5. A `required` entry is a reserved name (#3407 §1.6: clients remove reserved
   names before validating, so every resource would fail). Replaces warning 3
   for that entry.
6. A property has `x-sk-category` but its `type` is neither `number` nor
   `integer`.
7. A number property's `x-sk-category` is a non-quantity category
   (`dateTime`, `epoch`, `unitless`, `boolean`).
8. A view's tag names a field the schema does not declare (#3407 §1.9), an
   undefined `@` member, an undefined operator, or a format on an `@` member
   (none are defined yet): the warnings `validateViews` reports, named by
   view as for error 15. Tags are checked only once the text parses, so a
   view whose text is not valid gets no warning 8.

The validator is pure (no I/O) and shared by the server and the web app.

**Why the web app must validate before writing:** the server's Resources API
discards a provider's rejection message. A failed `PUT` reaches the browser as
HTTP 404 `Error saving templates resource (<key>)!`, whatever the cause. The web
app therefore runs the same validator before every write and shows its own
messages; a write the server still rejects is reported with the server's generic
message.

## 6. Provider

`app.registerResourceProvider({ type: 'templates', methods })` on **every**
`start()`: the server unregisters a plugin's providers whenever the plugin
stops (disable, restart, configuration save), and registering again replaces
the old entry. The methods resolve the live store lazily and reject while the
plugin is stopped. If the server has no resource provider registry, log and
continue.

| Method | Behaviour |
|---|---|
| `listResources(query)` | All stored templates keyed by resource key. If `query.resourceType` is a string, only templates with that `resourceType`. Other query parameters (`position`, `distance`, `bbox`, `limit`, …) are ignored. |
| `getResource(key, property?)` | The template, with `$source` and `timestamp`. With `property` (dot-separated path, as the server passes it), the value at that path; absent → not found. Not found rejects with an `Error` whose `code` is `'ENOENT'` (the server's not-found convention). |
| `setResource(key, body)` | Strip `$source` / `timestamp`, validate (§5), reject with the first error's message on failure, otherwise store (create or replace) and stamp `timestamp`. |
| `deleteResource(key)` | Remove the template; not found rejects with `code: 'ENOENT'`. |

The server emits a resource delta after a successful write, so other clients
learn about template changes over the WebSocket without polling.

### 6.1 Storage

- One JSON file per template under `<dataDir>/templates/`.
- **File name = lowercase hex SHA-256 of the resource key, plus `.json`.**
  Keys contain `:` (invalid in Windows file names) and are case-sensitive
  (`custom:Marina` and `custom:marina` are different templates, which would
  collide on case-insensitive file systems). Hashing makes every key a safe,
  distinct file name; the key itself is stored inside the file.
- File content: `{ "key": "<resource key>", "timestamp": "<ISO>", "template": { … } }`.
- Writes are atomic: write to a temp file in the same directory, then rename.
- The store loads every file at start into memory and serves reads from
  memory. A file that fails to parse, or whose stored key does not hash to its
  file name, is skipped with an `app.error` log line and left on disk.
- A stored built-in override (§4.2) that still has a non-empty
  `schema.required` (a hand-edited or copied-in file, or one stored before
  error 13 existed) is loaded and served without `required`, with an
  `app.error` line naming the template and the fields. Loading never writes:
  the line repeats on every start until the template is next saved, which
  writes the file without `required`.
- A stored template that fails §5 for another reason (for example a property
  name stored before error 14 existed) is loaded and served unchanged, never
  dropped or rewritten. An `app.error` line on each start names the template
  and its errors and says it cannot be saved until fixed: the provider
  rejects any write that still fails. The web app flags it (§7.2) and shows
  what to fix (§7.4).
- The plugin status line reports the template count.

### 6.2 Plugin lifecycle

- `start()`: open the store, register the provider (once), set status.
- `stop()`: drop the store reference. Provider methods called while stopped
  reject with a "not running" error.
- No plugin routes. Every template operation goes through the standard
  Resources API (§7.1). Add a plugin route only for something the Resources API
  genuinely cannot do, and record the reason in `AGENTS.md`.

## 7. Web app

React + Vite, TypeScript, built to `public/` with Vite `base`
`/signalk-resource-template-manager/` in production and `/` in dev. The root
is wrapped in `<React.StrictMode>`.

### 7.1 Server access

All calls are same-origin, `credentials: 'same-origin'`, relying on the
server's session cookie.

| Purpose | Call |
|---|---|
| List waypoint templates (all providers) | `GET /signalk/v2/api/resources/templates?resourceType=waypoints` |
| List this plugin's templates | `GET /signalk/v2/api/resources/templates?resourceType=waypoints&provider=signalk-resource-template-manager` |
| Create / replace | `PUT /signalk/v2/api/resources/templates/<encoded key>?provider=signalk-resource-template-manager` |
| Delete | `DELETE /signalk/v2/api/resources/templates/<encoded key>?provider=signalk-resource-template-manager` |
| Symbols | `GET /signalk/v2/api/resources/symbols` |
| Unit categories | `GET /signalk/v1/unitpreferences/categories` and `GET /signalk/v1/unitpreferences/custom-categories` |
| Unit preferences | `GET /signalk/v1/unitpreferences/active` |
| Unit definitions (the units a base unit converts to, for views) | `GET /signalk/v1/unitpreferences/definitions` and `GET /signalk/v1/unitpreferences/custom-definitions` |
| Waypoint usage count | `GET /signalk/v2/api/resources/waypoints` |

- Keys are URL-encoded with `encodeURIComponent` (colons become `%3A`; the
  server decodes the path segment).
- **Writes always pass `provider=signalk-resource-template-manager`.** Without
  it a new key goes to the server's *default* provider for `templates`, which
  is whichever plugin registered that type first.
- **Templates from other providers are never edited here.** The app manages
  the templates it hosts: a template is listed and editable only when its key
  appears in this plugin's own listing. Others are not listed (§7.2); they can
  only be the source of *New → Start from*, and their keys count as taken.
  (The server routes a write to an existing key to the provider that owns it,
  so an edit here would land in the other plugin.) The editor keeps a
  read-only mode as a guard: it never writes a key this plugin does not own.
- A 401/403 on a write shows "Log in to Signal K with a user that can write
  resources"; the list stays readable when only writes are refused. A 401/403
  on a read (a server that does not allow anonymous reads) shows "Log in to
  Signal K to see the templates".
- When the symbols or unit-preferences requests fail, the app still works:
  the symbol picker shows only built-in icons, the category picker offers the
  built-in core list (§7.4), and number limits show in each category's base
  unit. When the unit-definitions requests fail, the Insert menu offers no
  unit list and a `{{key|<unit>}}` tag shows the plain display value in the
  Preview.

### 7.2 List view

- One card per waypoint template **hosted by this plugin**: icon preview,
  name, id, property count ("6 properties"). Templates from other providers
  (a plugin that publishes its own, say) are not listed.
- A card whose template fails §5 (stored before a rule existed, §6.1) shows a
  **Needs fixing** badge. It opens in the editor like any other; the editor
  lists the errors and Save stays disabled until they are fixed.
- Actions: **New**, **Import**, **Export** (all of this plugin's templates);
  per card **Edit**, **Delete**, **Export**.
- A banner names any of this plugin's stored templates that are malformed and
  so not listed.
- The page needs two listings, all waypoint templates and this plugin's own
  (`provider=`). If either fails, the page shows the error and keeps what it
  last showed; a failed own listing never shows as an empty list.
- Empty state: a short explanation and a **New** button.

### 7.3 New → Start from

- Choices: **Blank**, or a copy of any waypoint template on the server (own
  or another provider's, though only own ones are listed, §7.2). No predefined gallery. On a fresh install only *Blank* exists.
- The user enters a **Template name** (the template `name`), a namespace
  (default `custom`) and an id, which follows the template name until typed
  (§4.1). The UI labels the template `name` "Template name" everywhere. If the key already exists in the
  merged listing, create and save are blocked with "A template with id
  `<id>` already exists — choose a different id."
- A source is **another provider's** when its key is not in this plugin's
  own listing (the rule the list and editor use, §7.2), not by its
  `$source`.
- Picking another provider's template fills in defaults, which the user may
  edit before Create: the Template name is the source's name with one
  trailing "(…)" removed plus " (Custom)" ("Marina (ActiveCaptain)" →
  "Marina (Custom)"), and the id is the source's id after its namespace,
  under `custom` (`actcapt:marina` → `custom:marina`). Characters an id part
  may not hold become "-", and a taken id gets "-2", "-3", … A chartplotter
  offers templates by name, so the copy is easy to tell from the original.
  The id then no longer follows the name.
- Defaults only replace a name and id the user has not changed: empty, or
  exactly the defaults last filled in. A typed name or id is never
  overwritten. Picking Blank or an own template again clears untouched
  defaults. Copies of this plugin's own templates get no defaults. The rules
  are `copyDefaults` / `untouchedByUser` in `web/src/lib/templates.ts`.
- A copy takes every member of the source except `id`, `name`, `$source` and
  `timestamp`; it gets the new name and id. A copy of **another provider's**
  template also drops the flags that describe that provider's own data:
  - `readOnly: true` from each of its properties: there the flag marks values
    that provider writes, and in the user's own template nobody would, so the
    fields could never be filled in (and the editor would show them as locked
    rows). Nested definitions are copied as they are.
  - `userCreatable: false`: there it means only that provider creates such
    waypoints, so a chartplotter leaves the template out of its list of
    templates to create a waypoint from. The user's copy must be offered.
  - `description`: it describes that provider's data (ActiveCaptain's says
    "community data, read-only"), which is no longer true of the copy. The
    copy starts with an empty description for the user to write.

  A copy of one of this plugin's own templates keeps its flags. The namespace still defaults to
  `custom`, not the source's. This also covers
  "Duplicate" and "change an id".

### 7.4 Editor

Two panes side by side on desktop (≥ 900 px), stacked on narrower screens,
usable at 360 px wide. The editor bar holds, left to right, **Preview**, the
**Form / JSON** toggle (§7.8), **Cancel** and **Save**; they are always
visible.

A disabled **Save** says why (`saveBlocker` in
`web/src/lib/editorState.ts`). Its tooltip, also read by screen readers,
gives the reason: "No changes to save", or "Fix the N problems marked in red
to save" (errors come first). While the form has errors, a **⚠ N problems**
button sits beside Save, visible on touch screens too, and jumps to the
first one: it scrolls to and
focuses the list above the panes, or the view box whose problem it is when
only view boxes have errors. Without it, a user editing a view at the bottom
of a long template sees Save stay disabled with the reason far out of sight.
The JSON tab checks on Save instead (§7.8), so its errors never disable the
button.

**Pane 1 — Details**

- Template name (the template `name`; required; editable at any time).
- Namespace and Id: editable until the first save (same rules as §7.3; the
  id still follows the name until typed), then locked and shown read-only as
  `<namespace>:<id>` with a note that waypoints store it. In the JSON tab an
  unsaved template may set any namespaced `id`.
- Resource type: fixed `waypoints`, shown read-only.
- Description (optional, multi-line).
- Icons (§7.6).

**Pane 2 — Properties**

An ordered list of property rows (one per field of the waypoint's details).
The order of rows is the order of `schema.properties` (= form order). Rows
reorder by drag and by keyboard (move up / move down buttons, for touch and
accessibility). Dragging reorders live: the dragged row takes a neighbour's
place as soon as the pointer crosses that neighbour's middle. Dropping
outside the list or pressing Escape puts the rows back as they were.

The list opens with two fixed, greyed-out entries, **Waypoint Name**
("`name` · Text") and **Waypoint Description** ("`description` · Text"): a
reminder that every waypoint has these at its root, outside the property bag,
whatever its template. They are not properties of the template, cannot be
moved, and nothing can be dragged above them. In place of the expand/collapse
chevron each has a checkbox saying whether data entry offers it:

- Waypoint Name: always ticked and disabled (the name is always offered).
- Waypoint Description: bound to `includeDescription` (§4). Ticking writes
  `true`; unticking removes the member (absent means false). An untouched
  checkbox leaves the stored member exactly as it was.

Each row's editor expands and collapses from its header. A collapsed row shows
its label, property name, kind and whether it is required, plus a ⚠ marker
when it has a problem. When a saved template opens, every row is collapsed; a
new template (blank or a copy) and an added property start expanded. A row
keeps its state across a save. The state is never stored.

Each row, in this order: **label** (`title`), **property name** (the key),
**description**, **kind**, the kind-specific settings below (directly under
the kind), and last, on one line, **required** and **show in summary**:

| Kind | Writes | Extra settings |
|---|---|---|
| Text | `type: "string"` | optional max length → `maxLength` |
| Choice | `type: "string"`, `enum` | the choice list: add, edit, delete, reorder; at least one choice, no duplicates, no empty choice |
| Number | `type: "number"` | category → `x-sk-category`; optional min / max → `minimum` / `maximum` |
| Whole number | `type: "integer"` | optional min / max |
| Yes/No | `type: "boolean"` | — |
| Date and time | `type: "string"`, `format: "date-time"` | — (a note says the value is an ISO 8601 timestamp shown in local time) |

- **Add property** collapses the row that was last (if expanded), then
  appends an expanded row with an empty label (property name `field`, or
  `field2`, … if taken) and puts the cursor in its Label.
- Property name: derived from the label as camelCase of its ASCII letters and digits
  ("Minimum depth" → `minimumDepth`, "VHF channel" → `vhfChannel`) while the
  field is unsaved, until the user types a property name (keys of a copied
  template never follow the label); editable while unsaved. A Whole number
  row shows the category its saved definition has (it keeps it but does not
  author one). Once saved it no longer follows
  the label and is **locked**: a padlock button left of the input unlocks it
  for renaming. Clicking the padlock again locks it and restores the saved
  name. Saving locks every saved name again; the lock state is never stored. A typed key (on a new field, or a saved one the user renames) must
  be unique within the template, follow the name rule (§5 error 14; for
  example `seamark:harbour:category` and `marker-color` are allowed), and not
  be reserved (§5 error 7); `name` / `description` / `type` give a warning.
  The rule's message shows under the input. An unchanged saved key is checked
  against the name rule only (`rowKeyError` in `web/src/lib/fields.ts`): one
  stored before the rule existed shows the error on its row (on a row the form
  cannot edit too) and blocks Save until the field is renamed, in the form or
  the JSON tab, or deleted. The editor's error list shows the validator's
  message for it once, not a second copy from the row.
- Unlocking a saved property name shows, under the field: "Renaming
  “`<old>`” loses any data waypoints stored under it." Once the name differs,
  that becomes, under the field and in the editor's warning list: "Renamed
  from “`<old>`”: any data waypoints stored under “`<old>`” will be lost."
  (Waypoints keep the old key in their bag, but the template no longer
  describes it.) Changing it back, or locking it, clears the rename.
- Required writes the key into `schema.required`; unchecking removes it. For
  a built-in override (§4.2) every Required checkbox is disabled (unless a row
  is somehow already required, so it can be cleared), with one line under the
  Properties heading: "Fields of a built-in waypoint type are always
  optional". The rule is `requiredEditable` in `web/src/lib/fields.ts`.
- Show in summary writes `summary` **in field order**: toggling rebuilds
  `summary` as the summary-flagged fields in their current row order.
  `required` is rebuilt the same way. A list whose members did not change
  keeps its original order, so an untouched template round-trips exactly;
  entries naming no declared field are kept at the end.
- Min ≤ max when both are set. Integer min/max must be integers.
- A property the editor cannot author is shown as a locked row ("edit in
  JSON"): a `type` that is not one of the kinds (nested `object` /
  `array`, a type list, none), `readOnly: true`, an `enum` that is not a list
  of strings on a string, or a keyword that changes what the value is
  (`format`, `const`, `oneOf`, `anyOf`, `allOf`, `not`, `$ref`, `if`,
  `items`, `properties`). The exception is `format: "date-time"` on a string
  with no `enum` and no other such keyword: that is the Date and time kind.
  Any other `format` (`date`, `uri`, …) stays locked. It keeps its
  position and its full definition on save, and it may still be reordered or
  deleted.
- For an authored kind, keywords the row does not manage (for example
  `pattern` on a Text field, `default`, `examples`, `x-` keywords) are kept
  untouched on save.
- Changing a field's kind removes the kind keywords (`maxLength`, `enum`,
  `minimum`, `maximum`, `x-sk-category`, `format`) the new kind does not
  manage. Changing to Date and time also removes `pattern` and `minLength`,
  which no timestamp is written to meet. Every row reads its stored limits
  (`maxLength`, `minimum`, `maximum`) whatever its kind, so a limit kept
  through a kind change shows in the row (a `maxLength` on a date-time
  switched to Text, say), and a limit the user clears stays cleared, before
  or after a kind change.

**Number categories and units.** A number that holds a physical quantity
declares `x-sk-category`: a Signal K Unit Preferences category such as
`depth`, `speed` or `temperature`. The unit is implied by the category: the
value is stored in that category's base unit, and clients display it in the
user's preferred unit for that category. There is no unit keyword; the
template never names a unit.

- The Number row's **category** picker lists, in this order:
  1. the server's core categories: `coreCategories` from
     `GET /signalk/v1/unitpreferences/categories`, in the server's order;
  2. the user's custom categories: the keys of
     `GET /signalk/v1/unitpreferences/custom-categories`;
  3. **(none)** — a plain number; no `x-sk-category` is written.

  Categories that are not numeric quantities are left out: `dateTime`,
  `epoch`, `unitless`, `boolean`. (`dataSize`, base unit bytes, is a
  quantity and is offered.)
- Each entry shows the category's base unit beside its name, for example
  "Depth — m", "Volume rate — m3/s", "Memory — MB". A core category's base
  unit comes from `categoryToBaseUnit`; a custom category's from its
  definition in `custom-categories`. Core names are shown humanised
  ("volumeRate" → "Volume rate"); custom names are shown as written.
- The list is fetched live each time the editor opens. When the categories
  request fails, the picker offers a built-in list of the core numeric
  categories and their base units (`FALLBACK_CORE_CATEGORIES` in
  `src/shared/units.ts`, matching the server's `categories.json`); a failed
  custom-categories request adds nothing.
- `src/shared/units.ts` holds only that fallback list, the set of
  non-quantity categories, and helpers (build the picker list from the two
  responses, label a category, classify a stored value). There is no
  quantity → unit table.
- Min and max are **shown and entered in the user's preferred unit** for the
  field's category, converted with that category's `formula` /
  `inverseFormula` from `GET /signalk/v1/unitpreferences/active`, and stored
  in the base unit. When the active preset has no entry for the category (a
  custom category the preset does not cover, for example), min and max are
  shown in the base unit with the base-unit symbol.
- Formulas are evaluated by `web/src/lib/formula.ts`, a small parser for
  numbers (including exponent notation), the variable `value`, `+ - * / ^`,
  unary minus and parentheses. No `eval`, no `Function`. A formula outside
  that grammar (the server's duration formatters, for example) makes the field
  fall back to base-unit display with the base-unit symbol.
- A field whose `x-sk-category` is not in the picker list is kept as it is:
  - not known to the server: shown as "Unknown category (`<name>`)";
  - known but not a quantity (`boolean`, say): shown as
    "Not a quantity (`<name>`)".

  In both cases min and max are shown and entered in raw stored units,
  unconverted, and the category is not changed unless the user picks a new
  one.
- When the categories request has failed, a custom category stored on a field
  shows as "Unknown category" until the list loads; it is still kept.
- Whole number rows have no category picker. An `x-sk-category` already on an
  integer property (written by another tool) is kept, shown read-only beside
  the kind, and that row's min/max are shown in raw stored units.
- Nothing reads, writes or special-cases any other unit keyword. Any other
  `x-` keyword on a property is kept untouched under the round-trip rule
  (§7.5).

**Views** (#3407 §1.7)

Below the two panes, full width: a **Views** section with a monospace text
box headed **Detail View Template** (ten lines, resizable) and one headed
**Summary View Template** (two lines). Both are optional. Under each heading,
above its box: "Enter Markdown to display data. Leave blank to use default
output."


- A box shows its view's `text`; a view that is absent, is not an object or
  has no string `text` shows an empty box. An empty box means no view: a box
  changed to nothing but whitespace removes that view (a blank Summary view
  would stop clients falling back to the `summary` fields), and `views` goes
  when no view is left. A stored view whose text is only whitespace is kept
  while its box is untouched. Editing a
  box sets only that view's `text`: `format` is never written (it defaults to
  `text/markdown`), and a `format` or any other member already on the view,
  and every other view name, are kept. A box the user has not changed leaves
  its view exactly as stored.
- Each box has an **Insert** menu, so an author never types a field name:
  - **Field**: a list of the declared fields a view can name (§1.8 names;
    `object` and `array` fields are left out, since views render them empty),
    shown as `Title (key)`. For the chosen field: **Value** (`{{key}}`, in the
    user's units, a choice by its title), **Number only** for numbers
    (`{{key|value}}`), **Stored value** (`{{key|raw}}`), and, for a number
    with a known `x-sk-category`, a unit list and **In this unit**
    (`{{key|<unit>}}`). The units are the ones Unit Preferences offers for the
    category's base unit (`GET /signalk/v1/unitpreferences/definitions`, with
    `/custom-definitions` added), listed by symbol and long name; the list
    starts on the user's preferred unit for the category.
  - **Section** for the chosen field: **If it has a value** (**If yes** for a
    yes/no field) wraps the selected text in `{{#key}}…{{/key}}`; **If it
    equals** wraps it in `{{#key|eq:<value>}}…{{/key|eq:<value>}}`, the value
    picked from the field's choices (`enum`, or `oneOf`/`anyOf` `const`s;
    `true`/`false` for yes/no) or typed for any other field (trimmed; a brace
    or line break is refused). A value a tag cannot test exactly (a choice
    with spaces around it, which §1.7 trims) disables the button. With
    nothing selected the empty section goes at the cursor, with the cursor
    inside it.
  - **Waypoint**: the `@` members: name, description (inserted raw,
    `{{{@description}}}`, to keep its Markdown), position, latitude,
    longitude, template name.
  The `@` member list comes from the package's `MEMBERS`. The menu closes on
  a choice, Escape (focus returns to its button) or a click outside it; the
  text goes in at the cursor (replacing a selection), and the cursor ends
  after it.
- **Generate** (Detail only; disabled while the template has no field a view
  can name) writes a starting view: a two-column GFM table of every such
  field, labelled by title (or key). Each row sits in its own section, so a
  field with no value (a yes/no field that is not Yes) has no row, and the
  header row in one section over a comma list of every field, so a waypoint
  with no values shows no table. Every line break starts a row on a line
  that also holds text, so Mustache's standalone-tag rule never removes one.
  A label is Markdown-escaped and its braces backslash-escaped, so a title
  can never open a tag. If the Detail box is not empty, a confirm dialog asks
  before replacing its text.
- The validator's view problems (error 15, warning 8) for `detail` and
  `summary` show under their box, errors in red and warnings in amber, and
  are left out of the list above the panes. Errors block Save; warnings do
  not. Problems with any other view name, or with `views` itself, stay in
  the list above the panes. The lists under a box are tied to it with
  `aria-describedby` and are not live regions (their messages change with
  every keystroke).

**Preview popup**

The **Preview** button opens a popup (closed with **Close** or Escape). In the
JSON tab it previews the JSON text as typed, or says why it cannot. A long
form used to push the rendered output out of sight, so the popup splits what
the user types from what it renders, in two tabs:

- **Input**: the Name and Description boxes and the Details form.
- **Output**, top to bottom: **Fill in sample values**, then a
  **Chartplotter listing** group box (the waypoint card with its summary
  line), then, when the template has a `detail` view, a **Detail view**
  group box. The card comes first because it is short and every template
  has one; the Detail view, which can be long, follows it.

The tab bar sits at the top of the popup, above the one-line hint, and stays
there while a long panel scrolls. It follows the WAI-ARIA tabs pattern: a
`tablist` of two `tab` buttons, each `aria-controls` its `tabpanel`, which is
`aria-labelledby` the tab. Only the selected tab is in the Tab order (roving
`tabindex`); Left and Right arrows move to the other tab and wrap, Home and End
go to the first and last, and moving selects the tab at once (automatic
activation). The bar's logic, ids and default live in
`web/src/lib/previewTabs.ts`; arrows with Alt, Ctrl or Cmd are left to the
browser. Switching tabs scrolls the popup back to its top, and a field
focused from below scrolls clear of the bar (`scroll-padding-top`). Both
panels stay mounted, the hidden one with `hidden`, so switching never loses
what the form holds; neither panel is a Tab stop itself, since each starts
with a control. The bar fits at 360 px wide.

- **The first opening shows Output**: it is what the popup is for, and with no
  values yet it shows the empty-view notice and Fill in sample values right
  there.
- **The selected tab is scratch state, like the form data**: kept while the
  editor is open, so the next opening shows the tab last used, and reset when
  the editor closes.
- **When the Details form cannot render the schema** (valid JSON the form
  library rejects, such as a `$ref` to a missing definition), the message
  saying why shows under the tab bar, on both tabs, so opening on Output
  never hides it; the Input tab keeps the Name and Description boxes.
- **When the JSON cannot be previewed** (invalid JSON, or not a template),
  there is nothing for either tab to show, so the popup shows no tab bar:
  only the hint and the message saying why. The selected tab is kept for
  when the JSON is valid again.

Typing in the popup never moves the focus out of the field being typed in.

- The **Details form** exactly as a client renders it from the schema, using
  `@rjsf/core` with `@rjsf/validator-ajv8` (the same form library as the
  Signal K admin UI). It renders the current, unsaved schema.
- Each field shows its label, then its input, then its description (if
  any), then any validation message.
- Above the template's properties, a **Name** box (placeholder "Waypoint
  name") and, only when `includeDescription` is `true`, a two-line
  **Description** box (placeholder "Waypoint description"), neither with a
  description of its own, stand in for the
  waypoint's root `name` and `description`, which every waypoint has whatever
  its template. They are not template properties and are never written to the
  template; the waypoint card shows the Name as the sample name.
- Number fields with a known `x-sk-category` use a custom widget that shows
  and accepts the value in the user's preferred unit for that category, with
  the unit symbol, and keeps the form data in the base unit — what a
  conforming client is expected to do. Fields with an unknown or
  non-quantity category, or none, and all Whole number fields (whose limits
  the editor shows raw), use the plain number widget.
- On the Output tab, a **waypoint card**: the default icon, the Name typed
  on the Input tab (or "Sample waypoint"), the template name, and the
  summary line from `renderSummary` (`signalk-template-views`): the
  `summary` view when it
  renders, otherwise the `summary` fields' values joined by " · " (empty
  values and false yes/no fields left out, a true yes/no field by its title),
  as a chartplotter using the package shows it. The Markdown is reduced to
  plain text on one line (raw HTML dropped, an image by its alt text) and
  cut off with an ellipsis when it does not fit. Hovering it says whether
  it came from the view or the fields.
- **Views render from the popup's scratch values** and the editor's unsaved
  view text, and update as either changes. The sample waypoint is a Point
  at a fixed position, so `@position` shows something, with the Name and
  Description typed on the Input tab (an empty Description is left out).
  Values are formatted as the form shows them: a number with a known category in the
  user's preferred unit with its symbol (`{{key|value}}` without the symbol),
  `{{key|<unit>}}` converted with that unit's Unit Preferences formula (a
  unit the category does not offer shows the plain display value), whole
  numbers and numbers without a known category as entered, date-times in
  local time, positions in degrees and decimal minutes (`50° 45.558′ N,
  001° 17.730′ W`).
- **Detail view**: the `detail` view rendered with `renderView` and shown as
  GitHub-Flavored Markdown. Rendered output is untrusted (#3407 §1.7): it is
  rendered with `react-markdown` (no HTML strings), raw HTML is dropped, and
  link and image URLs pass its URL filter (`javascript:` and other unsafe
  schemes are removed); a link or image left without a URL shows as plain
  text (an image by its alt text), and links open in a new tab. Images with
  a safe URL load, as a chartplotter rendering the view would load them.
  The options live in `web/src/lib/markdown.ts`. When the view fails to
  render, the box says why, in words, and that a chartplotter shows its own
  list of fields instead. When the view does not print `@description` and a
  Description was typed, a note says the chartplotter shows the description
  too.
- Date and time fields use the form library's own date and time picker,
  which keeps the form data as an ISO 8601 timestamp in UTC.
- The preview's form data is scratch state: it is kept while the editor is
  open, so values typed in one opening are there in the next, and is never
  saved.
- **Fill in sample values**, at the top of the Output tab, puts a sample
  value in every empty field (`withSampleValues` in `web/src/lib/views.ts`)
  and, when the Description box is offered and empty, a sample description.
  A value already entered is kept, a No included. A choice takes its first
  value, yes/no is Yes (so its section shows), a number is 1 moved inside its
  min and max (stored in the base unit, so shown converted), a date-time a
  fixed time, `uri`/`email`/`date`/`time` formats a fixed example, and text
  "Sample <title>" cut to its maximum length. A field with no made-up value
  sure to pass (a `pattern`, another `format`, `exclusiveMinimum`,
  `exclusiveMaximum` or `multipleOf`, a minimum length the text does not
  reach, an integer range with no whole number, an object or array) is left
  empty. The popup stays on Output, so the views fill in where the user is
  looking; the values show on the Input tab.
- The scratch values start empty, and a view usually puts each row in a
  section for its field (Generate does, so empty fields show no row). Such a
  view renders to nothing, which looks like a broken preview. So when the
  Detail view renders without error but shows nothing a reader would see (no
  text and no image, `rendersBlank`), its box says so in place of the empty
  output: "The Detail view shows nothing for these values. Enter values on
  the Input tab, or use Fill in sample values." The note about the
  description still shows above it when it applies.

### 7.5 Fields the editor does not author

Preserved verbatim, never dropped (#3407 §1.9): nested `object` / `array`
properties, `readOnly` properties, unknown keywords, unknown template members,
and `schema` keywords other than `type`, `properties` and `required` (for
example `$schema`, `title`, `description`, `x-` keywords).

### 7.6 Icons

Two settings, matching the two template members (#3077 §1.3):

- **Allowed icons** (`icons`): radio **Any** (member absent) / **Only these**
  (a picked list). One entry means *fixed*, several *constrained*; the UI
  explains the effect next to the control.
- **Default icon** (`icon`): with *Only these*, a choice among the allowed
  list's concrete entries; with *Any*, a free choice from the picker. A
  default that only a pattern allows (`icons: ["custom:poi_*"]`, `icon:
  "custom:poi_marina"`, valid per #3077 §1.3) is kept, shown selected, and
  does not block saving; "Pick at least one allowed icon" applies only to an
  empty list. The
  editor requires a default icon before save: it is what a template-unaware
  client draws (written to `skIcon` by providers of structured waypoints).

**Picker sources**

1. **Built-in icons** — the Freeboard-SK waypoint pin (`waypoint`) and the 20
   POI icons (`anchorage`, `boatramp`, `bridge`, `business`, `dam`,
   `dive-site`, `dock`, `ferry`, `fuel`, `hazard`, `inlet`, `lock`, `marina`,
   `navigation-structure`, `notice-to-mariners`, `radio-call-point`,
   `transhipment-dock`, `tunnel`, `turning-basin`, `waterway-guage`). Stored
   as **bare ids** (shared vocabulary), so each client draws its own icon and
   a provider override applies automatically. The AtoN, whale, POB and
   start-boat / start-pin icons are **not** offered.
2. **Symbols API** — symbols whose `roles` include `waypoint` by default; a
   **Show all** toggle lists every symbol whatever its roles. Any namespace may
   be picked. A picked symbol is stored as its first `custom:` alias if it has
   one, otherwise its first alias.

**Preview images**

- A built-in id renders the copied SVG from `web/src/icons/`, **unless** the
  Symbols API has a symbol carrying the alias `fsk:<id>`, in which case the
  preview shows that symbol's `url` (that is what Freeboard-SK draws).
- A qualified alias renders the matching symbol's `url`; an unresolvable one
  shows a neutral "missing symbol" placeholder with the reference text. Never
  drop it.
- Symbol images load with `<img src>`; SVG is never injected into the DOM.

**Patterns (round-trip only).** An `icons` entry containing `*` is a glob
(`*` the only wildcard; with `:` it matches the full `namespace:id`, without
it matches the id in any namespace). v1 does not author patterns. Existing
patterns are shown as read-only chips ("pattern, edit in JSON"), kept in their
original position in `icons` on save, and never removed by the picker. When a
template has patterns, the *Any* radio is disabled (switching to *Any* would
drop them); the user removes them in the JSON tab. The glob matcher in
`src/shared/glob.ts` is used only for validation warning 4.

### 7.7 Copied Freeboard-SK icons

- The 21 SVGs are copied from Freeboard-SK (`src/assets/img/poi/*.svg` and
  `src/assets/img/waypoints/waypoint.svg`) into `web/src/icons/`, and the id
  list into `web/src/lib/builtinIcons.ts` (with each icon's display label,
  plus scale/anchor for the card preview: POI 0.65 / [1, 37], pin 1 / [12, 24]).
- No runtime dependency on Freeboard-SK's files or URLs.
- Freeboard-SK is Apache-2.0. `web/src/icons/NOTICE.md` records the source
  repository, the commit copied from, and the license; `README.md` carries a
  one-line attribution.

### 7.8 JSON tab

- Shows the template as pretty-printed JSON (without `$source` / `timestamp`).
- Editable (only own templates are opened, §7.2).
- Saving parses and validates (§5); parse errors and validation errors keep
  the user on the JSON tab with the messages shown. Switching back to Form
  parses too, but is blocked only by what the form cannot hold: a parse
  error, a value that is not a usable template, a changed `resourceType` or
  locked id, or a bad new id. Other validation errors go with the user to
  the form, which lists them and keeps Save disabled, so a stored template
  that breaks a rule (§6.1) can be fixed with the form's rename and delete
  controls.
- `resourceType` and `id` cannot be changed here after the first save (an
  attempt is a validation error in the UI: "id is locked; use New → Start
  from").
- `views` round-trips verbatim through the JSON tab and back to the form:
  view names the editor has no box for, a view's `format` and any other
  member of a view stay as written. An invalid view (error 15) does not block
  the switch to Form; its box shows the error.

### 7.9 Change safety

- **Delete template**, **delete a field**, or **change a field's kind** on a
  saved template: confirm dialog stating the count of waypoints whose `type`
  equals the template id, worded "at least N waypoints use this template"
  (providers that answer only positioned queries are not counted). If the
  count request fails, the dialog says the count is unavailable and still
  allows the action.
- The dialogs explain that existing waypoints keep their data (the bag is
  open); a deleted field's values simply stop being described.
- Ids are locked, so a template never orphans its waypoints. Saved property
  names may be renamed, with the data-loss warning in §7.4.
- Leaving the editor with unsaved changes asks for confirmation.

### 7.10 Import and export

- **Export** downloads a `.json` file whose content is a listing-shaped object
  `{ "<key>": template, … }` without `$source` / `timestamp`. Export from the
  list toolbar exports all of this plugin's waypoint templates; per-card
  export exports one.
- **Import** accepts a listing-shaped object, a single template object, or an
  array of templates. Each template is stripped of `$source` / `timestamp` and
  validated. The import dialog lists each one with its status: new, replaces
  an own template, conflicts with another provider's template (skipped), or
  invalid (with errors). A built-in override that marks fields required is
  invalid (error 13); import does not strip `required` for the user. A
  property name outside the name rule (error 14) is invalid too; import does
  not rename it. So is a template whose views break error 15. Valid `views`
  are imported verbatim. The user confirms; replacements need an explicit
  per-item tick.
- Import writes each accepted template with `PUT` and reports per-item
  success or failure.

### 7.11 Look and feel

- Follows the Signal K admin UI's light/dark preference via
  `prefers-color-scheme`.
- No external fonts or CDNs; everything is bundled.
- Every control reachable by keyboard; labels on all inputs.

## 8. Engineering rules

- Server code: no `any`; `strict` TypeScript.
- Only the Resources API for template CRUD (§6.2).
- Never drop data the editor did not write (§7.5, §7.6).
- `console.log` is not used on the server: `app.debug` for tracing,
  `app.error` for problems.
- Build scripts log to stderr only.
- No version bumps in contributor PRs; maintainers own versioning.

## 9. Test plan

`npm test` builds the server, compiles `src/shared/` and `web/src/lib/` to a
throwaway CommonJS directory (`tsconfig.test.json` → `.test-build/`), and runs
`node --test test/`. It must pass on Node 22 and 24.

### 9.1 Contract (`src/shared/`)

- `key`: split at the first colon (`waypoints:custom:marina`,
  `waypoints:marina`, `notes:a:b:c`); join is the inverse; reject empty parts,
  `resourceType` with `:`, ids with whitespace, `/`, `\`, NUL, leading or
  trailing `:`, bad namespace characters.
- `builtins`: the id list matches Freeboard-SK's; an override is a
  `waypoints` template with a built-in bare id in any case, never a
  namespaced id, another bare id or another resource type; stripping
  `required` keeps every other member and does not modify its input.
- `validate`: one test per error 1–15 and warning 1–8 in §5; a valid template
  produces no errors and no warnings; `additionalProperties: true` and absent
  both pass; `coordinatesMeta` is an error for routes only; `skipper`,
  `skiff`, `sky` are not reserved; `skIcon`, `skType` are. Error 14 rejects
  `.`, `|`, `@`, whitespace, braces, non-ASCII letters, an empty name and a
  leading digit, `:` or `-`, naming the property once; it accepts
  `seamark:harbour:category`, `ac:reviewScore`, `marker-color` and a leading
  `_`; it ignores names in `required`, `summary` and nested definitions.
  Error 15 covers each rule (not an object, a view not an object, no string
  `text`, a bad `format`, invalid Mustache, a partial, a delimiter change, a
  format in a section tag, a comma list outside a section) with its message
  naming the view; warning 8 an undeclared field and an unknown `@` member.
  Valid views, a `format` and an unknown view name pass with no warnings.
  Every ActiveCaptain template in `test/fixtures/` (generated by
  `signalk-activecaptain-structured`, detail and summary views included)
  validates with no errors and no warnings.
- `views`: `viewProblems` says which view each issue is in, including a view
  name that contains a dot or ends in `.text` or `.format`.
- `glob`: `custom:poi_*`, `poi_*` ≡ `*:poi_*`, exact match, no regex
  metacharacter leaks.
- `units`: the picker list keeps the server's core order and appends custom
  categories with their own base units; non-quantity categories (`dateTime`,
  `epoch`, `unitless`, `boolean`) are left out and `dataSize` is kept; a
  failed or malformed categories response falls back to the built-in core
  list, which contains no non-quantity category; a malformed custom response
  adds nothing; labels humanise core names and keep custom names; a stored
  value classifies as none / known / not a quantity / unknown.

### 9.2 Provider and store

- Create, get, replace, delete round trip; `timestamp` changes on replace;
  `$source` / `timestamp` in a request body are ignored.
- `listResources({ resourceType: 'waypoints' })` filters; no query returns all;
  unknown query keys are ignored.
- `getResource` with a property path returns the nested value; unknown key and
  unknown path reject with `code: 'ENOENT'`; `deleteResource` of an unknown key
  rejects with `code: 'ENOENT'`.
- Every validation error rejects `setResource` and leaves storage unchanged,
  an invalid view included; a view warning is logged and the write proceeds.
- Unknown members and keywords survive a write and read verbatim, `views`
  included (a `format`, an unknown member of a view, an unknown view name).
- File names: keys differing only in case map to different files; a key with
  colons produces a hex file name; reload from disk reproduces the same
  listing; a corrupt file and a file whose key does not match its name are
  skipped, not fatal.
- Writes are atomic (no partial file left on a simulated failure of the write
  step).
- A stored built-in override with `required` loads without it, logs once
  (saying the next save removes it), and its file is unchanged; a namespaced template keeps its `required`.
  `setResource` of an override with `required` rejects.
- A stored template with a property name outside the name rule (§5 error 14)
  loads and is served unchanged, logs one line naming it and its error, and
  its file is unchanged; a valid template logs nothing. `setResource` with
  such a name rejects.
- Provider methods reject cleanly while the plugin is stopped. After the
  server unregisters the plugin on stop, the next start registers the
  provider again and the templates are served (two restart cycles).

### 9.3 Web app logic (`web/src/lib/`)

- `slug`: name → slug cases (spaces, punctuation, accents, empty result).
- `templateId`: namespace defaults to `custom`; the id follows the name until
  typed, then stays; a draft from an existing id (bare id → empty namespace);
  namespace and id errors.
- `fieldKey`: label → key cases; collision handling within a template; a
  typed key follows the name rule (`.`, `|`, a leading `-` or `:` refused;
  `seamark:harbour:category`, `marker-color`, a leading `_` allowed).
- `rowKeyError`: an unchanged saved key outside the name rule is an error
  until renamed or deleted; an unchanged valid saved key is never one;
  a renamed key gets every typed-key check; reading the template does not
  change it.
- `fieldProblems`: combined with the validator's errors, a bad unchanged
  saved name, a bad new name and a rename to a bad name each give exactly
  one error; a reserved or taken typed key and duplicate keys are still
  reported; a valid rename gives the data-loss warning.
- Schema ↔ field-model mapping: each authored kind round-trips; a locked row
  (nested, `readOnly`, `format`, …) round-trips byte-for-byte; unmanaged
  keywords on an authored kind survive; property order survives; `required`
  and `summary` rebuild in field order.
- Date and time: `format: "date-time"` reads as the kind and is written by
  it; changing to or from it (Text, Choice, Number) adds or removes the
  `format`, and entering it removes `pattern` / `minLength`; other formats
  and a date-time `enum` stay locked (`isDateTimeProperty`). `dateTime`
  accepts strict RFC 3339 only, the same as Freeboard-SK (a `T`, an offset,
  no 30 February, no hour 24, no second 60), and shows anything else as
  stored. A kind change shows saved limits the old kind did not read, and a
  cleared limit stays cleared across kind changes.
- Icons model: Any ↔ list; patterns keep their position and are never
  removed by picker edits; default-icon rules.
- `formula`: the shipped arithmetic formulas (multiplication, temperature
  offsets with parentheses, `^` powers, exponent literals) evaluate correctly;
  non-arithmetic formulas and anything with identifiers other than `value` are
  refused (no code execution).
- Unit display: base unit ↔ preferred round trip for min/max per category;
  base-unit display when preferences are unavailable or the preset has no
  entry for the category; raw stored units for unknown and non-quantity
  categories.
- Schema ↔ field-model mapping for categories: picking a category writes
  `x-sk-category` only; (none) removes it; an unknown category, an integer's
  category and any other `x-` keyword round-trip unchanged.
- Copy: every member but `id`, `name`, `$source`, `timestamp`; another
  provider's `readOnly: true` dropped from top-level properties only (their
  rows then read as authorable kinds) and its `userCreatable: false` dropped;
  an own template's kept, decided by the caller's own-listing flag; the
  source is not modified.
- Copy defaults: the "(Custom)" name (one trailing "(…)" removed); the id
  part cleaned and made unique with "-2", "-3", …; defaults replace only an
  empty or untouched name and id.
- Import parser: the three accepted shapes; stripping `$source` /
  `timestamp`; classification new / replace / conflict / invalid; a built-in
  override with `required` is invalid; a property name outside the name rule
  is invalid.
- `requiredEditable`: Required is locked off on a built-in override and free
  otherwise; a required row on an override can still be unchecked.
- Views model: the boxes read `detail` and `summary` (absent, non-object or
  non-string text read as empty); an unchanged template, and every
  ActiveCaptain fixture, comes back as the same object; a changed box sets
  only `text`, keeping `format`, other members and other views; a box
  emptied or changed to whitespace removes its view, an untouched stored
  whitespace view is kept, and the last one removes `views`; `format` is
  never added.
- Problem split: `detail` and `summary` issues go under their box and out of
  the list; other view names and `views` itself stay listed; the error list
  that blocks Save is unchanged.
- Insert menu: the field list leaves out objects, arrays and names outside
  the name rule, and offers choice values (`enum`, `oneOf`/`anyOf`) and
  `true`/`false`; a comparison is refused for an empty value, a brace or line
  break, or spaces around it; the `@` members are the package's, each
  validating with no warning; insertion replaces a selection or wraps it;
  render failures read as words; the unit list starts on the preferred unit.
- Generate: the view validates with no errors or warnings; it renders
  nothing for a waypoint with no values, one header and one row per field
  with a value, every row on its own line; a false yes/no field has no row;
  a title with `|` or braces stays a label; a template with no fields gives
  no text; the ActiveCaptain marina template's generated view renders a
  table.
- Preview formatting: units from the definitions with custom ones added; a
  number in the preferred unit with and without its symbol, in a unit named
  by key or symbol, in the base unit, and `null` for a unit the category does
  not offer; positions in degrees and decimal minutes, rounding 60′ up; the
  sample waypoint and the ActiveCaptain marina's detail and summary views
  render through the package.
- Save state: editing either view box on a saved template makes the editor
  dirty and Save enabled, an untouched box does not; `saveBlocker` gives a
  reason whenever Save is disabled (errors first, counted; no changes;
  saving), none for a never-saved template without errors or on the JSON
  tab.
- Preview tabs: Input then Output, opening on Output; Left and Right wrap,
  Home and End go to the ends, any other key leaves the tab alone; each
  tab's id and its panel's id are distinct.
- Sample values: each kind gets a value its schema accepts (first choice or
  `const`, Yes, 1 inside min/max and rounded up for an integer, fixed
  date-time and format examples, "Sample <title>" within `maxLength`); a
  `pattern`, an unknown or inherited `format` name, an exclusive limit or
  `multipleOf`, an unreachable `minLength`, an integer range with no whole
  number, an object or array get none; entered values, a No included, are kept. A generated view
  and the ActiveCaptain marina's own view render blank with no values, which
  `rendersBlank` reports, and not blank with sample values.
- Plain text: block, row and cell boundaries become spaces, inline runs
  join, raw HTML is dropped and an image gives its alt text; the real GFM
  parser reduces a table and escapes to one line.
- Safe rendering, with the Preview's own options under `react-dom/server`:
  no `javascript:` (any case, entity-encoded, in a reference definition),
  `vbscript:` or `data:` URL, no raw HTML, a link or image without a URL as
  plain text, a safe link opening in a new tab, GFM tables rendered.
- Import: every ActiveCaptain template imports as new and verbatim; valid
  views with extra members and names round-trip; invalid views make a
  template invalid with a message naming the view.

### 9.4 Manual checks (Phase 3, independent server instance)

Run against a Signal K server instance of your own (own port, own config
directory), never a shared one.

1. Plugin enabled on first start without configuration; status shows
   "0 templates".
2. Create a template from Blank with one field of each kind, a Choice list, a
   Depth field with min/max, an allowed-icons list and a default icon. Save.
   `GET /signalk/v2/api/resources/templates?resourceType=waypoints` returns it
   with `x-sk-category: "depth"` and min/max in metres.
3. Switch the server's unit preset (metric ↔ imperial); reload; min/max show
   in the new units and are unchanged in storage.
4. Add a custom unit category in the admin UI; reload; it appears in the
   category picker with its base unit. Save a field with it; remove the
   category on the server; reload; the field shows "Unknown category" and its
   `x-sk-category` is unchanged after a save.
5. New → Start from the saved template; the copy has a new id; both exist.
6. Reorder fields; the preview form and the stored `properties` order follow.
7. Toggle summary on two fields; the waypoint card shows them.
8. JSON tab: add an unknown member and an `icons` pattern; save; reopen in the
   form; edit a field; save; both are still there.
9. Create a waypoint with `type` set to the template id (via the API), then
   delete a field and the template: the dialogs report "at least 1".
10. Upload a symbol with role `waypoint` (any symbol provider); it appears in
   the picker; picked, it is stored as a qualified alias. Add a symbol with an
   `fsk:marina` alias; the built-in `marina` preview shows it.
11. Export, delete, import the file; the template is restored.
12. Phone width (360 px): every pane usable, nothing scrolls sideways.
13. Log out (or use a read-only user): listing works where the server allows
    reads (otherwise it shows the read log-in message), and save shows the
    write log-in message.
14. Import a bare `waypoint` template without `required` and open it: every
    Required checkbox is disabled, with the hint under Properties. In the JSON
    tab, adding `"required": [...]` to the schema shows error 13 and Save
    stays disabled. Importing the same file with `required` marks it invalid.
15. Views: Generate a Detail view on a template with several kinds of field,
    insert a Summary with the Insert menu (a value, a unit, a section), and
    open Preview: it opens on Output; entering values on Input updates the
    card's summary line and the Detail view table on Output; an unclosed
    section shows its error under the box and disables Save. Save; the
    stored template has `views` with no `format`; reopen and the boxes show
    the text. Raw HTML and a `javascript:` link in a view show no markup and
    no live link in the Preview.
16. Preview tabs: with a template of many fields, Preview opens on Output;
    Fill in sample values fills the card and the Detail view and stays on
    Output, and the values show on Input. On Input, typing in each box keeps
    the focus; Tab reaches the selected tab only, Left/Right/Home/End switch
    tabs, and the tab bar stays in view while the form scrolls. Close and
    reopen: the last tab is shown. In the JSON tab, break the JSON and open
    Preview: no tab bar, only the message. At 360 px wide both tabs show
    and nothing scrolls sideways.

## 10. Open questions

1. **A `.` in a template id.** The server publishes resource changes as the
   delta path `resources.templates.<key>`, so an id such as `custom:poi.v2`
   gives a path that clients splitting on `.` read wrongly. The plugin follows
   the contract and accepts `.` today. Whether ids should forbid it is a
   question for #3407, not a local rule; raise it there before changing
   `idError`.
