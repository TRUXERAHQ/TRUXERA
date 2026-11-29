#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/02f3b6ca5dcefae7e8df07a9f0dee76d18455ac98643321f61875887d3bafaf4/contract';
import endContract from '../../snapshots/02f3b6ca5dcefae7e8df07a9f0dee76d18455ac98643321f61875887d3bafaf4/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/d68ff9da5b199e13d74fee239bdc0ec5ecf3601c8744c4b7e18ea6d3d2533ea9/contract';
import startContract from '../../snapshots/d68ff9da5b199e13d74fee239bdc0ec5ecf3601c8744c4b7e18ea6d3d2533ea9/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropColumn({ schema: 'public', table: 'Organization', column: 'trialConsumedAt' }),
      this.createTable({
        schema: 'public',
        table: 'TrialClaim',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('organizationId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('provider', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('providerAccountId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'UserIdentity',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('provider', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('providerAccountId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('userId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'TrialClaim',
        constraint: 'TrialClaim_organizationId_key',
        columns: ['organizationId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'TrialClaim',
        constraint: 'TrialClaim_userId_key',
        columns: ['userId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'TrialClaim',
        constraint: 'TrialClaim_provider_providerAccountId_key',
        columns: ['provider', 'providerAccountId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'UserIdentity',
        constraint: 'UserIdentity_provider_providerAccountId_key',
        columns: ['provider', 'providerAccountId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'UserIdentity',
        index: 'UserIdentity_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'UserIdentity',
        foreignKey: {
          name: 'UserIdentity_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
