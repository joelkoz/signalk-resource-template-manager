# Waypoint Template Manager

Define your own kinds of structured waypoints — *Marina*, *Anchorage*, *Dive
site*, *Fuel dock* — each with its own data fields that a supporting
chartplotter can search and filter on.

*Requires Freeboard-SK 3.6.0-beta.0 or later.*

**Structured waypoints** are a new kind of Signal K waypoint that carries zero
or more data fields along with its name, description, position and icon.

A **waypoint template** is the definition that names the set of typed fields
(text, a choice list, a number with units, a whole number, yes/no, a date
and time) and the
icons a waypoint of that kind may use. A waypoint that uses the template
carries those fields, so the data is structured — a marina's diesel
availability and minimum depth, not a paragraph of free text.

This plugin lets you create waypoint templates and stores them on your Signal K
server. It then provides the templates to any client that asks for them
(Freeboard-SK is the reference client). It does not store the waypoints
themselves; your Signal K server stores them as usual.

## Features

- Create a template from scratch, or start from a copy of an existing one.
- Fields: Text, Choice, Number (with a unit such as depth or speed), Whole
  number, Yes/No, Date and time — with labels, descriptions, required flags
  and limits.
  A template that replaces one of Freeboard-SK's built-in waypoint types
  (for example `waypoint` or `pob`) can't make fields required: waypoints of
  that type already exist without them.
- Field names use letters, digits, `_`, `:` and `-` (for example `vhfChannel`
  or `seamark:harbour:category`). A template saved with any other name is
  marked **Needs fixing** and can't be saved until that field is renamed or
  deleted; nothing is lost in the meantime.
- Limits are shown in your own units (Signal K Unit Preferences).
- Pick a default icon and the icons a waypoint of this kind may use, from the
  standard chart icons or your own symbols.
- Views (optional): decide how a waypoint of this kind is displayed. A
  **Detail** view lays out its details, for example as a table, and a
  **Summary** view writes the one line shown in lists and popups. Views are
  short Markdown texts with `{{field}}` tags. An **Insert** menu adds fields,
  units and "show this only if…" sections for you, and **Generate** writes a
  starting table of every field. Chartplotters without view support show the
  waypoint as before.
- A live preview in two tabs: **Input**, the form your chartplotter will
  show, and **Output**, the waypoint's summary line and its Detail view as
  you type. **Fill in sample values** gives the views something to show.
- Import and export templates as JSON files.
- Works on a phone or tablet as well as a desktop browser.

## Screenshots

The template editor:

![The template editor, showing a Dive site template with its fields and icons](https://raw.githubusercontent.com/joelkoz/signalk-resource-template-manager/main/docs/screenshots/1_editor.jpg)

The preview's **Input** tab, the form your chartplotter will show:

![The Preview dialog's Input tab, filled in for a dive site](https://raw.githubusercontent.com/joelkoz/signalk-resource-template-manager/main/docs/screenshots/2_preview-input.jpg)

The preview's **Output** tab, the waypoint as your chartplotter will list it:

![The Preview dialog's Output tab, showing the waypoint's listing](https://raw.githubusercontent.com/joelkoz/signalk-resource-template-manager/main/docs/screenshots/3_preview-output.jpg)

## Requirements

To create and edit waypoints that use your templates, you need a chartplotter
that supports resource templates: **Freeboard-SK 3.6 or later**, or another
template-aware client. This plugin only defines the templates.

## Using it

Install **Waypoint Template Manager** from the Signal K **App Store** and
restart the server when it asks. The plugin is enabled by default and needs no
configuration.

Then open **Waypoint Template Manager** from the Signal K
**Webapps** page. You need to be logged in as a user who can write resources.

## Standards

The plugin implements the Structured Resources proposal
([SignalK/signalk-server#3407](https://github.com/SignalK/signalk-server/issues/3407))
and its waypoint profile
([SignalK/signalk-server#3077](https://github.com/SignalK/signalk-server/issues/3077)).
Templates are published at `/signalk/v2/api/resources/templates`, so any
client can read them.

## Attribution

The built-in icon previews are copied from
[Freeboard-SK](https://github.com/SignalK/freeboard-sk) (Apache-2.0).

## License

Apache-2.0
