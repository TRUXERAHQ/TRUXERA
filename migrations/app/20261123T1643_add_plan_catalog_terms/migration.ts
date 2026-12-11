#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/8bf3ced5cffe596b73ae4b25ef4b9b04cf7da7be503b84373cd0bb5c86323345/contract';
import endContract from '../../snapshots/8bf3ced5cffe596b73ae4b25ef4b9b04cf7da7be503b84373cd0bb5c86323345/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/c1f04e79cad568e73e0d7bfd166fb24a39a88ef0255f724df1b494925968e139/contract';
import startContract from '../../snapshots/c1f04e79cad568e73e0d7bfd166fb24a39a88ef0255f724df1b494925968e139/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'BillingSubscription',
        constraint: 'BillingSubscription_plan_check_b703cbe4',
      }),
      this.addColumn({
        schema: 'public',
        table: 'BillingSubscription',
        column: col('annualPriceCents', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'BillingSubscription',
        column: col('integrationLimit', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'BillingSubscription',
        column: col('monthlyPriceCents', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'BillingSubscription',
        column: col('vehicleLimit', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'BillingSubscription',
        constraint: 'BillingSubscription_plan_check_c4b4585e',
        expression: sql`"plan" IN ('TRIAL', 'STARTER', 'PROFESSIONAL', 'ENTERPRISE')`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
