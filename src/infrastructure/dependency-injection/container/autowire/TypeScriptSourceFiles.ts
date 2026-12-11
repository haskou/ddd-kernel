import { readdir } from 'node:fs/promises';
import path from 'node:path';

const TYPESCRIPT_EXTENSION = '.ts';
const DECLARATION_EXTENSION = '.d.ts';

/**
 * TypeScript source files of a directory tree, in a stable order so that
 * generated aliases do not depend on the file system.
 */
export class TypeScriptSourceFiles {
  constructor(private readonly directory: string) {}

  private async collect(directory: string): Promise<readonly string[]> {
    const entries = (await readdir(directory, { withFileTypes: true })).sort(
      (left, right) =>
        Number(left.name > right.name) - Number(left.name < right.name),
    );
    const files: string[] = [];

    for (const entry of entries) {
      const entryPath = path.join(directory, entry.name);

      if (entry.isDirectory()) {
        files.push(...(await this.collect(entryPath)));
      } else if (
        entry.name.endsWith(TYPESCRIPT_EXTENSION) &&
        !entry.name.endsWith(DECLARATION_EXTENSION)
      ) {
        files.push(entryPath);
      }
    }

    return files;
  }

  public async list(): Promise<readonly string[]> {
    return this.collect(this.directory);
  }
}
