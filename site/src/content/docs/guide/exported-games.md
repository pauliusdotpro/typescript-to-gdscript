---
title: 'Errors from an exported game'
description: 'Read stack traces and device logs of an exported Android, iOS or desktop build in your TypeScript lines.'
---

An exported game runs the generated `.gd` files, so its errors name `.gd` files and lines. `tstogd map-trace` turns them into your `.ts` lines.

## Before you export

Godot puts every `.json` file of the project into the game, your settings files included. To leave them out, open **Project → Export → Resources** and add this to **Filters to exclude files/folders from project**:

```text
tstogd.json, tsconfig.json, package.json, package-lock.json
```

Your `.ts` files, the typings and tstogd's list of generated files are not exported.

## 1. Get the log

Export with **Export With Debug** on, or install through one-click deploy. Then read the log of the device:

- **Android:** `adb logcat -s godot`
- **iOS:** the console in Xcode, or the Console app on a Mac
- **Desktop:** start the game from a terminal

For release builds, turn on **Project Settings → Debug → Settings → GDScript → Always Track Call Stacks**. Without it, Godot doesn't record which script lines led to an error. The setting only shows with **Advanced Settings** on.

## 2. Map it

Pipe the log into the command, or give it a file:

```bash
adb logcat -d -s godot | npx --no tstogd map-trace
npx --no tstogd map-trace crash.log
```

```text
E godot   : SCRIPT ERROR: Invalid access to property or key 'hp' on a base object of type 'Nil'.
E godot   :    at: take_damage (src/player.ts:42)
```

It prints the whole log and replaces only the positions.

## Use the version you exported

The lines are only right for the `.gd` files the game was built from. If you changed your code since the export, go back first:

```bash
git checkout v1.2.0
npx --no tstogd convert
npx --no tstogd map-trace crash.log
```

So tag the commit of every build you give to others. `map-trace` tells you when a `.gd` on your disk doesn't match its source map, but it can't see what is on the device.

The [CLI reference](/typescript-to-gdscript/reference/cli/#tstogd-map-trace) lists the accepted formats. To open the `.ts` from Godot's own debugger while you develop, see [Editor setup](/typescript-to-gdscript/guide/editor-setup/#open-your-ts-from-godot).
