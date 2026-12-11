import type * as TypeScript from 'typescript';

import type { ConstructorParameter } from './ConstructorParameter.js';
import type { DefaultExportedClass } from './DefaultExportedClass.js';
import type { TypeScriptCompiler } from './TypeScriptCompiler.js';

/**
 * Reads the default-exported class of a TypeScript file without type checking:
 * its abstract flag, parent class, implemented types, constructor parameter
 * types and the imports that can resolve those names.
 */
export class DefaultExportedClassParser {
  constructor(private readonly compiler: TypeScriptCompiler) {}

  private getConstructorParameters(
    classDeclaration: TypeScript.ClassDeclaration,
  ): readonly ConstructorParameter[] {
    const constructors = classDeclaration.members.filter(
      (member): member is TypeScript.ConstructorDeclaration =>
        this.compiler.isConstructorDeclaration(member),
    );
    const implementation =
      constructors.find((constructor) => constructor.body !== undefined) ??
      constructors[0];

    return (implementation?.parameters ?? []).map((parameter) => ({
      name: this.compiler.isIdentifier(parameter.name)
        ? parameter.name.text
        : undefined,
      typeName: this.getParameterTypeName(parameter),
    }));
  }

  private getHeritageNames(
    classDeclaration: TypeScript.ClassDeclaration,
    token: TypeScript.SyntaxKind,
  ): readonly string[] {
    const clause = classDeclaration.heritageClauses?.find(
      (heritageClause) => heritageClause.token === token,
    );

    return (clause?.types ?? []).flatMap((type) =>
      this.compiler.isIdentifier(type.expression) ? [type.expression.text] : [],
    );
  }

  private getImports(
    sourceFile: TypeScript.SourceFile,
  ): ReadonlyMap<string, string> {
    const imports = new Map<string, string>();

    for (const statement of sourceFile.statements) {
      if (
        !this.compiler.isImportDeclaration(statement) ||
        !this.compiler.isStringLiteral(statement.moduleSpecifier)
      ) {
        continue;
      }

      for (const localName of this.getImportedNames(statement)) {
        imports.set(localName, statement.moduleSpecifier.text);
      }
    }

    return imports;
  }

  private getImportedNames(
    declaration: TypeScript.ImportDeclaration,
  ): readonly string[] {
    const importClause = declaration.importClause;
    const namedBindings = importClause?.namedBindings;
    const names = importClause?.name ? [importClause.name.text] : [];

    if (!namedBindings) {
      return names;
    }

    if (this.compiler.isNamespaceImport(namedBindings)) {
      return [...names, namedBindings.name.text];
    }

    return [
      ...names,
      ...namedBindings.elements.map((element) => element.name.text),
    ];
  }

  private getParameterTypeName(
    parameter: TypeScript.ParameterDeclaration,
  ): string | undefined {
    if (
      parameter.initializer ||
      !parameter.type ||
      !this.compiler.isTypeReferenceNode(parameter.type) ||
      !this.compiler.isIdentifier(parameter.type.typeName)
    ) {
      return undefined;
    }

    return parameter.type.typeName.text;
  }

  private hasModifier(
    node: TypeScript.Node,
    modifier: TypeScript.SyntaxKind,
  ): boolean {
    return (
      (this.compiler.canHaveModifiers(node)
        ? this.compiler.getModifiers(node)
        : undefined
      )?.some((nodeModifier) => nodeModifier.kind === modifier) ?? false
    );
  }

  public parse(
    filePath: string,
    sourceText: string,
  ): DefaultExportedClass | undefined {
    const sourceFile = this.compiler.createSourceFile(
      filePath,
      sourceText,
      this.compiler.ScriptTarget.Latest,
      false,
      this.compiler.ScriptKind.TS,
    );
    const classDeclaration = sourceFile.statements.find(
      (statement): statement is TypeScript.ClassDeclaration =>
        this.compiler.isClassDeclaration(statement) &&
        this.hasModifier(statement, this.compiler.SyntaxKind.ExportKeyword) &&
        this.hasModifier(statement, this.compiler.SyntaxKind.DefaultKeyword),
    );

    if (!classDeclaration) {
      return undefined;
    }

    return {
      constructorParameters: this.getConstructorParameters(classDeclaration),
      implementedTypeNames: this.getHeritageNames(
        classDeclaration,
        this.compiler.SyntaxKind.ImplementsKeyword,
      ),
      imports: this.getImports(sourceFile),
      isAbstract: this.hasModifier(
        classDeclaration,
        this.compiler.SyntaxKind.AbstractKeyword,
      ),
      superClassName: this.getHeritageNames(
        classDeclaration,
        this.compiler.SyntaxKind.ExtendsKeyword,
      )[0],
    };
  }
}
