#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/198981fa92cfc7c4141316517e250f886ee7cb9281ef39ab1de622c82f6afda6/contract';
import startContract from '../../snapshots/198981fa92cfc7c4141316517e250f886ee7cb9281ef39ab1de622c82f6afda6/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/6291ce612a19c857d0143dca2f8b3ffc9acd994c5bd7483f07d300bd9da3bcf0/contract';
import endContract from '../../snapshots/6291ce612a19c857d0143dca2f8b3ffc9acd994c5bd7483f07d300bd9da3bcf0/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'IntegrationEvent',
        constraint: 'IntegrationEvent_kind_check_1da3be58',
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'IntegrationEvent',
        constraint: 'IntegrationEvent_kind_check_cb9dddca',
        expression: sql`"kind" IN ('CONNECTED', 'DISCONNECTED', 'CONFIG_UPDATED', 'CREDENTIAL_STORED', 'CREDENTIAL_ROTATED', 'CREDENTIAL_REVOKED', 'SYNC_STARTED', 'SYNC_COMPLETED', 'SYNC_FAILED', 'WEBHOOK_RECEIVED', 'WEBHOOK_PROCESSED', 'WEBHOOK_FAILED', 'EXTERNAL_RECORD_MAPPED', 'EXTERNAL_RECORD_MAPPING_FAILED')`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
