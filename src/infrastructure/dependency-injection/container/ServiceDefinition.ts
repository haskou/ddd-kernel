import type { ServiceConstructor } from './ServiceConstructor.js';

export class ServiceDefinition {
  public abstract = false;
  public appendArgs: unknown[] = [];
  public args: unknown[] = [];
  public lazy = false;
  public parent: string | null = null;
  public public = true;
  public shared = true;
  public synthetic: boolean;

  constructor(public readonly serviceClass: ServiceConstructor | null = null) {
    this.synthetic = serviceClass === null;
  }

  public addArgument(argument: unknown, append = false): this {
    (append ? this.appendArgs : this.args).push(argument);

    return this;
  }

  public get allArguments(): readonly unknown[] {
    return [...this.args, ...this.appendArgs];
  }

  public get isInstantiable(): boolean {
    return !this.abstract && !this.synthetic;
  }
}
