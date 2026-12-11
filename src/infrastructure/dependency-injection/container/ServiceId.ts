import path from 'node:path';

const POSIX_SEPARATOR = '/';
const ANY_SEPARATOR = /[\\/]+/g;
const SCRIPT_EXTENSION = /\.(?:[cm]?[jt]s|tsx?)$/;
const LEADING_SEPARATOR = /^\/+/;

/**
 * Readable service id derived from a source file: the path relative to the
 * source directory, with POSIX separators and without script extension, for
 * example `application/users/UserByIdFinder`.
 *
 * Ids always use `/`, also on Windows, so generated `services.yaml` files are
 * portable and class-name lookups keep working across platforms. Ids written
 * with `\` by older Windows builds are still matched by class name.
 */
export class ServiceId {
  private static toPosix(filePath: string): string {
    return filePath.replace(ANY_SEPARATOR, POSIX_SEPARATOR);
  }

  public static fromFile(filePath: string, sourceDirectory: string): string {
    const relativePath = path.relative(sourceDirectory, filePath);
    const isInsideSourceDirectory =
      relativePath !== '' &&
      !relativePath.startsWith('..') &&
      !path.isAbsolute(relativePath);

    return ServiceId.toPosix(isInsideSourceDirectory ? relativePath : filePath)
      .replace(LEADING_SEPARATOR, '')
      .replace(SCRIPT_EXTENSION, '');
  }

  public static toClassPath(serviceId: string): string {
    return `${POSIX_SEPARATOR}${serviceId}`;
  }

  public static namesClass(serviceId: string, className: string): boolean {
    return path.posix.basename(ServiceId.toPosix(serviceId)) === className;
  }
}
