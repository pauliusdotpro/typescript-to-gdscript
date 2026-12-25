# Language server notes

Edge cases of `tstogd lsp` and of its VS Code extension (`editors/vscode/`). The project overview is `PROJECT.md` at the repo root.

- Opening a file must run nothing out of its repository. Godot runs only in a trusted project (`src/config/trusted-projects.ts`; reasons in PROJECT.md → Known Edge Cases). That is asked before every check, so the first `tstogd convert` takes effect without a restart. The compiler never gets `runExternalCode`, which would start a project's content mappers. The one thing the server can't decide is which `tstogd` the editor starts: the extension runs the project's own, so it is off in untrusted workspaces.
- Standard output belongs to the protocol. `takeStdout` (`src/cli/lsp.ts`) keeps the real one and sends every other write, `console.log` included, to stderr. So code the server shares with the CLI may go on printing.
- Checks are synchronous, for a good reason: the compiler's API is. Nothing else happens meanwhile, so do one file per step and let the event loop run in between (`LspServer.run`).
- A pull for one file may have to check another first. Whether an edit there matters is only known after its check (`Workspace.nextFor`).
- Events for files that are open are ignored: the buffer counts. The program below still has their old text, so closing one reloads.
- A `.gd` event starts Godot again only for scripts with Godot errors or without any answer yet. After each save `watch` writes a `.gd`, and one Godot per open file for that would be too much.
- Diagnostics have a start only, so they reach to the end of the line. `rangeFrom` accepts positions of an older text: Godot's answers can be one behind. TypeScript counts U+2028 and U+2029 as line ends, editors don't.
- The document's own URI string goes back to the client, never one made from the path: VS Code writes `file:///c%3A/…`, others `file:///C:/…`.
- VS Code starts the server with its own executable (`ELECTRON_RUN_AS_NODE`). commander then takes the script for an argument unless told `from: 'node'` (`src/cli/index.ts`).
- The extension filters TypeScript's errors through `registerLspMiddleware` of `TypeScriptTeam.native-preview`. The id and the API are from that extension's source at `vscode-typescript/v1.1.0`; version 1.0 has no middleware. The API is young: everything about it has to stay optional. VS Code's built-in TypeScript has no such hook.
- `tstogd` is not our name on npm. `npx tstogd` in a project without it asks the registry, so configurations for editors say `npx --no`.
