import {
  ArrowsLeftRight,
  Compass,
  HardHat,
  ListChecks,
  Plus,
  Wrench
} from '@phosphor-icons/react';
import {
  DELAY_CATEGORY_FA,
  POINT_STATUS_FA,
  POINT_TYPE_FA,
  STAFF_ROLE_FA,
  type ConsumableItemDTO,
  type DelayReasonDTO,
  type RigDTO,
  type SpatialPointDTO,
  type SpatialPointStatus,
  type StaffDTO
} from '../../shared/types';

function statusBadgeClass(status: SpatialPointStatus): string {
  if (status === 'COMPLETED') return 'badge-success';
  if (status === 'ACTIVE') return 'badge-primary';
  if (status === 'PLANNED') return 'badge-warning';
  if (status === 'VOIDED') return 'badge-danger';
  return 'badge-neutral';
}

export function RigsPanel({
  rigs,
  canManage,
  iconWeight,
  onOpenCreate,
  onOpenMove
}: {
  rigs: RigDTO[];
  canManage: boolean;
  iconWeight: 'bold' | 'duotone';
  onOpenCreate: () => void;
  onOpenMove: (rig: RigDTO) => void;
}) {
  return (
    <section className="card" data-tab-panel="rigs">
      <div className="card-header">
        <h1 className="card-title">
          <Wrench size={22} color="#1d4ed8" weight={iconWeight} />
          <span>دستگاه‌های حفاری ({rigs.length})</span>
        </h1>
        {canManage && (
          <div className="card-header-actions">
            <button type="button" className="btn btn-primary" onClick={onOpenCreate}>
              <Plus size={18} weight="bold" />
              <span>ثبت دستگاه</span>
            </button>
          </div>
        )}
      </div>

      {rigs.length === 0 ? (
        <div className="empty-state">هنوز دستگاه حفاری در محدوده دسترسی شما ثبت نشده است.</div>
      ) : (
        <>
          <div className="mobile-card-list">
            {rigs.map((r) => (
              <article className="record-card" key={r.id}>
                <div className="record-card-head">
                  <strong>{r.name}</strong>
                  <span className="badge badge-primary code-ltr">{r.rigCode}</span>
                </div>
                <div className="record-card-grid">
                  <div className="record-row">
                    <span className="record-key">کارگاه فعلی</span>
                    <span className="record-val">
                      <span className="code-ltr">{r.workshopCode}</span> — {r.workshopName}
                    </span>
                  </div>
                  {r.model && (
                    <div className="record-row">
                      <span className="record-key">مدل</span>
                      <span className="record-val">{r.model}</span>
                    </div>
                  )}
                  <div className="record-row">
                    <span className="record-key">وضعیت</span>
                    <span className={`badge ${r.isActive ? 'badge-success' : 'badge-danger'}`}>
                      {r.isActive ? 'فعال' : 'غیرفعال'}
                    </span>
                  </div>
                </div>
                {canManage && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => onOpenMove(r)}
                  >
                    <ArrowsLeftRight size={16} />
                    <span>جابه‌جایی بین کارگاه‌ها</span>
                  </button>
                )}
              </article>
            ))}
          </div>

          <div className="desktop-table table-wrap">
            <table>
              <thead>
                <tr>
                  <th>کد دستگاه</th>
                  <th>نام دستگاه</th>
                  <th>مدل</th>
                  <th>کارگاه فعلی</th>
                  <th>برچسب</th>
                  <th>وضعیت</th>
                  {canManage && <th>عملیات</th>}
                </tr>
              </thead>
              <tbody>
                {rigs.map((r) => (
                  <tr key={r.id}>
                    <td dir="ltr" style={{ fontWeight: 700 }}>{r.rigCode}</td>
                    <td>{r.name}</td>
                    <td>{r.model ?? '—'}</td>
                    <td>{r.workshopCode} — {r.workshopName}</td>
                    <td>
                      <span className={`badge ${r.isSample ? 'badge-warning' : 'badge-primary'}`}>
                        {r.isSample ? 'نمونه' : 'واقعی'}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${r.isActive ? 'badge-success' : 'badge-danger'}`}>
                        {r.isActive ? 'فعال' : 'غیرفعال'}
                      </span>
                    </td>
                    {canManage && (
                      <td>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => onOpenMove(r)}
                        >
                          <ArrowsLeftRight size={16} />
                          <span>جابه‌جایی</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

export function SpatialPanel({
  points,
  canManage,
  iconWeight,
  onOpenCreate
}: {
  points: SpatialPointDTO[];
  canManage: boolean;
  iconWeight: 'bold' | 'duotone';
  onOpenCreate: () => void;
}) {
  return (
    <section className="card" data-tab-panel="spatial">
      <div className="card-header">
        <h1 className="card-title">
          <Compass size={22} color="#1d4ed8" weight={iconWeight} />
          <span>گمانه‌ها و نقاط مکانی ({points.length})</span>
        </h1>
        {canManage && (
          <div className="card-header-actions">
            <button type="button" className="btn btn-primary" onClick={onOpenCreate}>
              <Plus size={18} weight="bold" />
              <span>ثبت نقطه / گمانه</span>
            </button>
          </div>
        )}
      </div>

      {points.length === 0 ? (
        <div className="empty-state">هنوز گمانه یا نقطه مکانی ثبت نشده است.</div>
      ) : (
        <>
          <div className="mobile-card-list">
            {points.map((p) => (
              <article className="record-card" key={p.id}>
                <div className="record-card-head">
                  <strong className="code-ltr">{p.pointCode}</strong>
                  <span className={`badge ${statusBadgeClass(p.status)}`}>
                    {POINT_STATUS_FA[p.status]}
                  </span>
                </div>
                <div className="record-card-grid">
                  <div className="record-row">
                    <span className="record-key">نوع / کارگاه</span>
                    <span className="record-val">
                      {POINT_TYPE_FA[p.pointType]} — <span className="code-ltr">{p.workshopCode}</span>
                    </span>
                  </div>
                  <div className="record-row">
                    <span className="record-key">عمق / ارتفاع</span>
                    <span className="record-val code-ltr">
                      {p.targetDepthM !== null ? `${p.currentDepthM}/${p.targetDepthM}m` : '—'} | Z:{p.elevationM}m
                    </span>
                  </div>
                  <div className="record-row">
                    <span className="record-key">WGS84</span>
                    <span className="record-val code-ltr">{p.lat}, {p.lng}</span>
                  </div>
                  <div className="record-row">
                    <span className="record-key">UTM (Z{p.utmZone})</span>
                    <span className="record-val code-ltr">{p.utmX}, {p.utmY}</span>
                  </div>
                </div>
              </article>
            ))}
          </div>

          <div className="desktop-table table-wrap">
            <table>
              <thead>
                <tr>
                  <th>کد نقطه</th>
                  <th>نوع</th>
                  <th>کارگاه</th>
                  <th>WGS84</th>
                  <th>UTM</th>
                  <th>ارتفاع (m)</th>
                  <th>عمق (فعلی/هدف)</th>
                  <th>وضعیت</th>
                </tr>
              </thead>
              <tbody>
                {points.map((p) => (
                  <tr key={p.id}>
                    <td dir="ltr" style={{ fontWeight: 700 }}>{p.pointCode}</td>
                    <td>{POINT_TYPE_FA[p.pointType]}</td>
                    <td>{p.workshopCode}</td>
                    <td dir="ltr">{p.lat}, {p.lng}</td>
                    <td dir="ltr">Z{p.utmZone}: {p.utmX}, {p.utmY}</td>
                    <td dir="ltr">{p.elevationM}</td>
                    <td dir="ltr">{p.targetDepthM !== null ? `${p.currentDepthM} / ${p.targetDepthM}` : '—'}</td>
                    <td>
                      <span className={`badge ${statusBadgeClass(p.status)}`}>
                        {POINT_STATUS_FA[p.status]}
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
  );
}

export function StaffPanel({
  staff,
  canManage,
  iconWeight,
  onOpenCreate
}: {
  staff: StaffDTO[];
  canManage: boolean;
  iconWeight: 'bold' | 'duotone';
  onOpenCreate: () => void;
}) {
  return (
    <section className="card" data-tab-panel="staff">
      <div className="card-header">
        <h1 className="card-title">
          <HardHat size={22} color="#1d4ed8" weight={iconWeight} />
          <span>پرسنل اجرایی کارگاه‌ها ({staff.length})</span>
        </h1>
        {canManage && (
          <div className="card-header-actions">
            <button type="button" className="btn btn-primary" onClick={onOpenCreate}>
              <Plus size={18} weight="bold" />
              <span>ثبت پرسنل</span>
            </button>
          </div>
        )}
      </div>

      {staff.length === 0 ? (
        <div className="empty-state">هنوز پرسنلی در محدوده دسترسی شما ثبت نشده است.</div>
      ) : (
        <>
          <div className="mobile-card-list">
            {staff.map((m) => (
              <article className="record-card" key={m.id}>
                <div className="record-card-head">
                  <strong>{m.fullName}</strong>
                  <span className="badge badge-primary code-ltr">{m.personnelCode}</span>
                </div>
                <div className="record-card-grid">
                  <div className="record-row">
                    <span className="record-key">سمت</span>
                    <span className="record-val">{STAFF_ROLE_FA[m.jobRole]}</span>
                  </div>
                  <div className="record-row">
                    <span className="record-key">کارگاه</span>
                    <span className="record-val">
                      <span className="code-ltr">{m.workshopCode}</span> — {m.workshopName}
                    </span>
                  </div>
                  {m.phone && (
                    <div className="record-row">
                      <span className="record-key">تماس</span>
                      <span className="record-val code-ltr">{m.phone}</span>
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
                  <th>کد پرسنلی</th>
                  <th>نام و نام خانوادگی</th>
                  <th>سمت</th>
                  <th>کارگاه</th>
                  <th>تلفن</th>
                  <th>وضعیت</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((m) => (
                  <tr key={m.id}>
                    <td dir="ltr" style={{ fontWeight: 700 }}>{m.personnelCode}</td>
                    <td>{m.fullName}</td>
                    <td>{STAFF_ROLE_FA[m.jobRole]}</td>
                    <td>{m.workshopCode} — {m.workshopName}</td>
                    <td dir="ltr">{m.phone ?? '—'}</td>
                    <td>
                      <span className={`badge ${m.isActive ? 'badge-success' : 'badge-danger'}`}>
                        {m.isActive ? 'فعال' : 'غیرفعال'}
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
  );
}

export function DictionariesPanel({
  delayReasons,
  consumables,
  canManage,
  iconWeight,
  onOpenCreateDelay,
  onOpenCreateConsumable
}: {
  delayReasons: DelayReasonDTO[];
  consumables: ConsumableItemDTO[];
  canManage: boolean;
  iconWeight: 'bold' | 'duotone';
  onOpenCreateDelay: () => void;
  onOpenCreateConsumable: () => void;
}) {
  return (
    <div data-tab-panel="dictionaries">
      <section className="card">
        <div className="card-header">
          <h1 className="card-title">
            <ListChecks size={22} color="#1d4ed8" weight={iconWeight} />
            <span>دیکشنری علت‌های توقف ({delayReasons.length})</span>
          </h1>
          {canManage && (
            <div className="card-header-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={onOpenCreateDelay}>
                <Plus size={16} weight="bold" />
                <span>افزودن علت توقف</span>
              </button>
            </div>
          )}
        </div>

        {delayReasons.length === 0 ? (
          <div className="empty-state">هنوز علت توقفی ثبت نشده است.</div>
        ) : (
          <div className="mobile-card-list" style={{ display: 'flex' }}>
            {delayReasons.map((d) => (
              <article className="record-card" key={d.id}>
                <div className="record-card-head">
                  <strong>{d.title}</strong>
                  <span className="badge badge-warning">{DELAY_CATEGORY_FA[d.category]}</span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <ListChecks size={22} color="#059669" weight={iconWeight} />
            <span>دیکشنری اقلام مصرفی ({consumables.length})</span>
          </h2>
          {canManage && (
            <div className="card-header-actions">
              <button type="button" className="btn btn-success btn-sm" onClick={onOpenCreateConsumable}>
                <Plus size={16} weight="bold" />
                <span>افزودن قلم مصرفی</span>
              </button>
            </div>
          )}
        </div>

        {consumables.length === 0 ? (
          <div className="empty-state">هنوز قلم مصرفی ثبت نشده است.</div>
        ) : (
          <div className="mobile-card-list" style={{ display: 'flex' }}>
            {consumables.map((c) => (
              <article className="record-card" key={c.id}>
                <div className="record-card-head">
                  <strong>{c.name}</strong>
                  <span className="badge badge-primary">واحد: {c.unit}</span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}