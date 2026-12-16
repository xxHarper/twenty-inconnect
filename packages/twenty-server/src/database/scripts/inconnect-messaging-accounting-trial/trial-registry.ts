import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import ts from 'typescript';

import { registeredModuleReferences } from 'src/database/scripts/inconnect-exact-upgrade/source-audit';
import { TWENTY_CROSS_UPGRADE_SUPPORTED_VERSIONS } from 'src/engine/core-modules/upgrade/constants/twenty-cross-upgrade-supported-version.constant';

export const ACCOUNTING_FAST =
  '2.32.0_CreateInconnectMessagingAccountingFastInstanceCommand_1797375600000';
export const ACCOUNTING_WORKSPACE =
  '2.32.0_RefreshMessagingAccountingFlagsCommand_1797375600001';
export const VOICE_REFRESH =
  '2.32.0_RefreshVoicePermissionFlagsCommand_1795608000001';
export const PREVIOUS_WORKSPACE =
  '2.31.0_TrimMessageCampaignRecordPageCommand_1786456707000';

export type TrialRegistry = {
  fast: string[];
  slow: string[];
  workspace: string[];
};

export const requireEvidence: (
  condition: unknown,
  reason: string,
) => asserts condition = (condition, reason) => {
  if (!condition) throw new Error(reason);
};

const read = (file: string) =>
  ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
const commandsRoot = 'src/database/commands/upgrade-version-command/';
const versionDirectories = TWENTY_CROSS_UPGRADE_SUPPORTED_VERSIONS.map(
  (version) => version.split('.').slice(0, 2).join('-'),
);

const readRegistration = (
  server: string,
  module: ts.SourceFile,
  ref: string,
  workspace: boolean,
) => {
  const imports = module.statements
    .filter(ts.isImportDeclaration)
    .flatMap((statement) => {
      const bindings = statement.importClause?.namedBindings;

      return bindings &&
        ts.isNamedImports(bindings) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        bindings.elements.some(
          (binding) => binding.name.text === ref && !binding.propertyName,
        )
        ? [statement.moduleSpecifier.text]
        : [];
    });
  requireEvidence(imports.length === 1, `Unresolved provider ${ref}`);
  const location = imports[0].startsWith('./')
    ? commandsRoot + imports[0].slice(2)
    : imports[0];
  requireEvidence(
    /^src\/database\/commands\/upgrade-version-command\/\d+-\d+\/[a-z0-9.-]+$/.test(
      location,
    ),
    'Nonstandard upgrade provider',
  );
  const parts = location.split('/');
  const directory = parts[parts.length - 2];

  if (!versionDirectories.some((version) => version === directory)) return [];

  // The legacy migrations are deliberately absent from this source inspection.
  requireEvidence(
    !/enterprise|row.level|rls/i.test(location),
    'Provider metadata is outside the scope of this inventory',
  );
  const source = read(join(server, `${location}.ts`));
  const declaration = source.statements.find(
    (statement): statement is ts.ClassDeclaration =>
      ts.isClassDeclaration(statement) && statement.name?.text === ref,
  );
  requireEvidence(declaration, `Missing class ${ref}`);
  const decoratorName = workspace
    ? 'RegisteredWorkspaceCommand'
    : 'RegisteredInstanceCommand';
  const decorators = (ts.getDecorators(declaration) ?? []).flatMap(
    ({ expression }) =>
      ts.isCallExpression(expression) &&
      expression.expression.getText(source) === decoratorName
        ? [expression]
        : [],
  );
  requireEvidence(decorators.length === 1, `Unknown registration ${ref}`);
  const [version, timestamp, options] = decorators[0].arguments;
  requireEvidence(
    version &&
      ts.isStringLiteral(version) &&
      timestamp &&
      ts.isNumericLiteral(timestamp) &&
      version.text.split('.').slice(0, 2).join('-') === directory,
    `Invalid registration ${ref}`,
  );
  const slow = options?.getText(source).replace(/\s/g, '') === "{type:'slow'}";
  requireEvidence(
    !options || (!workspace && slow),
    `Unsupported registration options ${ref}`,
  );

  return [
    {
      name: `${version.text}_${ref}_${timestamp.getText(source)}`,
      version: version.text,
      time: Number(timestamp.getText(source)),
      kind: workspace
        ? ('workspace' as const)
        : slow
          ? ('slow' as const)
          : ('fast' as const),
    },
  ];
};

export const readTrialRegistry = (server: string): TrialRegistry => {
  const root = join(server, commandsRoot);
  const instanceModule = read(join(root, 'instance-commands.constant.ts'));
  const initializer = instanceModule.statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) => [...statement.declarationList.declarations])
    .find(
      (declaration) =>
        declaration.name.getText(instanceModule) === 'INSTANCE_COMMANDS',
    )?.initializer;
  requireEvidence(
    initializer &&
      ts.isArrayLiteralExpression(initializer) &&
      initializer.elements.every(ts.isIdentifier),
    'Unsupported instance provider registry',
  );
  const instanceProviders = initializer.elements.flatMap((ref) =>
    readRegistration(
      server,
      instanceModule,
      ref.getText(instanceModule),
      false,
    ),
  );
  const workspaceProvider = read(
    join(root, 'workspace-command-provider.module.ts'),
  );
  const registeredModules = registeredModuleReferences(
    workspaceProvider,
    'WorkspaceCommandProviderModule',
    'imports',
  );
  // The scoped plan only enters the current workspace segment and uses the
  // previous version's last workspace command as the official safety anchor.
  const workspaceProviders = versionDirectories
    .slice(-2)
    .flatMap((directory) => {
      const name = `V${directory.replace('-', '_')}_UpgradeVersionCommandModule`;
      requireEvidence(
        registeredModules.includes(name),
        `Unregistered workspace module ${name}`,
      );
      const module = read(
        join(root, directory, `${directory}-upgrade-version-command.module.ts`),
      );
      const refs = registeredModuleReferences(module, name, 'providers');

      return refs.flatMap((ref) => readRegistration(server, module, ref, true));
    });

  const ordered = [...instanceProviders, ...workspaceProviders].sort(
    (left, right) =>
      left.version.localeCompare(right.version, 'en', { numeric: true }) ||
      left.time - right.time,
  );
  requireEvidence(
    new Set(
      ordered.map(({ version, kind, time }) => `${version}/${kind}/${time}`),
    ).size === ordered.length,
    'Duplicate registration timestamp',
  );
  const registry = {
    fast: ordered.filter(({ kind }) => kind === 'fast').map(({ name }) => name),
    slow: ordered.filter(({ kind }) => kind === 'slow').map(({ name }) => name),
    workspace: ordered
      .filter(({ kind }) => kind === 'workspace')
      .map(({ name }) => name),
  };
  const previousWorkspace = registry.workspace.filter((name) =>
    name.startsWith('2.31.0_'),
  );
  requireEvidence(
    registry.fast[registry.fast.length - 1] === ACCOUNTING_FAST &&
      registry.workspace
        .filter((name) => name.startsWith('2.32.0_'))
        .join('|') === [VOICE_REFRESH, ACCOUNTING_WORKSPACE].join('|') &&
      previousWorkspace[previousWorkspace.length - 1] === PREVIOUS_WORKSPACE,
    'The scoped 001-B sequence changed',
  );

  return registry;
};
