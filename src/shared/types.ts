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

// --- Phase 2 DTOs ---

export interface RigDTO {
  id: number;
  rigCode: string;
  name: string;
  model: string | null;
  currentWorkshopId: number;
  workshopCode: string;
  workshopName: string;
  isActive: boolean;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
}

export type SpatialPointType = 'BOREHOLE' | 'PIT' | 'TRENCH' | 'BOUNDARY';
export type SpatialPointStatus = 'PLANNED' | 'ACTIVE' | 'COMPLETED' | 'SUSPENDED' | 'VOIDED';

export const POINT_TYPE_FA: Record<SpatialPointType, string> = {
  BOREHOLE: 'گمانه',
  PIT: 'چاهک',
  TRENCH: 'ترانشه',
  BOUNDARY: 'مرز محدوده'
};

export const POINT_STATUS_FA: Record<SpatialPointStatus, string> = {
  PLANNED: 'برنامه‌ریزی‌شده',
  ACTIVE: 'در حال حفاری',
  COMPLETED: 'خاتمه‌یافته',
  SUSPENDED: 'متوقف',
  VOIDED: 'باطل‌شده'
};

export interface SpatialPointDTO {
  id: number;
  pointCode: string;
  pointType: SpatialPointType;
  workshopId: number;
  workshopCode: string;
  workshopName: string;
  lat: number;
  lng: number;
  utmZone: number;
  utmX: number;
  utmY: number;
  elevationM: number;
  targetDepthM: number | null;
  currentDepthM: number;
  dip: number | null;
  azimuth: number | null;
  status: SpatialPointStatus;
  lockedRigId: number | null;
  lockedRigCode: string | null;
  notes: string | null;
  isActive: boolean;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
}

export type StaffJobRole = 'DRILLER' | 'ASSISTANT' | 'SUPERVISOR' | 'INSPECTOR' | 'OTHER';

export const STAFF_ROLE_FA: Record<StaffJobRole, string> = {
  DRILLER: 'حفار',
  ASSISTANT: 'کمک‌حفار',
  SUPERVISOR: 'سرپرست کارگاه',
  INSPECTOR: 'ناظر زمین‌شناسی',
  OTHER: 'پشتیبانی کارگاه'
};

export interface StaffDTO {
  id: number;
  personnelCode: string;
  fullName: string;
  jobRole: StaffJobRole;
  workshopId: number;
  workshopCode: string;
  workshopName: string;
  phone: string | null;
  isActive: boolean;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
}

export type DelayCategory = 'TECHNICAL' | 'GEOLOGY' | 'HSE' | 'LOGISTICS' | 'WEATHER' | 'CLIENT';

export const DELAY_CATEGORY_FA: Record<DelayCategory, string> = {
  TECHNICAL: 'فنی و دستگاه',
  GEOLOGY: 'زمین‌شناسی و سازند',
  HSE: 'ایمنی و HSE',
  LOGISTICS: 'تدارکات و سوخت',
  WEATHER: 'جوی و محیطی',
  CLIENT: 'کارفرما و مجوز'
};

export interface DelayReasonDTO {
  id: number;
  title: string;
  category: DelayCategory;
  isActive: boolean;
  createdAt: string;
}

export interface ConsumableItemDTO {
  id: number;
  name: string;
  unit: string;
  isActive: boolean;
  createdAt: string;
}