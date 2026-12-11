#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/498cb3f62c95aa010ff4215f480120a5aaba51faef19efb70c64d65aca0e36d9/contract';
import startContract from '../../snapshots/498cb3f62c95aa010ff4215f480120a5aaba51faef19efb70c64d65aca0e36d9/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/d6591a26630fdd2bcfcde2775343b0750d80f8ad66b0939524c5b3b2188b78a8/contract';
import endContract from '../../snapshots/d6591a26630fdd2bcfcde2775343b0750d80f8ad66b0939524c5b3b2188b78a8/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Organization',
        column: col('trialConsumedAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
