#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/1d4813af939d275b86c907899e434e5f28614361c45e8a0c5d9be126e57e3853/contract';
import startContract from '../../snapshots/1d4813af939d275b86c907899e434e5f28614361c45e8a0c5d9be126e57e3853/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/c4ff500c4caad126fcd90580edbbaf4d6660eeecf63a0431166f88066629e91d/contract';
import endContract from '../../snapshots/c4ff500c4caad126fcd90580edbbaf4d6660eeecf63a0431166f88066629e91d/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, primaryKey, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'AdminAuditEvent',
        columns: [
          col('action', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('actorEmail', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('actorUserId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('metadata', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('targetEmail', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('targetId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('targetKind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'Feedback',
        column: col('respondedAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Feedback',
        column: col('respondedByUserId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Feedback',
        column: col('response', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Feedback',
        column: col('status', 'text', {
          notNull: true,
          default: lit('NEW'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'User',
        column: col('status', 'text', {
          notNull: true,
          default: lit('ACTIVE'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Feedback',
        constraint: 'Feedback_status_check_b2a8fbc6',
        expression: sql`"status" IN ('NEW', 'RESPONDED', 'ARCHIVED')`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'User',
        constraint: 'User_status_check_52817d7e',
        expression: sql`"status" IN ('ACTIVE', 'SUSPENDED', 'BLOCKED', 'REMOVED')`,
      }),
      this.createIndex({
        schema: 'public',
        table: 'AdminAuditEvent',
        index: 'AdminAuditEvent_actorUserId_idx_96dac96c',
        columns: ['actorUserId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'AdminAuditEvent',
        index: 'AdminAuditEvent_createdAt_idx_9575dbd7',
        columns: ['createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'AdminAuditEvent',
        index: 'AdminAuditEvent_targetKind_targetId_idx_be0f6b38',
        columns: ['targetKind', 'targetId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Feedback',
        index: 'Feedback_respondedByUserId_idx_b71da656',
        columns: ['respondedByUserId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Feedback',
        index: 'Feedback_status_createdAt_idx_58610442',
        columns: ['status', 'createdAt'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Feedback',
        foreignKey: {
          name: 'Feedback_respondedByUserId_fkey',
          columns: ['respondedByUserId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
