import type { ServiceLogger } from './container/ServiceLogger.js';

/**
 * @deprecated The built-in autowire no longer emits the warnings this filter ignores.
 */
export class AutowireWarningFilter implements ServiceLogger {
  constructor(private readonly logger: ServiceLogger) {}

  private isIgnorableAutowireWarning(message: string): boolean {
    return (
      message.startsWith(
        'Autowire: file has export default declaration but no runtime default export:',
      ) ||
      message.startsWith('Autowire: failed to create definition for undefined:')
    );
  }

  public warn(message?: unknown, ...optionalParams: unknown[]): void {
    if (
      typeof message === 'string' &&
      this.isIgnorableAutowireWarning(message)
    ) {
      this.logger.debug?.(`Ignored ${message}`, ...optionalParams);

      return;
    }

    this.logger.warn(message, ...optionalParams);
  }

  public info(message?: unknown, ...optionalParams: unknown[]): void {
    this.logger.info?.(message, ...optionalParams);
  }

  public debug(message?: unknown, ...optionalParams: unknown[]): void {
    this.logger.debug?.(message, ...optionalParams);
  }
}
