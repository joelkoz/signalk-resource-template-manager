# Changelog

## 0.9.1

- New App Store screenshots, built around a fuller example: a *Dive site*
  template with a choice field, a depth in the user's units and a yes/no
  field, shown in the editor and in both tabs of the Preview.
- The README now says up front that Freeboard-SK 3.6.0-beta.0 or later is
  required.

## 0.9.0

First public release, published alongside the Freeboard-SK 3.6 beta.

Define your own kinds of waypoint — *Marina*, *Anchorage*, *Dive site* — each
with its own fields and icons, and use them in any chartplotter that supports
resource templates (Freeboard-SK 3.6 or later).

- **Template editor** web app, opened from the Signal K Webapps page. Create a
  template from scratch or start from a copy of an existing one.
- **Typed fields:** Text, Choice, Number (with a unit such as depth or speed),
  Whole number, Yes/No, and Date and time, with labels, descriptions, required
  flags and limits. Limits are shown in your own units (Signal K Unit
  Preferences).
- **Icons:** pick a default icon and the icons a waypoint of this kind may
  use, from the standard chart icons or your own symbols.
- **Override a built-in waypoint type** (for example `waypoint` or `pob`) to
  add fields to it. Its fields can't be made required, because waypoints of
  that type already exist without them.
- **Views:** decide how a waypoint is displayed with a Detail view and a
  one-line Summary, written as short Markdown with `{{field}}` tags. An
  Insert menu adds fields, units and conditional sections for you, and
  Generate writes a starting table of every field.
- **Live preview** in two tabs: Input, the form your chartplotter will show,
  and Output, the summary line and Detail view as you type, with sample
  values on request.
- **Safe renames:** saved field names stay locked until you unlock them, with
  a warning that renaming loses the data already stored under that name.
  Invalid field names are flagged as *Needs fixing* without losing anything.
- **Import and export** templates as JSON files.
- Works on a phone or tablet as well as a desktop browser.
- Templates are served through the standard Signal K Resources API at
  `/signalk/v2/api/resources/templates`, so any client can read them. The
  plugin implements the Structured Resources proposal
  ([SignalK/signalk-server#3407](https://github.com/SignalK/signalk-server/issues/3407)).
