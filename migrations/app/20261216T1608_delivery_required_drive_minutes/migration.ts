#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/8fadfe785867b2ac62a64226d2e0921397b2fe36f57ec423ab8a1f5bf51adc90/contract';
import endContract from '../../snapshots/8fadfe785867b2ac62a64226d2e0921397b2fe36f57ec423ab8a1f5bf51adc90/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/bdd1683939820501adccced26247cb6a13f8540f020bc159f8bc88c9c430a9db/contract';
import startContract from '../../snapshots/bdd1683939820501adccced26247cb6a13f8540f020bc159f8bc88c9c430a9db/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Delivery',
        column: col('requiredDriveMinutes', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
