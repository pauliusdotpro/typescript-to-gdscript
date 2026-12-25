import { spyOn } from 'bun:test';
import { resolveConfig } from '../../src/config/index.ts';
import { Watcher } from '../../src/watcher/index.ts';
import type { WatcherOptions } from '../../src/watcher/types.ts';
import type { TestProject } from '../output/test-project.ts';

/** `watch` as the CLI starts it, with its messages. */
export class WatchSession {
  readonly messages: string[] = [];
  private readonly watcher: Watcher;

  private constructor(
    project: TestProject,
    options: Partial<WatcherOptions> = {},
  ) {
    const cfg = resolveConfig({ configDir: project.dir, writesGd: true });
    this.watcher = new Watcher({
      ...cfg,
      externalPackages: [],
      tsConfigPath: cfg.tsconfig,
      godotPath: undefined,
      noCheck: true,
      onDiagnostic: (file, message, severity) => {
        const name = file.slice(project.dir.length + 1).replace(/\\/g, '/');
        this.messages.push(`${severity} ${name}: ${message}`);
      },
      ...options,
    });
  }

  /** Start and wait for the initial scan. */
  static async start(
    project: TestProject,
    options?: Partial<WatcherOptions>,
  ): Promise<WatchSession> {
    const session = new WatchSession(project, options);
    const log = spyOn(console, 'log').mockImplementation(() => {});
    try {
      session.watcher.start();
      await session.until(() =>
        log.mock.calls.some(([line]) =>
          String(line).startsWith('Initial scan'),
        ),
      );
    } finally {
      log.mockRestore();
    }
    return session;
  }

  stop(): Promise<void> {
    return this.watcher.stop();
  }

  has(part: string): boolean {
    return this.messages.some((message) => message.includes(part));
  }

  count(part: string): number {
    return this.messages.filter((message) => message.includes(part)).length;
  }

  async until(condition: () => boolean, ms = 15_000): Promise<void> {
    const deadline = Date.now() + ms;
    while (!condition()) {
      if (Date.now() > deadline) {
        throw new Error(
          `Timed out waiting for ${condition}\n${this.messages.join('\n')}`,
        );
      }
      await Bun.sleep(20);
    }
  }
}
