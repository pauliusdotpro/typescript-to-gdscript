import type { ExtensionAPI } from 'typescript/vscode';
import * as vscode from 'vscode';
import { within, withoutNoise, type Noise } from './noise.ts';

/**
 * Microsoft's "TypeScript 7" extension. The id and that `activate()` returns
 * the API are from its source (`packages/vscode-typescript` at the tag
 * `vscode-typescript/v1.1.0`) and from the pull request that added the
 * middleware: https://github.com/microsoft/TypeScript/pull/64583
 */
const TYPESCRIPT_EXTENSION = 'TypeScriptTeam.native-preview';

/** Longer than a check of a large script, short enough to go without it. */
const TIMEOUT_MS = 3000;

/**
 * Filters what the TypeScript 7 extension shows for scripts. Without that
 * extension, or with one that has no middleware yet (before 1.1), everything
 * works but a few errors that mean nothing stay visible.
 */
export function filterTypeScript(
  noise: (uri: string) => Promise<readonly Noise[]>,
  output: vscode.LogOutputChannel,
): vscode.Disposable {
  let registration: { dispose(): unknown } | undefined;
  let isDisposed = false;
  let isConnecting = false;

  const connect = async (): Promise<void> => {
    const extension = vscode.extensions.getExtension<
      Partial<ExtensionAPI> | undefined
    >(TYPESCRIPT_EXTENSION);
    if (!extension || registration || isConnecting) return;
    isConnecting = true;
    try {
      const wasActive = extension.isActive;
      const api = await extension.activate();
      if (isDisposed) return;
      if (!api?.registerLspMiddleware) {
        output.info(
          `${TYPESCRIPT_EXTENSION} ${extension.packageJSON.version} can't be filtered; 1.1 or newer can.`,
        );
        return;
      }
      registration = api.registerLspMiddleware(
        'textDocument/diagnostic',
        async (report, { params }) => {
          const { uri } = params.textDocument;
          try {
            return await withoutNoise(report, () =>
              within(noise(uri), TIMEOUT_MS),
            );
          } catch (error) {
            output.warn(`TypeScript's errors stay as they are: ${error}`);
            return report;
          }
        },
      );
      output.info(`Filtering ${TYPESCRIPT_EXTENSION} (active: ${wasActive})`);
    } catch (error) {
      output.warn(`${TYPESCRIPT_EXTENSION} is not available: ${error}`);
    } finally {
      isConnecting = false;
    }
  };
  void connect();
  const onInstall = vscode.extensions.onDidChange(() => void connect());
  return {
    dispose: () => {
      isDisposed = true;
      onInstall.dispose();
      registration?.dispose();
    },
  };
}
