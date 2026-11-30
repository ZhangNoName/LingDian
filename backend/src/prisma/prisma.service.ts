import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { createMariaDbConnectionConfig, isLocalPreviewConnection, PREVIEW_DATABASE_NAME, PrismaClient } from '@lingdian/db';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { ensurePreviewTunnel } from './preview-tunnel';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  static async create() {
    const db = new PrismaService();
    if (process.env.NODE_ENV === 'development') {
      await ensurePreviewTunnel();
      try {
        const [row] = await db.$queryRaw<{ name: string }[]>`SELECT DATABASE() AS name`;
        if (row?.name !== PREVIEW_DATABASE_NAME) throw new Error('The connected database is not lingdian_cf_preview.');
      } catch (error) {
        await db.$disconnect();
        throw error;
      }
    }
    return db;
  }

  constructor() {
    const databaseUrl = process.env.DATABASE_URL;

    if (!databaseUrl) {
      throw new Error('DATABASE_URL is required to initialize Prisma.');
    }
    if (process.env.NODE_ENV === 'development') {
      const configured = parseEnv(readFileSync(resolve(__dirname, '../../.env'), 'utf8')).DATABASE_URL;
      if (databaseUrl !== configured || !isLocalPreviewConnection(databaseUrl)) {
        throw new Error('Local API startup requires backend/.env to target lingdian_cf_preview through 127.0.0.1:43306.');
      }
    }

    super({
      adapter: new PrismaMariaDb(createMariaDbConnectionConfig(databaseUrl, {
        requireTls: process.env.DATABASE_MODE === 'external' ||
          (process.env.NODE_ENV === 'production' && process.env.DATABASE_MODE !== 'local'),
      })),
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
