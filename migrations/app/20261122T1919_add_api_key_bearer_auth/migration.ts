#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/198981fa92cfc7c4141316517e250f886ee7cb9281ef39ab1de622c82f6afda6/contract';
import endContract from '../../snapshots/198981fa92cfc7c4141316517e250f886ee7cb9281ef39ab1de622c82f6afda6/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/75438c2a84e22bfac2d08c9fb51bf3f77a75108c6722ac30bb4a2f6cc26b2937/contract';
import startContract from '../../snapshots/75438c2a84e22bfac2d08c9fb51bf3f77a75108c6722ac30bb4a2f6cc26b2937/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'Integration',
        constraint: 'Integration_authKind_check_1a81fa33',
      }),
      this.dropCheckConstraint({
        schema: 'public',
        table: 'IntegrationCredential',
        constraint: 'IntegrationCredential_authKind_check_1a81fa33',
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Integration',
        constraint: 'Integration_authKind_check_e98b4581',
        expression: sql`"authKind" IN ('API_KEY', 'API_KEY_BEARER', 'OAUTH2', 'BEARER_TOKEN', 'BASIC')`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'IntegrationCredential',
        constraint: 'IntegrationCredential_authKind_check_e98b4581',
        expression: sql`"authKind" IN ('API_KEY', 'API_KEY_BEARER', 'OAUTH2', 'BEARER_TOKEN', 'BASIC')`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
