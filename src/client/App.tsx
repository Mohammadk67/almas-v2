import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowsClockwise,
  Buildings,
  CheckCircle,
  ClockCounterClockwise,
  Compass,
  Database,
  DotsThreeOutline,
  DownloadSimple,
  HardHat,
  ListChecks,
  MapTrifold,
  Plus,
  ShieldCheck,
  SignOut,
  TextAa,
  UploadSimple,
  Users,
  UserSwitch,
  WarningCircle,
  Wrench
} from '@phosphor-icons/react';
import {
  DELAY_CATEGORY_FA,
  POINT_TYPE_FA,
  ROLE_META,
  STAFF_ROLE_FA,
  type AuditLogDTO,
  type AuthUserDTO,
  type ConsumableItemDTO,
  type DelayCategory,
  type DelayReasonDTO,
  type RigDTO,
  type RoleCode,
  type SpatialPointDTO,
  type SpatialPointType,
  type StaffDTO,
  type StaffJobRole,
  type WorkshopDTO
} from '../shared/types';
import { ApiError, apiRequest } from './api';
import { GisMapPanel } from './components/GisMapPanel';
import {
  DictionariesPanel,
  RigsPanel,
  SpatialPanel,
  StaffPanel
} from './components/Phase2Panels';
import { ManagedModal, OverlayProvider, useOverlay } from './overlay';

type TabKey =
  | 'workshops'
  | 'rigs'
  | 'spatial'
  | 'map'
  | 'staff'
  | 'dictionaries'
  | 'users'
  | 'audit'
  | 'backups';

type FontScale = 'sm' | 'md' | 'lg';
type CoordInputMode = 'WGS84' | 'UTM';

interface BackupSnapshotItem {
  id: number;
  schemaVersion: string;
  backupType: string;
  recordCounts: Record<string, number>;
  checksumSha256: string;
  createdAt: string;
}

interface BackupValidationState {
  valid: boolean;
  errors: string[];
  summary: {
    schemaVersion: string;
    createdAt: string;
    recordCounts: Record<string, number>;
    checksumSha256: string;
  } | null;
}

function AlmasAppInner() {
  const { openOverlay, closeOverlay } = useOverlay();

  const [loading, setLoading] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [user, setUser] = useState<AuthUserDTO | null>(null);
  const [impersonationEnabled, setImpersonationEnabled] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('workshops');
  const [fontScale, setFontScale] = useState<FontScale>('md');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // داده‌های سرور
  const [workshops, setWorkshops] = useState<WorkshopDTO[]>([]);
  const [users, setUsers] = useState<AuthUserDTO[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogDTO[]>([]);
  const [snapshots, setSnapshots] = useState<BackupSnapshotItem[]>([]);
  const [rigs, setRigs] = useState<RigDTO[]>([]);
  const [spatialPoints, setSpatialPoints] = useState<SpatialPointDTO[]>([]);
  const [staffList, setStaffList] = useState<StaffDTO[]>([]);
  const [delayReasons, setDelayReasons] = useState<DelayReasonDTO[]>([]);
  const [consumables, setConsumables] = useState<ConsumableItemDTO[]>([]);

  // فرم‌های ورود
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [bsUsername, setBsUsername] = useState('');
  const [bsEmployeeCode, setBsEmployeeCode] = useState('');
  const [bsFullName, setBsFullName] = useState('');
  const [bsPassword, setBsPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // فرم‌های فاز ۱
  const [wsCode, setWsCode] = useState('');
  const [wsName, setWsName] = useState('');
  const [wsSample, setWsSample] = useState(false);

  const [uUsername, setUUsername] = useState('');
  const [uEmpCode, setUEmpCode] = useState('');
  const [uFullName, setUFullName] = useState('');
  const [uPassword, setUPassword] = useState('');
  const [uRole, setURole] = useState<RoleCode>('TECH');
  const [uWorkshopId, setUWorkshopId] = useState<string>('');

  const [impToggleReason, setImpToggleReason] = useState('');
  const [impTargetId, setImpTargetId] = useState<string>('');
  const [impReason, setImpReason] = useState('');
  const [impDuration, setImpDuration] = useState('15');

  const [uploadedBackupText, setUploadedBackupText] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [backupValidation, setBackupValidation] = useState<BackupValidationState | null>(null);
  const [restoreReason, setRestoreReason] = useState('');

  // فرم‌های فاز ۲
  const [rigCode, setRigCode] = useState('');
  const [rigName, setRigName] = useState('');
  const [rigModel, setRigModel] = useState('');
  const [rigWsId, setRigWsId] = useState('');
  const [rigSample, setRigSample] = useState(false);

  const [moveRigTarget, setMoveRigTarget] = useState<RigDTO | null>(null);
  const [moveRigWsId, setMoveRigWsId] = useState('');
  const [moveRigReason, setMoveRigReason] = useState('');

  const [ptCode, setPtCode] = useState('');
  const [ptType, setPtType] = useState<SpatialPointType>('BOREHOLE');
  const [ptWsId, setPtWsId] = useState('');
  const [ptCoordMode, setPtCoordMode] = useState<CoordInputMode>('WGS84');
  const [ptLat, setPtLat] = useState('');
  const [ptLng, setPtLng] = useState('');
  const [ptUtmZone, setPtUtmZone] = useState('39');
  const [ptUtmX, setPtUtmX] = useState('');
  const [ptUtmY, setPtUtmY] = useState('');
  const [ptElev, setPtElev] = useState('');
  const [ptTargetDepth, setPtTargetDepth] = useState('');
  const [ptSample, setPtSample] = useState(false);

  const [stCode, setStCode] = useState('');
  const [stName, setStName] = useState('');
  const [stRole, setStRole] = useState<StaffJobRole>('DRILLER');
  const [stWsId, setStWsId] = useState('');
  const [stPhone, setStPhone] = useState('');
  const [stSample, setStSample] = useState(false);

  const [delayTitle, setDelayTitle] = useState('');
  const [delayCat, setDelayCat] = useState<DelayCategory>('TECHNICAL');
  const [consName, setConsName] = useState('');
  const [consUnit, setConsUnit] = useState('');

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 4500);
  }, []);

  const handleTabChange = useCallback(
    (nextTab: TabKey) => {
      setActiveTab(nextTab);
      closeOverlay();
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [closeOverlay]
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-font-scale', fontScale);
  }, [fontScale]);

  const loadSession = useCallback(async () => {
    setLoading(true);
    try {
      const bs = await apiRequest<{ needsBootstrap: boolean }>('/api/v1/auth/bootstrap-status');
      setNeedsBootstrap(bs.needsBootstrap);
      if (!bs.needsBootstrap) {
        const me = await apiRequest<{ user: AuthUserDTO | null; impersonationEnabled: boolean }>(
          '/api/v1/auth/me'
        );
        setUser(me.user);
        setImpersonationEnabled(me.impersonationEnabled);
      } else {
        setUser(null);
      }
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'خطا در بررسی وضعیت سرور.');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const loadTabData = useCallback(
    async (tab: TabKey, currentUser: AuthUserDTO) => {
      try {
        if (tab === 'workshops') {
          const res = await apiRequest<{ workshops: WorkshopDTO[] }>('/api/v1/workshops');
          setWorkshops(res.workshops);
        } else if (tab === 'rigs') {
          const [rRes, wRes] = await Promise.all([
            apiRequest<{ rigs: RigDTO[] }>('/api/v1/rigs'),
            apiRequest<{ workshops: WorkshopDTO[] }>('/api/v1/workshops')
          ]);
          setRigs(rRes.rigs);
          setWorkshops(wRes.workshops);
        } else if (tab === 'spatial' || tab === 'map') {
          const [spRes, wRes] = await Promise.all([
            apiRequest<{ points: SpatialPointDTO[] }>('/api/v1/spatial-points'),
            apiRequest<{ workshops: WorkshopDTO[] }>('/api/v1/workshops')
          ]);
          setSpatialPoints(spRes.points);
          setWorkshops(wRes.workshops);
        } else if (tab === 'staff') {
          const [sRes, wRes] = await Promise.all([
            apiRequest<{ staff: StaffDTO[] }>('/api/v1/staff'),
            apiRequest<{ workshops: WorkshopDTO[] }>('/api/v1/workshops')
          ]);
          setStaffList(sRes.staff);
          setWorkshops(wRes.workshops);
        } else if (tab === 'dictionaries') {
          const [dRes, cRes] = await Promise.all([
            apiRequest<{ delayReasons: DelayReasonDTO[] }>('/api/v1/dictionaries/delay-reasons'),
            apiRequest<{ consumables: ConsumableItemDTO[] }>('/api/v1/dictionaries/consumables')
          ]);
          setDelayReasons(dRes.delayReasons);
          setConsumables(cRes.consumables);
        } else if (tab === 'users' && currentUser.roleCode === 'ADM') {
          const [uRes, wRes, meRes] = await Promise.all([
            apiRequest<{ users: AuthUserDTO[] }>('/api/v1/users'),
            apiRequest<{ workshops: WorkshopDTO[] }>('/api/v1/workshops'),
            apiRequest<{ user: AuthUserDTO | null; impersonationEnabled: boolean }>('/api/v1/auth/me')
          ]);
          setUsers(uRes.users);
          setWorkshops(wRes.workshops);
          setImpersonationEnabled(meRes.impersonationEnabled);
        } else if (tab === 'audit' && ['ADM', 'CEO', 'MINE', 'EXP'].includes(currentUser.roleCode)) {
          const res = await apiRequest<{ logs: AuditLogDTO[] }>('/api/v1/audit?limit=100');
          setAuditLogs(res.logs);
        } else if (tab === 'backups' && currentUser.roleCode === 'ADM') {
          const res = await apiRequest<{ snapshots: BackupSnapshotItem[] }>('/api/v1/backups');
          setSnapshots(res.snapshots);
        }
      } catch (err) {
        showToast('error', err instanceof ApiError ? err.message : 'خطا در دریافت داده‌ها.');
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (user) {
      void loadTabData(activeTab, user);
    }
  }, [user, activeTab, loadTabData]);

  async function handleBootstrap(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest<{ user: AuthUserDTO }>('/api/v1/auth/bootstrap', {
        method: 'POST',
        body: JSON.stringify({
          username: bsUsername,
          employeeCode: bsEmployeeCode,
          fullName: bsFullName,
          password: bsPassword
        })
      });
      setNeedsBootstrap(false);
      setUser(res.user);
      showToast('success', 'حساب اولیه مدیر سیستم ساخته شد.');
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'خطا در راه‌اندازی اولیه.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest<{ user: AuthUserDTO }>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: loginUsername, password: loginPassword })
      });
      setUser(res.user);
      setLoginPassword('');
      handleTabChange('workshops');
      showToast('success', `خوش آمدید، ${res.user.fullName}`);
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'ورود ناموفق بود.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    try {
      await apiRequest('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // ignore network error on logout
    }
    setUser(null);
    setWorkshops([]);
    setUsers([]);
    setAuditLogs([]);
    setSnapshots([]);
    setRigs([]);
    setSpatialPoints([]);
    setStaffList([]);
    showToast('success', 'از حساب کاربری خارج شدید.');
  }

  async function handleCreateWorkshop(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/workshops', {
        method: 'POST',
        body: JSON.stringify({ code: wsCode, name: wsName, isSample: wsSample })
      });
      setWsCode('');
      setWsName('');
      setWsSample(false);
      closeOverlay();
      if (user) await loadTabData('workshops', user);
      showToast('success', 'کارگاه جدید ثبت شد.');
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'ثبت کارگاه انجام نشد.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const scopeType = ROLE_META[uRole].defaultScope;
      await apiRequest('/api/v1/users', {
        method: 'POST',
        body: JSON.stringify({
          username: uUsername,
          employeeCode: uEmpCode,
          fullName: uFullName,
          password: uPassword,
          roleCode: uRole,
          scopeType,
          workshopId: scopeType === 'WORKSHOP' && uWorkshopId ? Number(uWorkshopId) : null
        })
      });
      setUUsername('');
      setUEmpCode('');
      setUFullName('');
      setUPassword('');
      setUWorkshopId('');
      closeOverlay();
      if (user) await loadTabData('users', user);
      showToast('success', 'حساب کاربری فردی ایجاد شد.');
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'ایجاد حساب کاربری انجام نشد.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleImpersonationSetting(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest<{ impersonationEnabled: boolean }>(
        '/api/v1/auth/impersonation/setting',
        {
          method: 'POST',
          body: JSON.stringify({ enabled: !impersonationEnabled, reason: impToggleReason })
        }
      );
      setImpersonationEnabled(res.impersonationEnabled);
      setImpToggleReason('');
      closeOverlay();
      showToast(
        'success',
        res.impersonationEnabled ? 'ورود جای کاربر فعال شد.' : 'ورود جای کاربر غیرفعال شد.'
      );
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'تغییر تنظیم انجام نشد.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStartImpersonation(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest<{ user: AuthUserDTO }>('/api/v1/auth/impersonation/start', {
        method: 'POST',
        body: JSON.stringify({
          targetUserId: Number(impTargetId),
          reason: impReason,
          durationMinutes: Number(impDuration)
        })
      });
      setUser(res.user);
      setImpReason('');
      handleTabChange('workshops');
      showToast('success', `نشست کنترل‌شده به جای ${res.user.fullName} آغاز شد.`);
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'شروع ورود جای کاربر رد شد.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStopImpersonation() {
    try {
      await apiRequest('/api/v1/auth/impersonation/stop', { method: 'POST' });
      setUser(null);
      showToast('success', 'نشست ورود جای کاربر پایان یافت.');
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'پایان نشست انجام نشد.');
    }
  }

  async function handleCreateBackup() {
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/backups/create', { method: 'POST' });
      if (user) await loadTabData('backups', user);
      showToast('success', 'پشتیبان جدید ایجاد شد.');
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'ساخت پشتیبان انجام نشد.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleBackupFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFileName(file.name);
    setBackupValidation(null);
    const reader = new FileReader();
    reader.onload = () => {
      setUploadedBackupText(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsText(file, 'utf-8');
  }

  async function handleValidateBackup() {
    if (!uploadedBackupText) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/backups/validate', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawJson: uploadedBackupText })
      });
      const data = (await res.json()) as BackupValidationState;
      setBackupValidation(data);
      showToast(data.valid ? 'success' : 'error', data.valid ? 'فایل معتبر است.' : 'فایل رد شد.');
    } catch {
      showToast('error', 'خطا در اعتبارسنجی فایل پشتیبان.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRestoreBackup(e: FormEvent) {
    e.preventDefault();
    if (!uploadedBackupText) return;
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/backups/restore', {
        method: 'POST',
        body: JSON.stringify({ rawJson: uploadedBackupText, reason: restoreReason })
      });
      setRestoreReason('');
      setBackupValidation(null);
      setUploadedBackupText('');
      setUploadedFileName('');
      if (user) await loadTabData('backups', user);
      showToast('success', 'بازیابی امن انجام شد.');
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'بازیابی رد شد.');
    } finally {
      setSubmitting(false);
    }
  }

  // --- عملیات فاز ۲ ---
  async function handleCreateRig(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/rigs', {
        method: 'POST',
        body: JSON.stringify({
          rigCode,
          name: rigName,
          model: rigModel || null,
          workshopId: Number(rigWsId),
          isSample: rigSample
        })
      });
      setRigCode('');
      setRigName('');
      setRigModel('');
      setRigWsId('');
      setRigSample(false);
      closeOverlay();
      if (user) await loadTabData('rigs', user);
      showToast('success', 'دستگاه حفاری ثبت شد.');
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'ثبت دستگاه انجام نشد.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMoveRig(e: FormEvent) {
    e.preventDefault();
    if (!moveRigTarget) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/v1/rigs/${moveRigTarget.id}/move`, {
        method: 'POST',
        body: JSON.stringify({
          targetWorkshopId: Number(moveRigWsId),
          reason: moveRigReason
        })
      });
      setMoveRigTarget(null);
      setMoveRigWsId('');
      setMoveRigReason('');
      closeOverlay();
      if (user) await loadTabData('rigs', user);
      showToast('success', 'جابه‌جایی دستگاه با ثبت تاریخچه انجام شد.');
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'جابه‌جایی انجام نشد.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateSpatialPoint(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        pointCode: ptCode,
        pointType: ptType,
        workshopId: Number(ptWsId),
        elevationM: Number(ptElev),
        targetDepthM: ptType === 'BOREHOLE' ? Number(ptTargetDepth) : null,
        isSample: ptSample
      };
      if (ptCoordMode === 'WGS84') {
        payload.lat = Number(ptLat);
        payload.lng = Number(ptLng);
      } else {
        payload.utmZone = Number(ptUtmZone);
        payload.utmX = Number(ptUtmX);
        payload.utmY = Number(ptUtmY);
      }

      await apiRequest('/api/v1/spatial-points', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      setPtCode('');
      setPtLat('');
      setPtLng('');
      setPtUtmX('');
      setPtUtmY('');
      setPtElev('');
      setPtTargetDepth('');
      setPtSample(false);
      closeOverlay();
      if (user) await loadTabData('spatial', user);
      showToast('success', 'نقطه مکانی با همگامی WGS84/UTM ثبت شد.');
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'ثبت نقطه انجام نشد.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateStaff(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/staff', {
        method: 'POST',
        body: JSON.stringify({
          personnelCode: stCode,
          fullName: stName,
          jobRole: stRole,
          workshopId: Number(stWsId),
          phone: stPhone || null,
          isSample: stSample
        })
      });
      setStCode('');
      setStName('');
      setStPhone('');
      setStSample(false);
      closeOverlay();
      if (user) await loadTabData('staff', user);
      showToast('success', 'پرسنل جدید ثبت شد.');
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'ثبت پرسنل انجام نشد.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateDelayReason(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/dictionaries/delay-reasons', {
        method: 'POST',
        body: JSON.stringify({ title: delayTitle, category: delayCat })
      });
      setDelayTitle('');
      closeOverlay();
      if (user) await loadTabData('dictionaries', user);
      showToast('success', 'علت توقف ثبت شد.');
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'ثبت علت توقف رد شد.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateConsumable(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/dictionaries/consumables', {
        method: 'POST',
        body: JSON.stringify({ name: consName, unit: consUnit })
      });
      setConsName('');
      setConsUnit('');
      closeOverlay();
      if (user) await loadTabData('dictionaries', user);
      showToast('success', 'قلم مصرفی ثبت شد.');
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'ثبت قلم مصرفی انجام نشد.');
    } finally {
      setSubmitting(false);
    }
  }

  const toastNode = toast ? (
    <div className={`toast-bar ${toast.type === 'success' ? 'toast-success' : 'toast-error'}`}>
      {toast.type === 'success' ? <CheckCircle size={20} weight="bold" /> : <WarningCircle size={20} weight="bold" />}
      <span>{toast.text}</span>
    </div>
  ) : null;

  if (loading) {
    return (
      <div className="auth-center">
        <div className="auth-card" style={{ textAlign: 'center' }}>
          <ArrowsClockwise size={32} color="#1d4ed8" />
          <p style={{ marginTop: 10, fontWeight: 700 }}>در حال اتصال به سرور...</p>
        </div>
      </div>
    );
  }

  if (needsBootstrap) {
    return (
      <div className="auth-center">
        {toastNode}
        <div className="auth-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <ShieldCheck size={32} color="#1d4ed8" />
            <div>
              <h1 style={{ fontSize: '1.15rem', fontWeight: 800 }}>راه‌اندازی اولیه سامانه الماس</h1>
              <p style={{ fontSize: '0.82rem', color: 'var(--color-muted)' }}>
                ایجاد اولین حساب فردی مدیر سیستم (ADM)
              </p>
            </div>
          </div>
          <form onSubmit={handleBootstrap}>
            <div className="field-group">
              <label className="field-label" htmlFor="bs-fullname">نام و نام خانوادگی واقعی</label>
              <input id="bs-fullname" className="input" required minLength={2} value={bsFullName} onChange={(e) => setBsFullName(e.target.value)} />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="bs-emp">کد پرسنلی یکتا</label>
              <input id="bs-emp" className="input" required minLength={2} dir="ltr" value={bsEmployeeCode} onChange={(e) => setBsEmployeeCode(e.target.value)} />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="bs-user">نام کاربری (انگلیسی)</label>
              <input id="bs-user" className="input" required minLength={3} dir="ltr" value={bsUsername} onChange={(e) => setBsUsername(e.target.value)} />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="bs-pass">رمز عبور (حداقل ۸ کاراکتر)</label>
              <input id="bs-pass" className="input" type="password" required minLength={8} dir="ltr" value={bsPassword} onChange={(e) => setBsPassword(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>
              ساخت حساب مدیر سیستم و ورود
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="auth-center">
        {toastNode}
        <div className="auth-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
            <ShieldCheck size={32} color="#1d4ed8" />
            <div>
              <h1 style={{ fontSize: '1.15rem', fontWeight: 800 }}>سامانه نظارت حفاری الماس</h1>
              <p style={{ fontSize: '0.82rem', color: 'var(--color-muted)' }}>ورود با حساب کاربری فردی</p>
            </div>
          </div>
          <form onSubmit={handleLogin}>
            <div className="field-group">
              <label className="field-label" htmlFor="login-user">نام کاربری</label>
              <input id="login-user" className="input" required dir="ltr" value={loginUsername} onChange={(e) => setLoginUsername(e.target.value)} autoComplete="username" />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="login-pass">رمز عبور</label>
              <input id="login-pass" className="input" type="password" required dir="ltr" value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} autoComplete="current-password" />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>
              ورود امن به سامانه
            </button>
          </form>
        </div>
      </div>
    );
  }

  const isFieldRole = ['TECH', 'DSUP', 'INSP'].includes(user.roleCode);
  const iconWeight: 'bold' | 'duotone' = isFieldRole ? 'bold' : 'duotone';

  const canManageRigs = ['ADM', 'DMGR', 'EXP', 'MINE', 'CEO'].includes(user.roleCode);
  const canManageSpatial = ['ADM', 'SLDR', 'SMGR', 'EXP', 'MINE', 'CEO'].includes(user.roleCode);
  const canManageStaff = ['ADM', 'DMGR', 'DSUP', 'EXP', 'MINE', 'CEO'].includes(user.roleCode);
  const canManageDicts = ['ADM', 'DMGR', 'SLDR', 'SMGR', 'EXP', 'MINE', 'CEO'].includes(user.roleCode);

  const navItems: { key: TabKey; label: string; shortLabel: string; icon: JSX.Element; visible: boolean }[] = [
    { key: 'workshops', label: 'کارگاه‌ها', shortLabel: 'کارگاه‌ها', icon: <Buildings size={20} weight={iconWeight} />, visible: true },
    { key: 'rigs', label: 'دستگاه‌ها', shortLabel: 'دستگاه‌ها', icon: <Wrench size={20} weight={iconWeight} />, visible: true },
    { key: 'spatial', label: 'گمانه‌ها و نقاط', shortLabel: 'گمانه‌ها', icon: <Compass size={20} weight={iconWeight} />, visible: true },
    { key: 'map', label: 'نقشه GIS', shortLabel: 'نقشه', icon: <MapTrifold size={20} weight={iconWeight} />, visible: true },
    { key: 'staff', label: 'پرسنل کارگاه', shortLabel: 'پرسنل', icon: <HardHat size={20} weight={iconWeight} />, visible: true },
    { key: 'dictionaries', label: 'دیکشنری‌ها', shortLabel: 'دیکشنری', icon: <ListChecks size={20} weight={iconWeight} />, visible: true },
    { key: 'users', label: 'حساب‌های فردی', shortLabel: 'کاربران', icon: <Users size={20} weight={iconWeight} />, visible: user.roleCode === 'ADM' },
    {
      key: 'audit',
      label: 'دفتر رویداد ممیزی',
      shortLabel: 'ممیزی',
      icon: <ClockCounterClockwise size={20} weight={iconWeight} />,
      visible: ['ADM', 'CEO', 'MINE', 'EXP'].includes(user.roleCode)
    },
    { key: 'backups', label: 'پشتیبان و بازیابی', shortLabel: 'پشتیبان', icon: <Database size={20} weight={iconWeight} />, visible: user.roleCode === 'ADM' }
  ];

  const visibleNav = navItems.filter((item) => item.visible);
  const mobilePrimaryNav = visibleNav.slice(0, 4);
  const mobileMoreNav = visibleNav.slice(4);
  const isMoreActive = mobileMoreNav.some((item) => item.key === activeTab);

  return (
    <div className="app-shell">
      {toastNode}

      <aside className="sidebar" aria-label="ناوبری اصلی دسکتاپ">
        <div className="brand-box">
          <ShieldCheck size={28} color="#60a5fa" weight="duotone" />
          <div>
            <div className="brand-title">سامانه الماس v2</div>
            <div className="brand-sub">نظارت حفاری مغزه‌گیری</div>
          </div>
        </div>

        <nav className="nav-list">
          {visibleNav.map((item) => (
            <button
              key={item.key}
              type="button"
              data-tab-btn={item.key}
              className={`nav-btn ${activeTab === item.key ? 'active' : ''}`}
              onClick={() => handleTabChange(item.key)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <button type="button" className="btn btn-danger" onClick={handleLogout}>
          <SignOut size={18} weight="bold" />
          <span>خروج از حساب</span>
        </button>
      </aside>

      <div className="main-column">
        {user.impersonation && (
          <div className="imp-banner">
            <span>
              ورود جای کاربر فعال — مدیر: {user.impersonation.adminFullName} | دلیل:{' '}
              {user.impersonation.reason} | انقضا:{' '}
              {new Date(user.impersonation.expiresAt).toLocaleTimeString('fa-IR')}
            </span>
            <button type="button" className="btn btn-danger btn-sm" onClick={handleStopImpersonation}>
              پایان ورود جای کاربر
            </button>
          </div>
        )}

        <header className="topbar">
          <div className="user-meta">
            <span className="user-name">{user.fullName}</span>
            <div className="user-submeta">
              <span className="badge badge-primary">{user.roleTitleFa}</span>
              <span className="badge badge-success">
                {user.scopeType === 'ALL' ? (
                  'کل کارگاه‌ها'
                ) : (
                  <>
                    <span className="code-ltr">{user.workshopCode ?? ''}</span>
                    <span> - {user.workshopName ?? ''}</span>
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="topbar-actions">
            <div className="desktop-font-controls">
              <TextAa size={18} color="#475569" />
              {(['sm', 'md', 'lg'] as FontScale[]).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  className={`btn btn-sm ${fontScale === sc ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setFontScale(sc)}
                >
                  {sc === 'sm' ? 'کوچک' : sc === 'md' ? 'عادی' : 'بزرگ'}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-outline btn-sm btn-icon mobile-font-trigger"
              onClick={() => openOverlay('font-settings')}
              aria-label="تنظیم اندازه فونت"
            >
              <TextAa size={18} weight="bold" />
            </button>

            <button
              type="button"
              className="btn btn-outline btn-sm btn-icon"
              onClick={() => void loadTabData(activeTab, user)}
              aria-label="تازه‌سازی"
            >
              <ArrowsClockwise size={18} weight="bold" />
            </button>

            <button type="button" className="btn btn-danger btn-sm" onClick={handleLogout} aria-label="خروج">
              <SignOut size={16} weight="bold" />
              <span>خروج</span>
            </button>
          </div>
        </header>

        <main className="content-body">
          {activeTab === 'workshops' && (
            <section className="card" data-tab-panel="workshops">
              <div className="card-header">
                <h1 className="card-title">
                  <Buildings size={22} color="#1d4ed8" weight={iconWeight} />
                  <span>کارگاه‌های مجاز ({workshops.length})</span>
                </h1>
                {user.roleCode === 'ADM' && (
                  <div className="card-header-actions">
                    <button type="button" className="btn btn-primary" onClick={() => openOverlay('create-workshop')}>
                      <Plus size={18} weight="bold" />
                      <span>افزودن کارگاه</span>
                    </button>
                  </div>
                )}
              </div>

              {workshops.length === 0 ? (
                <div className="empty-state">هنوز هیچ کارگاهی در محدوده دسترسی شما ثبت نشده است.</div>
              ) : (
                <>
                  <div className="mobile-card-list">
                    {workshops.map((w) => (
                      <article className="record-card" key={w.id}>
                        <div className="record-card-head">
                          <strong>{w.name}</strong>
                          <span className="badge badge-primary code-ltr">{w.code}</span>
                        </div>
                        <div className="record-card-grid">
                          <div className="record-row">
                            <span className="record-key">شناسه</span>
                            <span className="record-val">{w.id}</span>
                          </div>
                          <div className="record-row">
                            <span className="record-key">نوع داده</span>
                            <span className={`badge ${w.isSample ? 'badge-warning' : 'badge-primary'}`}>
                              {w.isSample ? 'داده نمونه' : 'داده واقعی'}
                            </span>
                          </div>
                          <div className="record-row">
                            <span className="record-key">وضعیت</span>
                            <span className={`badge ${w.isActive ? 'badge-success' : 'badge-danger'}`}>
                              {w.isActive ? 'فعال' : 'غیرفعال'}
                            </span>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>

                  <div className="desktop-table table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>شناسه</th>
                          <th>کد یکتا</th>
                          <th>نام کارگاه</th>
                          <th>برچسب داده</th>
                          <th>وضعیت</th>
                        </tr>
                      </thead>
                      <tbody>
                        {workshops.map((w) => (
                          <tr key={w.id}>
                            <td>{w.id}</td>
                            <td dir="ltr" style={{ fontWeight: 700 }}>{w.code}</td>
                            <td>{w.name}</td>
                            <td>
                              <span className={`badge ${w.isSample ? 'badge-warning' : 'badge-primary'}`}>
                                {w.isSample ? 'داده نمونه' : 'داده واقعی'}
                              </span>
                            </td>
                            <td>
                              <span className={`badge ${w.isActive ? 'badge-success' : 'badge-danger'}`}>
                                {w.isActive ? 'فعال' : 'غیرفعال'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          )}

          {activeTab === 'rigs' && (
            <RigsPanel
              rigs={rigs}
              canManage={canManageRigs}
              iconWeight={iconWeight}
              onOpenCreate={() => openOverlay('create-rig')}
              onOpenMove={(rig) => {
                setMoveRigTarget(rig);
                setMoveRigWsId('');
                setMoveRigReason('');
                openOverlay('move-rig');
              }}
            />
          )}

          {activeTab === 'spatial' && (
            <SpatialPanel
              points={spatialPoints}
              canManage={canManageSpatial}
              iconWeight={iconWeight}
              onOpenCreate={() => openOverlay('create-spatial')}
            />
          )}

          {activeTab === 'map' && (
            <GisMapPanel
              points={spatialPoints}
              workshops={workshops}
              iconWeight={iconWeight}
              canCreatePoint={canManageSpatial}
              onCreatePointAt={(lat, lng) => {
                setPtCoordMode('WGS84');
                setPtLat(lat.toFixed(6));
                setPtLng(lng.toFixed(6));
                openOverlay('create-spatial');
              }}
            />
          )}

          {activeTab === 'staff' && (
            <StaffPanel
              staff={staffList}
              canManage={canManageStaff}
              iconWeight={iconWeight}
              onOpenCreate={() => {
                setStWsId(user.workshopId ? String(user.workshopId) : '');
                openOverlay('create-staff');
              }}
            />
          )}

          {activeTab === 'dictionaries' && (
            <DictionariesPanel
              delayReasons={delayReasons}
              consumables={consumables}
              canManage={canManageDicts}
              iconWeight={iconWeight}
              onOpenCreateDelay={() => openOverlay('create-delay')}
              onOpenCreateConsumable={() => openOverlay('create-consumable')}
            />
          )}

          {activeTab === 'users' && user.roleCode === 'ADM' && (
            <section className="card" data-tab-panel="users">
              <div className="card-header">
                <h1 className="card-title">
                  <Users size={22} color="#1d4ed8" weight={iconWeight} />
                  <span>مدیریت حساب‌های فردی</span>
                </h1>
                <div className="card-header-actions">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => openOverlay('toggle-impersonation')}>
                    <UserSwitch size={18} />
                    <span>ورود جای کاربر: {impersonationEnabled ? 'روشن' : 'خاموش'}</span>
                  </button>
                  {impersonationEnabled && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => openOverlay('start-impersonation')}>
                      <UserSwitch size={18} />
                      <span>شروع ورود جای کاربر</span>
                    </button>
                  )}
                  <button type="button" className="btn btn-success btn-sm" onClick={() => openOverlay('create-user')}>
                    <Plus size={18} weight="bold" />
                    <span>حساب فردی جدید</span>
                  </button>
                </div>
              </div>

              {users.length === 0 ? (
                <div className="empty-state">کاربری یافت نشد.</div>
              ) : (
                <>
                  <div className="mobile-card-list">
                    {users.map((u) => (
                      <article className="record-card" key={u.id}>
                        <div className="record-card-head">
                          <strong>{u.fullName}</strong>
                          <span className={`badge ${u.isActive ? 'badge-success' : 'badge-danger'}`}>
                            {u.isActive ? 'فعال' : 'غیرفعال'}
                          </span>
                        </div>
                        <div className="record-card-grid">
                          <div className="record-row">
                            <span className="record-key">نقش</span>
                            <span className="record-val">{u.roleTitleFa}</span>
                          </div>
                          <div className="record-row">
                            <span className="record-key">نام کاربری</span>
                            <span className="record-val code-ltr">{u.username}</span>
                          </div>
                          <div className="record-row">
                            <span className="record-key">کد پرسنلی</span>
                            <span className="record-val code-ltr">{u.employeeCode}</span>
                          </div>
                          <div className="record-row">
                            <span className="record-key">محدوده</span>
                            <span className="record-val">
                              {u.scopeType === 'ALL' ? (
                                'کل کارگاه‌ها'
                              ) : (
                                <>
                                  <span className="code-ltr">{u.workshopCode ?? ''}</span>
                                  <span> - {u.workshopName ?? ''}</span>
                                </>
                              )}
                            </span>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>

                  <div className="desktop-table table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>شناسه</th>
                          <th>نام واقعی</th>
                          <th>نام کاربری</th>
                          <th>کد پرسنلی</th>
                          <th>نقش</th>
                          <th>محدوده کارگاه</th>
                          <th>وضعیت</th>
                        </tr>
                      </thead>
                      <tbody>
                        {users.map((u) => (
                          <tr key={u.id}>
                            <td>{u.id}</td>
                            <td><strong>{u.fullName}</strong></td>
                            <td dir="ltr">{u.username}</td>
                            <td dir="ltr">{u.employeeCode}</td>
                            <td>{u.roleTitleFa}</td>
                            <td>
                              {u.scopeType === 'ALL' ? 'کل کارگاه‌ها' : `${u.workshopCode ?? ''} - ${u.workshopName ?? ''}`}
                            </td>
                            <td>
                              <span className={`badge ${u.isActive ? 'badge-success' : 'badge-danger'}`}>
                                {u.isActive ? 'فعال' : 'غیرفعال'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          )}

          {activeTab === 'audit' && ['ADM', 'CEO', 'MINE', 'EXP'].includes(user.roleCode) && (
            <section className="card" data-tab-panel="audit">
              <div className="card-header">
                <h1 className="card-title">
                  <ClockCounterClockwise size={22} color="#1d4ed8" weight={iconWeight} />
                  <span>دفتر رویداد ممیزی</span>
                </h1>
              </div>

              {auditLogs.length === 0 ? (
                <div className="empty-state">هنوز رویدادی ثبت نشده است.</div>
              ) : (
                <>
                  <div className="mobile-card-list">
                    {auditLogs.map((log) => (
                      <article className="record-card" key={log.id}>
                        <div className="record-card-head">
                          <span className="badge badge-primary code-ltr">{log.action}</span>
                          <span className="code-ltr" style={{ fontSize: '0.78rem', color: 'var(--color-muted)' }}>#{log.id}</span>
                        </div>
                        <div className="record-card-grid">
                          <div className="record-row">
                            <span className="record-key">شخص واقعی</span>
                            <span className="record-val">{log.actorFullName} ({log.actorRole})</span>
                          </div>
                          <div className="record-row">
                            <span className="record-key">موجودیت</span>
                            <span className="record-val code-ltr">{log.entityType}#{log.entityId}</span>
                          </div>
                          <div className="record-row">
                            <span className="record-key">زمان</span>
                            <span className="record-val code-ltr">{new Date(log.createdAt).toLocaleString('fa-IR')}</span>
                          </div>
                          {log.reason && (
                            <div className="record-row">
                              <span className="record-key">دلیل</span>
                              <span className="record-val">{log.reason}</span>
                            </div>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>

                  <div className="desktop-table table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>زمان</th>
                          <th>شخص واقعی</th>
                          <th>نقش</th>
                          <th>جای کاربر</th>
                          <th>عملیات</th>
                          <th>موجودیت</th>
                          <th>دلیل</th>
                        </tr>
                      </thead>
                      <tbody>
                        {auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td>{log.id}</td>
                            <td dir="ltr">{new Date(log.createdAt).toLocaleString('fa-IR')}</td>
                            <td>{log.actorFullName}</td>
                            <td>{log.actorRole}</td>
                            <td>{log.impersonatedByUserId ?? '—'}</td>
                            <td dir="ltr" style={{ fontWeight: 700 }}>{log.action}</td>
                            <td dir="ltr">{log.entityType}#{log.entityId}</td>
                            <td>{log.reason ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          )}

          {activeTab === 'backups' && user.roleCode === 'ADM' && (
            <div data-tab-panel="backups">
              <section className="card">
                <div className="card-header">
                  <h1 className="card-title">
                    <Database size={22} color="#1d4ed8" weight={iconWeight} />
                    <span>پشتیبان‌گیری امن سمت سرور</span>
                  </h1>
                  <div className="card-header-actions">
                    <button type="button" className="btn btn-primary" onClick={handleCreateBackup} disabled={submitting}>
                      <Plus size={18} weight="bold" />
                      <span>ایجاد پشتیبان دستی</span>
                    </button>
                  </div>
                </div>

                {snapshots.length === 0 ? (
                  <div className="empty-state">هنوز هیچ پشتیبانی ثبت نشده است.</div>
                ) : (
                  <>
                    <div className="mobile-card-list">
                      {snapshots.map((s) => (
                        <article className="record-card" key={s.id}>
                          <div className="record-card-head">
                            <span className="badge badge-primary code-ltr">{s.backupType}</span>
                            <span className="code-ltr" style={{ fontSize: '0.8rem' }}>{new Date(s.createdAt).toLocaleString('fa-IR')}</span>
                          </div>
                          <div className="record-card-grid">
                            <div className="record-row">
                              <span className="record-key">نسخه</span>
                              <span className="record-val code-ltr">{s.schemaVersion}</span>
                            </div>
                            <div className="record-row">
                              <span className="record-key">شمارش</span>
                              <span className="record-val code-ltr">
                                W:{s.recordCounts.workshops ?? 0} | U:{s.recordCounts.users ?? 0} | A:{s.recordCounts.audit_logs ?? 0}
                              </span>
                            </div>
                          </div>
                          <a className="btn btn-outline btn-sm" href={`/api/v1/backups/${s.id}/download`} style={{ textDecoration: 'none' }}>
                            <DownloadSimple size={16} />
                            <span>دانلود JSON</span>
                          </a>
                        </article>
                      ))}
                    </div>

                    <div className="desktop-table table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>شناسه</th>
                            <th>نوع</th>
                            <th>نسخه اسکیما</th>
                            <th>شمارش رکوردها</th>
                            <th>تاریخ ایجاد</th>
                            <th>دانلود</th>
                          </tr>
                        </thead>
                        <tbody>
                          {snapshots.map((s) => (
                            <tr key={s.id}>
                              <td>{s.id}</td>
                              <td><span className="badge badge-primary">{s.backupType}</span></td>
                              <td dir="ltr">{s.schemaVersion}</td>
                              <td dir="ltr">
                                W:{s.recordCounts.workshops ?? 0} | U:{s.recordCounts.users ?? 0} | A:{s.recordCounts.audit_logs ?? 0}
                              </td>
                              <td dir="ltr">{new Date(s.createdAt).toLocaleString('fa-IR')}</td>
                              <td>
                                <a className="btn btn-outline btn-sm" href={`/api/v1/backups/${s.id}/download`} style={{ textDecoration: 'none' }}>
                                  <DownloadSimple size={16} />
                                  <span>دانلود JSON</span>
                                </a>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>

              <section className="card">
                <div className="card-header">
                  <h2 className="card-title">
                    <UploadSimple size={22} color="#059669" weight={iconWeight} />
                    <span>اعتبارسنجی و بازیابی امن</span>
                  </h2>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="backup-file">انتخاب فایل پشتیبان (.json)</label>
                  <input id="backup-file" type="file" accept=".json,application/json" onChange={handleBackupFileChange} />
                  {uploadedFileName && (
                    <span style={{ fontSize: '0.84rem', color: 'var(--color-muted)' }}>فایل انتخاب‌شده: {uploadedFileName}</span>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
                  <button type="button" className="btn btn-outline" disabled={!uploadedBackupText || submitting} onClick={handleValidateBackup}>
                    اعتبارسنجی ساختار و امضای فایل
                  </button>
                </div>

                {backupValidation && (
                  <div
                    className="card"
                    style={{
                      background: backupValidation.valid ? 'var(--color-success-soft)' : 'var(--color-danger-soft)',
                      borderColor: backupValidation.valid ? 'var(--color-success)' : 'var(--color-danger)'
                    }}
                  >
                    {backupValidation.valid && backupValidation.summary ? (
                      <div>
                        <strong>فایل پشتیبان معتبر است و آماده بازیابی می‌باشد.</strong>
                        <form onSubmit={handleRestoreBackup} style={{ marginTop: 12 }}>
                          <div className="field-group">
                            <label className="field-label" htmlFor="restore-reason">دلیل اجباری بازیابی (حداقل ۵ کاراکتر)</label>
                            <input id="restore-reason" className="input" required minLength={5} value={restoreReason} onChange={(e) => setRestoreReason(e.target.value)} />
                          </div>
                          <button type="submit" className="btn btn-success" disabled={submitting}>
                            اجرای بازیابی امن
                          </button>
                        </form>
                      </div>
                    ) : (
                      <div>
                        <strong>فایل پشتیبان رد شد:</strong>
                        <ul style={{ marginTop: 8, paddingRight: 18 }}>
                          {backupValidation.errors.map((er, idx) => (
                            <li key={idx}>{er}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>
          )}
        </main>

        <nav className="mobile-bottom-nav" aria-label="ناوبری پایین موبایل">
          {mobilePrimaryNav.map((item) => (
            <button
              key={item.key}
              type="button"
              data-mobile-tab-btn={item.key}
              className={`mobile-nav-item ${activeTab === item.key ? 'active' : ''}`}
              onClick={() => handleTabChange(item.key)}
            >
              {item.icon}
              <span>{item.shortLabel}</span>
            </button>
          ))}
          {mobileMoreNav.length > 0 && (
            <button
              type="button"
              data-mobile-more-btn="true"
              className={`mobile-nav-item ${isMoreActive ? 'active' : ''}`}
              onClick={() => openOverlay('more-menu')}
            >
              <DotsThreeOutline size={20} weight={iconWeight} />
              <span>بیشتر</span>
            </button>
          )}
        </nav>
      </div>

      {/* منوی «بیشتر» موبایل از طریق Overlay Manager */}
      <ManagedModal id="more-menu" title="بخش‌های بیشتر">
        <div className="more-menu-grid">
          {mobileMoreNav.map((item) => (
            <button
              key={item.key}
              type="button"
              data-more-tab-btn={item.key}
              className={`more-menu-btn ${activeTab === item.key ? 'active' : ''}`}
              onClick={() => handleTabChange(item.key)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </ManagedModal>

      <ManagedModal id="font-settings" title="تنظیم اندازه فونت">
        <div style={{ display: 'flex', gap: 8 }}>
          {(['sm', 'md', 'lg'] as FontScale[]).map((sc) => (
            <button
              key={sc}
              type="button"
              className={`btn ${fontScale === sc ? 'btn-primary' : 'btn-outline'}`}
              style={{ flex: 1 }}
              onClick={() => {
                setFontScale(sc);
                closeOverlay();
              }}
            >
              {sc === 'sm' ? 'کوچک' : sc === 'md' ? 'عادی' : 'بزرگ'}
            </button>
          ))}
        </div>
      </ManagedModal>

      {/* مدال‌های فاز ۱ */}
      <ManagedModal id="create-workshop" title="ثبت کارگاه جدید">
        <form onSubmit={handleCreateWorkshop}>
          <div className="field-group">
            <label className="field-label" htmlFor="ws-code">کد یکتای کارگاه (انگلیسی)</label>
            <input id="ws-code" className="input" required dir="ltr" value={wsCode} onChange={(e) => setWsCode(e.target.value)} placeholder="WS-01" />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="ws-name">نام کامل کارگاه</label>
            <input id="ws-name" className="input" required value={wsName} onChange={(e) => setWsName(e.target.value)} />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <input type="checkbox" checked={wsSample} onChange={(e) => setWsSample(e.target.checked)} />
            <span>برچسب داده نمونه آزمایشی</span>
          </label>
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>ذخیره کارگاه</button>
        </form>
      </ManagedModal>

      <ManagedModal id="create-user" title="ایجاد حساب کاربری فردی">
        <form onSubmit={handleCreateUser}>
          <div className="field-group">
            <label className="field-label" htmlFor="u-fullname">نام و نام خانوادگی واقعی</label>
            <input id="u-fullname" className="input" required value={uFullName} onChange={(e) => setUFullName(e.target.value)} />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="u-emp">کد پرسنلی یکتا</label>
            <input id="u-emp" className="input" required dir="ltr" value={uEmpCode} onChange={(e) => setUEmpCode(e.target.value)} />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="u-username">نام کاربری (انگلیسی)</label>
            <input id="u-username" className="input" required dir="ltr" value={uUsername} onChange={(e) => setUUsername(e.target.value)} />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="u-pass">رمز عبور (حداقل ۸ کاراکتر)</label>
            <input id="u-pass" className="input" type="password" required minLength={8} dir="ltr" value={uPassword} onChange={(e) => setUPassword(e.target.value)} />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="u-role">نقش سازمانی</label>
            <select id="u-role" className="input" value={uRole} onChange={(e) => setURole(e.target.value as RoleCode)}>
              {(Object.keys(ROLE_META) as RoleCode[]).map((rc) => (
                <option key={rc} value={rc}>{ROLE_META[rc].titleFa} ({rc})</option>
              ))}
            </select>
          </div>
          {ROLE_META[uRole].defaultScope === 'WORKSHOP' && (
            <div className="field-group">
              <label className="field-label" htmlFor="u-ws">کارگاه اختصاصی</label>
              <select id="u-ws" className="input" required value={uWorkshopId} onChange={(e) => setUWorkshopId(e.target.value)}>
                <option value="">-- انتخاب کارگاه --</option>
                {workshops.map((w) => (
                  <option key={w.id} value={w.id}>{w.code} — {w.name}</option>
                ))}
              </select>
            </div>
          )}
          <button type="submit" className="btn btn-success" style={{ width: '100%' }} disabled={submitting}>ایجاد حساب فردی</button>
        </form>
      </ManagedModal>

      <ManagedModal id="toggle-impersonation" title={impersonationEnabled ? 'غیرفعال‌سازی ورود جای کاربر' : 'فعال‌سازی موقت ورود جای کاربر'}>
        <form onSubmit={handleToggleImpersonationSetting}>
          <div className="field-group">
            <label className="field-label" htmlFor="imp-toggle-reason">دلیل اجباری (حداقل ۵ کاراکتر)</label>
            <input id="imp-toggle-reason" className="input" required minLength={5} value={impToggleReason} onChange={(e) => setImpToggleReason(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>ثبت تغییر</button>
        </form>
      </ManagedModal>

      <ManagedModal id="start-impersonation" title="ورود کنترل‌شده جای کاربر دیگر">
        <form onSubmit={handleStartImpersonation}>
          <div className="field-group">
            <label className="field-label" htmlFor="imp-target">کاربر مقصد</label>
            <select id="imp-target" className="input" required value={impTargetId} onChange={(e) => setImpTargetId(e.target.value)}>
              <option value="">-- انتخاب کاربر --</option>
              {users.filter((u) => u.id !== user.id && u.isActive).map((u) => (
                <option key={u.id} value={u.id}>{u.fullName} ({u.roleTitleFa})</option>
              ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="imp-reason">دلیل اجباری (حداقل ۵ کاراکتر)</label>
            <input id="imp-reason" className="input" required minLength={5} value={impReason} onChange={(e) => setImpReason(e.target.value)} />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="imp-dur">مدت محدود (۵ تا ۳۰ دقیقه)</label>
            <input id="imp-dur" className="input" type="number" min={5} max={30} required value={impDuration} onChange={(e) => setImpDuration(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>شروع نشست زمان‌دار</button>
        </form>
      </ManagedModal>

      {/* مدال‌های فاز ۲ */}
      <ManagedModal id="create-rig" title="ثبت دستگاه حفاری">
        <form onSubmit={handleCreateRig}>
          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="rig-code">کد یکتای دستگاه</label>
              <input id="rig-code" className="input" required dir="ltr" value={rigCode} onChange={(e) => setRigCode(e.target.value)} placeholder="RIG-01" />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="rig-name">نام دستگاه</label>
              <input id="rig-name" className="input" required value={rigName} onChange={(e) => setRigName(e.target.value)} placeholder="دستگاه مغزه‌گیری ۱" />
            </div>
          </div>
          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="rig-model">مدل (اختیاری)</label>
              <input id="rig-model" className="input" dir="ltr" value={rigModel} onChange={(e) => setRigModel(e.target.value)} placeholder="CS14" />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="rig-ws">کارگاه محل استقرار</label>
              <select id="rig-ws" className="input" required value={rigWsId} onChange={(e) => setRigWsId(e.target.value)}>
                <option value="">-- انتخاب کارگاه --</option>
                {workshops.map((w) => (
                  <option key={w.id} value={w.id}>{w.code} — {w.name}</option>
                ))}
              </select>
            </div>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <input type="checkbox" checked={rigSample} onChange={(e) => setRigSample(e.target.checked)} />
            <span>برچسب داده نمونه</span>
          </label>
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>ذخیره دستگاه</button>
        </form>
      </ManagedModal>

      <ManagedModal id="move-rig" title={`جابه‌جایی دستگاه ${moveRigTarget?.rigCode ?? ''}`}>
        <form onSubmit={handleMoveRig}>
          <div className="field-group">
            <label className="field-label" htmlFor="move-rig-ws">کارگاه مقصد</label>
            <select id="move-rig-ws" className="input" required value={moveRigWsId} onChange={(e) => setMoveRigWsId(e.target.value)}>
              <option value="">-- انتخاب کارگاه مقصد --</option>
              {workshops
                .filter((w) => w.id !== moveRigTarget?.currentWorkshopId)
                .map((w) => (
                  <option key={w.id} value={w.id}>{w.code} — {w.name}</option>
                ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="move-rig-reason">دلیل جابه‌جایی (حداقل ۵ کاراکتر)</label>
            <input id="move-rig-reason" className="input" required minLength={5} value={moveRigReason} onChange={(e) => setMoveRigReason(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>ثبت جابه‌جایی</button>
        </form>
      </ManagedModal>

      <ManagedModal id="create-spatial" title="ثبت گمانه یا نقطه مکانی">
        <form onSubmit={handleCreateSpatialPoint}>
          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="pt-code">کد یکتای نقطه / گمانه</label>
              <input id="pt-code" className="input" required dir="ltr" value={ptCode} onChange={(e) => setPtCode(e.target.value)} placeholder="BH-01" />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="pt-type">نوع نقطه</label>
              <select id="pt-type" className="input" value={ptType} onChange={(e) => setPtType(e.target.value as SpatialPointType)}>
                {(Object.keys(POINT_TYPE_FA) as SpatialPointType[]).map((t) => (
                  <option key={t} value={t}>{POINT_TYPE_FA[t]}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="pt-ws">کارگاه</label>
            <select id="pt-ws" className="input" required value={ptWsId} onChange={(e) => setPtWsId(e.target.value)}>
              <option value="">-- انتخاب کارگاه --</option>
              {workshops.map((w) => (
                <option key={w.id} value={w.id}>{w.code} — {w.name}</option>
              ))}
            </select>
          </div>

          <div className="chip-row">
            <button type="button" className={`chip-btn ${ptCoordMode === 'WGS84' ? 'active' : ''}`} onClick={() => setPtCoordMode('WGS84')}>
              ورود با WGS84 (عرض/طول)
            </button>
            <button type="button" className={`chip-btn ${ptCoordMode === 'UTM' ? 'active' : ''}`} onClick={() => setPtCoordMode('UTM')}>
              ورود با UTM (زون/X/Y)
            </button>
          </div>

          {ptCoordMode === 'WGS84' ? (
            <div className="form-grid-2">
              <div className="field-group">
                <label className="field-label" htmlFor="pt-lat">عرض جغرافیایی (Lat)</label>
                <input id="pt-lat" className="input" type="number" step="any" required dir="ltr" value={ptLat} onChange={(e) => setPtLat(e.target.value)} placeholder="32.48412" />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="pt-lng">طول جغرافیایی (Lng)</label>
                <input id="pt-lng" className="input" type="number" step="any" required dir="ltr" value={ptLng} onChange={(e) => setPtLng(e.target.value)} placeholder="53.84215" />
              </div>
            </div>
          ) : (
            <>
              <div className="field-group">
                <label className="field-label" htmlFor="pt-zone">زون UTM</label>
                <input id="pt-zone" className="input" type="number" min={1} max={60} required dir="ltr" value={ptUtmZone} onChange={(e) => setPtUtmZone(e.target.value)} />
              </div>
              <div className="form-grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="pt-utmx">UTM X (Easting)</label>
                  <input id="pt-utmx" className="input" type="number" step="any" required dir="ltr" value={ptUtmX} onChange={(e) => setPtUtmX(e.target.value)} />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="pt-utmy">UTM Y (Northing)</label>
                  <input id="pt-utmy" className="input" type="number" step="any" required dir="ltr" value={ptUtmY} onChange={(e) => setPtUtmY(e.target.value)} />
                </div>
              </div>
            </>
          )}

          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="pt-elev">ارتفاع از سطح دریا (متر)</label>
              <input id="pt-elev" className="input" type="number" step="any" required dir="ltr" value={ptElev} onChange={(e) => setPtElev(e.target.value)} />
            </div>
            {ptType === 'BOREHOLE' && (
              <div className="field-group">
                <label className="field-label" htmlFor="pt-depth">عمق هدف گمانه (متر)</label>
                <input id="pt-depth" className="input" type="number" step="any" min={1} required dir="ltr" value={ptTargetDepth} onChange={(e) => setPtTargetDepth(e.target.value)} />
              </div>
            )}
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <input type="checkbox" checked={ptSample} onChange={(e) => setPtSample(e.target.checked)} />
            <span>برچسب داده نمونه</span>
          </label>
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>ثبت نقطه مکانی</button>
        </form>
      </ManagedModal>

      <ManagedModal id="create-staff" title="ثبت پرسنل اجرایی">
        <form onSubmit={handleCreateStaff}>
          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="st-code">کد پرسنلی</label>
              <input id="st-code" className="input" required dir="ltr" value={stCode} onChange={(e) => setStCode(e.target.value)} />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="st-name">نام و نام خانوادگی</label>
              <input id="st-name" className="input" required value={stName} onChange={(e) => setStName(e.target.value)} />
            </div>
          </div>
          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="st-role">سمت</label>
              <select id="st-role" className="input" value={stRole} onChange={(e) => setStRole(e.target.value as StaffJobRole)}>
                {(Object.keys(STAFF_ROLE_FA) as StaffJobRole[]).map((r) => (
                  <option key={r} value={r}>{STAFF_ROLE_FA[r]}</option>
                ))}
              </select>
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="st-ws">کارگاه</label>
              <select id="st-ws" className="input" required value={stWsId} onChange={(e) => setStWsId(e.target.value)}>
                <option value="">-- انتخاب کارگاه --</option>
                {workshops.map((w) => (
                  <option key={w.id} value={w.id}>{w.code} — {w.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="st-phone">شماره تماس (اختیاری)</label>
            <input id="st-phone" className="input" dir="ltr" value={stPhone} onChange={(e) => setStPhone(e.target.value)} />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <input type="checkbox" checked={stSample} onChange={(e) => setStSample(e.target.checked)} />
            <span>برچسب داده نمونه</span>
          </label>
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>ذخیره پرسنل</button>
        </form>
      </ManagedModal>

      <ManagedModal id="create-delay" title="افزودن علت توقف استاندارد">
        <form onSubmit={handleCreateDelayReason}>
          <div className="field-group">
            <label className="field-label" htmlFor="delay-title">عنوان دقیق علت توقف (واژه‌های کلی مثل «سایر» مجاز نیست)</label>
            <input id="delay-title" className="input" required minLength={2} value={delayTitle} onChange={(e) => setDelayTitle(e.target.value)} placeholder="مثال: شکستگی مته الماسه" />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="delay-cat">دسته‌بندی</label>
            <select id="delay-cat" className="input" value={delayCat} onChange={(e) => setDelayCat(e.target.value as DelayCategory)}>
              {(Object.keys(DELAY_CATEGORY_FA) as DelayCategory[]).map((cat) => (
                <option key={cat} value={cat}>{DELAY_CATEGORY_FA[cat]}</option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>ثبت علت توقف</button>
        </form>
      </ManagedModal>

      <ManagedModal id="create-consumable" title="افزودن قلم مصرفی">
        <form onSubmit={handleCreateConsumable}>
          <div className="field-group">
            <label className="field-label" htmlFor="cons-name">نام قلم مصرفی</label>
            <input id="cons-name" className="input" required minLength={2} value={consName} onChange={(e) => setConsName(e.target.value)} placeholder="مثال: بنتونیت" />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="cons-unit">واحد اندازه‌گیری</label>
            <input id="cons-unit" className="input" required minLength={1} value={consUnit} onChange={(e) => setConsUnit(e.target.value)} placeholder="کیسه / لیتر / عدد" />
          </div>
          <button type="submit" className="btn btn-success" style={{ width: '100%' }} disabled={submitting}>ثبت قلم مصرفی</button>
        </form>
      </ManagedModal>
    </div>
  );
}

export function App() {
  return (
    <OverlayProvider>
      <AlmasAppInner />
    </OverlayProvider>
  );
}