import type { ServiceConstructor } from '../ServiceConstructor.js';
import type { DefaultExportedClass } from './DefaultExportedClass.js';

export interface AutowiredClass {
  readonly exportedClass: DefaultExportedClass;
  readonly filePath: string;
  readonly serviceClass: ServiceConstructor;
}
