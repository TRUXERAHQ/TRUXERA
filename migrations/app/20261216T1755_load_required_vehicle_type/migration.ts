#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/8fadfe785867b2ac62a64226d2e0921397b2fe36f57ec423ab8a1f5bf51adc90/contract';
import startContract from '../../snapshots/8fadfe785867b2ac62a64226d2e0921397b2fe36f57ec423ab8a1f5bf51adc90/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/a3b91f286b64f5020674ec042fe7d8b397c06d7675c22207dd282b4b51753c05/contract';
import endContract from '../../snapshots/a3b91f286b64f5020674ec042fe7d8b397c06d7675c22207dd282b4b51753c05/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Load',
        column: col('requiredVehicleType', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Load',
        constraint: 'Load_requiredVehicleType_check_604f2ffb',
        expression: sql`"requiredVehicleType" IN ('TRACTOR', 'BOX_TRUCK', 'STRAIGHT_TRUCK', 'VAN', 'PICKUP', 'OTHER', 'UNKNOWN')`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
