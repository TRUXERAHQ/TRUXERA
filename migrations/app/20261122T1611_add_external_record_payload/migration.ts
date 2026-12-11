#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/75438c2a84e22bfac2d08c9fb51bf3f77a75108c6722ac30bb4a2f6cc26b2937/contract';
import endContract from '../../snapshots/75438c2a84e22bfac2d08c9fb51bf3f77a75108c6722ac30bb4a2f6cc26b2937/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/7134132d07d7c6f698c1b0141086e9d600db1a3fd6579f69421936aa96d95898/contract';
import startContract from '../../snapshots/7134132d07d7c6f698c1b0141086e9d600db1a3fd6579f69421936aa96d95898/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'ExternalRecord',
        column: col('payload', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
