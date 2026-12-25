import type { AuthUserDTO } from '../shared/types';
import type { DbAdapter } from './db/adapter';

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
}

export interface AppVariables {
  db: DbAdapter;
  currentUser: AuthUserDTO | null;
  sessionId: number | null;
}
