export interface QueryResult<T = Record<string, unknown>> {
  results: T[];
  meta?: {
    changes?: number;
    last_row_id?: number;
  };
}

export interface DbStatement {
  sql: string;
  params?: unknown[];
}

export interface DbAdapter {
  first<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  run(sql: string, params?: unknown[]): Promise<{ changes: number; lastRowId: number }>;
  batch(statements: DbStatement[]): Promise<void>;
}

export class D1DbAdapter implements DbAdapter {
  constructor(private readonly db: D1Database) {}

  async first<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
    const stmt = this.db.prepare(sql).bind(...params);
    return await stmt.first<T>();
  }

  async all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql).bind(...params);
    const res = await stmt.all<T>();
    return res.results ?? [];
  }

  async run(sql: string, params: unknown[] = []): Promise<{ changes: number; lastRowId: number }> {
    const stmt = this.db.prepare(sql).bind(...params);
    const res = await stmt.run();
    return {
      changes: res.meta?.changes ?? 0,
      lastRowId: res.meta?.last_row_id ?? 0
    };
  }

  async batch(statements: DbStatement[]): Promise<void> {
    const prepared = statements.map((s) => this.db.prepare(s.sql).bind(...(s.params ?? [])));
    await this.db.batch(prepared);
  }
}
