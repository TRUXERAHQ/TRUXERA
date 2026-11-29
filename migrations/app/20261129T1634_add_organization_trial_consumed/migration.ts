#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/6a494d6e54e0095e853009b688661a4771d8672c155d22b6ddcab23b71461154/contract';
import startContract from '../../snapshots/6a494d6e54e0095e853009b688661a4771d8672c155d22b6ddcab23b71461154/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/d68ff9da5b199e13d74fee239bdc0ec5ecf3601c8744c4b7e18ea6d3d2533ea9/contract';
import endContract from '../../snapshots/d68ff9da5b199e13d74fee239bdc0ec5ecf3601c8744c4b7e18ea6d3d2533ea9/contract.json' with { type: 'json' };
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
