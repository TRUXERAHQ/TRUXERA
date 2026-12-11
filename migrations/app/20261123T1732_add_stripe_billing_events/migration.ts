#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/8bf3ced5cffe596b73ae4b25ef4b9b04cf7da7be503b84373cd0bb5c86323345/contract';
import startContract from '../../snapshots/8bf3ced5cffe596b73ae4b25ef4b9b04cf7da7be503b84373cd0bb5c86323345/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/498cb3f62c95aa010ff4215f480120a5aaba51faef19efb70c64d65aca0e36d9/contract';
import endContract from '../../snapshots/498cb3f62c95aa010ff4215f480120a5aaba51faef19efb70c64d65aca0e36d9/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'BillingWebhookEvent',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('organizationId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('providerEventId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('providerKey', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('RECEIVED'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('type', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'BillingSubscription',
        column: col('providerCustomerId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'BillingWebhookEvent',
        constraint: 'BillingWebhookEvent_providerKey_providerEventId_key',
        columns: ['providerKey', 'providerEventId'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
