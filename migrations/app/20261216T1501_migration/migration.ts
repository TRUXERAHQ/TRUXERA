#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/bdd1683939820501adccced26247cb6a13f8540f020bc159f8bc88c9c430a9db/contract';
import endContract from '../../snapshots/bdd1683939820501adccced26247cb6a13f8540f020bc159f8bc88c9c430a9db/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/c4ff500c4caad126fcd90580edbbaf4d6660eeecf63a0431166f88066629e91d/contract';
import startContract from '../../snapshots/c4ff500c4caad126fcd90580edbbaf4d6660eeecf63a0431166f88066629e91d/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, primaryKey, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'ProviderVehicleAssignment',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('driverId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('externalDriverId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('externalVehicleId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('integrationId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('observedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('organizationId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('providerKey', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('truckId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'Truck',
        column: col('licensePlate', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Truck',
        column: col('make', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Truck',
        column: col('model', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Truck',
        column: col('providerStatus', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Truck',
        column: col('vehicleType', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Truck',
        column: col('year', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'ProviderVehicleAssignment',
        constraint: 'ProviderVehicleAssignment_organizationId_id_key',
        columns: ['organizationId', 'id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'ProviderVehicleAssignment',
        constraint: 'ProviderVehicleAssignment_organizationId_integrationId_truckId_',
        columns: ['organizationId', 'integrationId', 'truckId'],
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Truck',
        constraint: 'Truck_vehicleType_check_5ce92367',
        expression: sql`"vehicleType" IN ('TRACTOR', 'BOX_TRUCK', 'STRAIGHT_TRUCK', 'VAN', 'PICKUP', 'OTHER', 'UNKNOWN')`,
      }),
      this.createIndex({
        schema: 'public',
        table: 'ProviderVehicleAssignment',
        index: 'ProviderVehicleAssignment_organizationId_driverId_idx_bf04388f',
        columns: ['organizationId', 'driverId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ProviderVehicleAssignment',
        index: 'ProviderVehicleAssignment_organizationId_idx_2e17ef41',
        columns: ['organizationId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ProviderVehicleAssignment',
        index: 'ProviderVehicleAssignment_organizationId_integrationId_9775827b',
        columns: ['organizationId', 'integrationId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ProviderVehicleAssignment',
        index: 'ProviderVehicleAssignment_organizationId_truckId_idx_47b6ba1a',
        columns: ['organizationId', 'truckId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ProviderVehicleAssignment',
        foreignKey: {
          name: 'ProviderVehicleAssignment_organizationId_driverId_fkey',
          columns: ['organizationId', 'driverId'],
          references: { schema: 'public', table: 'Driver', columns: ['organizationId', 'id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ProviderVehicleAssignment',
        foreignKey: {
          name: 'ProviderVehicleAssignment_organizationId_fkey',
          columns: ['organizationId'],
          references: { schema: 'public', table: 'Organization', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ProviderVehicleAssignment',
        foreignKey: {
          name: 'ProviderVehicleAssignment_organizationId_integrationId_fkey',
          columns: ['organizationId', 'integrationId'],
          references: { schema: 'public', table: 'Integration', columns: ['organizationId', 'id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ProviderVehicleAssignment',
        foreignKey: {
          name: 'ProviderVehicleAssignment_organizationId_truckId_fkey',
          columns: ['organizationId', 'truckId'],
          references: { schema: 'public', table: 'Truck', columns: ['organizationId', 'id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
