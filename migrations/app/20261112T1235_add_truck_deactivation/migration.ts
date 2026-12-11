#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/f193b73fafc6776ada24c3f8e2b7ec3769aa57e79eb1f6ed0d4b83b260ed5c3b/contract';
import startContract from '../../snapshots/f193b73fafc6776ada24c3f8e2b7ec3769aa57e79eb1f6ed0d4b83b260ed5c3b/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/fc34d66b3a5e0c080fb6631951d1b4a37156a6e68ef118832295631eb529c3c1/contract';
import endContract from '../../snapshots/fc34d66b3a5e0c080fb6631951d1b4a37156a6e68ef118832295631eb529c3c1/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Truck',
        column: col('deactivatedAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
