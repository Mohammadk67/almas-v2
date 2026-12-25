export type RoleCode =
  | 'TECH'
  | 'DSUP'
  | 'DMGR'
  | 'INSP'
  | 'SLDR'
  | 'SMGR'
  | 'EXP'
  | 'MINE'
  | 'CEO'
  | 'ADM';

export type Pillar = 'DRILLING' | 'SUPERVISION' | 'EXEC';
export type ScopeType = 'ALL' | 'WORKSHOP';

export const ROLE_META: Record<RoleCode, { titleFa: string; pillar: Pillar; defaultScope: ScopeType }> = {
  TECH: { titleFa: 'تکنسین شیفت حفاری', pillar: 'DRILLING', defaultScope: 'WORKSHOP' },
  DSUP: { titleFa: 'سرپرست حفاری کارگاه', pillar: 'DRILLING', defaultScope: 'WORKSHOP' },
  DMGR: { titleFa: 'مدیر کل عملیات حفاری', pillar: 'DRILLING', defaultScope: 'ALL' },
  INSP: { titleFa: 'ناظر مقیم سایت زمین‌شناسی', pillar: 'SUPERVISION', defaultScope: 'WORKSHOP' },
  SLDR: { titleFa: 'سرپرست کل نظارت و اکتشافات', pillar: 'SUPERVISION', defaultScope: 'ALL' },
  SMGR: { titleFa: 'مدیر کل نظارت و زمین‌شناسی', pillar: 'SUPERVISION', defaultScope: 'ALL' },
  EXP: { titleFa: 'مدیر بخش اکتشاف کارفرما', pillar: 'EXEC', defaultScope: 'ALL' },
  MINE: { titleFa: 'مدیر مجتمع معدنی', pillar: 'EXEC', defaultScope: 'ALL' },
  CEO: { titleFa: 'مدیریت عالی هلدینگ (CEO)', pillar: 'EXEC', defaultScope: 'ALL' },
  ADM: { titleFa: 'مدیریت سیستم و پشتیبانی (ADM)', pillar: 'EXEC', defaultScope: 'ALL' }
};

export interface ImpersonationInfoDTO {
  id: number;
  adminUserId: number;
  adminFullName: string;
  reason: string;
  expiresAt: string;
}

export interface AuthUserDTO {
  id: number;
  username: string;
  employeeCode: string;
  fullName: string;
  roleCode: RoleCode;
  roleTitleFa: string;
  pillar: Pillar;
  scopeType: ScopeType;
  workshopId: number | null;
  workshopCode: string | null;
  workshopName: string | null;
  isActive: boolean;
  impersonation: ImpersonationInfoDTO | null;
}

export interface WorkshopDTO {
  id: number;
  code: string;
  name: string;
  isActive: boolean;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogDTO {
  id: number;
  actorUserId: number | null;
  actorFullName: string;
  actorRole: string;
  impersonatedByUserId: number | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeJson: string | null;
  afterJson: string | null;
  reason: string | null;
  createdAt: string;
}
