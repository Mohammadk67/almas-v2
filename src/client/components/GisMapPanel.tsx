import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ArrowsInSimple,
  ArrowsOutSimple,
  CaretDown,
  Crosshair,
  FunnelSimple,
  HandGrabbing,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  MapPinPlus,
  MapTrifold,
  Palette,
  Ruler,
  Scroll,
  Tag,
  Trash,
  WarningCircle
} from '@phosphor-icons/react';
import {
  POINT_STATUS_FA,
  POINT_TYPE_FA,
  type SpatialPointDTO,
  type SpatialPointStatus,
  type SpatialPointType,
  type WorkshopDTO
} from '../../shared/types';
import { ManagedModal, useOverlay } from '../overlay';

// مرکز و زوم پیش‌فرض مطابق فایل اصلی (فقط زمانی که هیچ نقطه معتبری ثبت نشده است)
const PROJECT_AREA_CENTER: [number, number] = [32.484, 53.842];
const PROJECT_DEFAULT_ZOOM = 15;
const BASEMAP_STORAGE_KEY = 'almas_gis_basemap_v2';
const STATUS_OVERLAY_ID = 'gis-status-select';

type BaseMapKey =
  | 'google-hybrid'
  | 'esri-sat'
  | 'google-sat'
  | 'esri-topo'
  | 'open-topo'
  | 'osm'
  | 'cad-offline';

interface OnlineBaseMapConfig {
  label: string;
  offline: false;
  url: string;
  attribution: string;
  maxNativeZoom: number;
}

interface OfflineBaseMapConfig {
  label: string;
  offline: true;
  attribution: string;
  maxNativeZoom: number;
}

type BaseMapConfig = OnlineBaseMapConfig | OfflineBaseMapConfig;

const BASE_MAPS: Record<BaseMapKey, BaseMapConfig> = {
  'google-hybrid': {
    label: 'Google Satellite Hybrid',
    offline: false,
    url: 'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
    attribution: '&copy; Google',
    maxNativeZoom: 20
  },
  'esri-sat': {
    label: 'ماهواره‌ای Esri',
    offline: false,
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    maxNativeZoom: 19
  },
  'google-sat': {
    label: 'Google Pure Satellite',
    offline: false,
    url: 'https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
    attribution: '&copy; Google',
    maxNativeZoom: 20
  },
  'esri-topo': {
    label: 'توپوگرافی Esri',
    offline: false,
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    maxNativeZoom: 19
  },
  'open-topo': {
    label: 'توپوگرافی OpenTopo',
    offline: false,
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenTopoMap',
    maxNativeZoom: 17
  },
  osm: {
    label: 'نقشه معابر OSM',
    offline: false,
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap',
    maxNativeZoom: 19
  },
  'cad-offline': {
    label: 'موتور نقشه‌برداری معدن CAD/GIS آفلاین',
    offline: true,
    attribution: 'Almas Offline CAD/GIS Grid',
    maxNativeZoom: 22
  }
};

const BASE_MAP_ORDER: BaseMapKey[] = [
  'google-hybrid',
  'esri-sat',
  'google-sat',
  'esri-topo',
  'open-topo',
  'osm',
  'cad-offline'
];

// رنگ‌های نهایی وضعیت‌ها: برنامه‌ریزی‌شده نارنجی، در حال حفاری آبی، خاتمه‌یافته سبز، متوقف خاکستری متمایل به مشکی، باطل‌شده قرمز
const STATUS_COLOR: Record<SpatialPointStatus, string> = {
  PLANNED: '#d97706',
  ACTIVE: '#1d4ed8',
  COMPLETED: '#059669',
  SUSPENDED: '#1e293b',
  VOIDED: '#dc2626'
};

const STATUS_STYLE: Record<
  'ALL' | SpatialPointStatus,
  { label: string; bg: string; border: string; text: string }
> = {
  ALL: {
    label: 'همه وضعیت‌ها',
    bg: '#f8fafc',
    border: '#cbd5e1',
    text: '#0f172a'
  },
  PLANNED: {
    label: POINT_STATUS_FA.PLANNED,
    bg: '#fffbeb',
    border: '#d97706',
    text: '#92400e'
  },
  ACTIVE: {
    label: POINT_STATUS_FA.ACTIVE,
    bg: '#eff6ff',
    border: '#1d4ed8',
    text: '#1e40af'
  },
  COMPLETED: {
    label: POINT_STATUS_FA.COMPLETED,
    bg: '#ecfdf5',
    border: '#059669',
    text: '#065f46'
  },
  SUSPENDED: {
    label: POINT_STATUS_FA.SUSPENDED,
    bg: '#f1f5f9',
    border: '#1e293b',
    text: '#0f172a'
  },
  VOIDED: {
    label: POINT_STATUS_FA.VOIDED,
    bg: '#fef2f2',
    border: '#dc2626',
    text: '#991b1b'
  }
};

const STATUS_OPTIONS: ('ALL' | SpatialPointStatus)[] = [
  'ALL',
  'PLANNED',
  'ACTIVE',
  'COMPLETED',
  'SUSPENDED',
  'VOIDED'
];

function isValidBaseMapKey(val: string | null): val is BaseMapKey {
  return val !== null && Object.prototype.hasOwnProperty.call(BASE_MAPS, val);
}

function getInitialBaseMap(): BaseMapKey {
  try {
    const saved = window.localStorage.getItem(BASEMAP_STORAGE_KEY);
    if (isValidBaseMapKey(saved)) return saved;
  } catch {
    // ignore storage access issues
  }
  return 'google-hybrid';
}

function tile2Lng(x: number, z: number): number {
  return (x / Math.pow(2, z)) * 360 - 180;
}

function tile2Lat(y: number, z: number): number {
  const n = Math.PI - (2 * Math.PI * y) / Math.pow(2, z);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

function wgs84ToUtm(lat: number, lng: number): { zone: number; x: number; y: number } {
  const a = 6378137.0;
  const e2 = 0.00669437999014;
  const ep2 = e2 / (1 - e2);
  const k0 = 0.9996;
  const zone = Math.floor((lng + 180) / 6) + 1;
  const lon0 = ((zone - 1) * 6 - 180 + 3) * (Math.PI / 180);
  const phi = lat * (Math.PI / 180);
  const lam = lng * (Math.PI / 180);

  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const tanPhi = Math.tan(phi);

  const N = a / Math.sqrt(1 - e2 * sinPhi * sinPhi);
  const T = tanPhi * tanPhi;
  const C = ep2 * cosPhi * cosPhi;
  const A = cosPhi * (lam - lon0);

  const M =
    a *
    ((1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 * e2 * e2) / 256) * phi -
      ((3 * e2) / 8 + (3 * e2 * e2) / 32 + (45 * e2 * e2 * e2) / 1024) * Math.sin(2 * phi) +
      ((15 * e2 * e2) / 256 + (45 * e2 * e2 * e2) / 1024) * Math.sin(4 * phi) -
      ((35 * e2 * e2 * e2) / 3072) * Math.sin(6 * phi));

  const x =
    k0 *
      N *
      (A +
        ((1 - T + C) * Math.pow(A, 3)) / 6 +
        ((5 - 18 * T + T * T + 72 * C - 58 * ep2) * Math.pow(A, 5)) / 120) +
    500000;

  let y =
    k0 *
    (M +
      N *
        tanPhi *
        ((A * A) / 2 +
          ((5 - T + 9 * C + 4 * C * C) * Math.pow(A, 4)) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * ep2) * Math.pow(A, 6)) / 720));

  if (lat < 0) y += 10000000;
  return {
    zone,
    x: Math.round(x * 100) / 100,
    y: Math.round(y * 100) / 100
  };
}

function createOfflineCadGridLayer(): L.GridLayer {
  const CadLayer = L.GridLayer.extend({
    createTile(coords: L.Coords): HTMLElement {
      const tile = document.createElement('canvas');
      const size = (this as L.GridLayer).getTileSize();
      tile.width = size.x;
      tile.height = size.y;

      const ctx = tile.getContext('2d');
      if (!ctx) return tile;

      ctx.fillStyle = '#0b1220';
      ctx.fillRect(0, 0, size.x, size.y);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      const step = size.x / 4;
      for (let i = 1; i < 4; i += 1) {
        const pos = Math.round(i * step) + 0.5;
        ctx.beginPath();
        ctx.moveTo(pos, 0);
        ctx.lineTo(pos, size.y);
        ctx.moveTo(0, pos);
        ctx.lineTo(size.x, pos);
        ctx.stroke();
      }

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, size.x - 1, size.y - 1);

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
      ctx.beginPath();
      ctx.moveTo(0, 6.5);
      ctx.lineTo(12, 6.5);
      ctx.moveTo(6.5, 0);
      ctx.lineTo(6.5, 12);
      ctx.stroke();

      const lat = tile2Lat(coords.y, coords.z);
      const lng = tile2Lng(coords.x, coords.z);
      ctx.fillStyle = 'rgba(186, 230, 253, 0.8)';
      ctx.font = '10px monospace';
      ctx.fillText(`N ${lat.toFixed(4)}`, 14, 14);
      ctx.fillText(`E ${lng.toFixed(4)}`, 14, 26);

      return tile;
    }
  });

  return new (CadLayer as unknown as new (opts?: L.GridLayerOptions) => L.GridLayer)({
    attribution: BASE_MAPS['cad-offline'].attribution,
    maxZoom: 22
  });
}

function formatDistanceFa(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} کیلومتر`;
  }
  return `${Math.round(meters)} متر`;
}

interface CoordReadout {
  lat: number;
  lng: number;
  zone: number;
  utmX: number;
  utmY: number;
  pinned: boolean;
}

interface GisMapPanelProps {
  points: SpatialPointDTO[];
  workshops: WorkshopDTO[];
  iconWeight: 'bold' | 'duotone';
  canCreatePoint: boolean;
  onCreatePointAt: (lat: number, lng: number) => void;
}

export function GisMapPanel({
  points,
  workshops,
  iconWeight,
  canCreatePoint,
  onCreatePointAt
}: GisMapPanelProps) {
  const overlay = useOverlay();
  const { openOverlay, closeOverlay } = overlay;
  const isStatusOpen = Object.values(overlay).includes(STATUS_OVERLAY_ID);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.Layer | null>(null);
  const featureGroupRef = useRef<L.LayerGroup | null>(null);
  const rulerGroupRef = useRef<L.LayerGroup | null>(null);
  const rulerActiveRef = useRef(false);
  const hasFittedInitialRef = useRef(false);

  const [baseMap, setBaseMap] = useState<BaseMapKey>(() => getInitialBaseMap());
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [rulerActive, setRulerActive] = useState(false);
  const [rulerPoints, setRulerPoints] = useState<[number, number][]>([]);

  const [workshopFilter, setWorkshopFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | SpatialPointType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | SpatialPointStatus>('ALL');

  const [isTouchOrMobile, setIsTouchOrMobile] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(max-width: 1023px), (pointer: coarse)').matches
      : false
  );
  const [mapInteractMode, setMapInteractMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [tileErrorCount, setTileErrorCount] = useState(0);

  const [liveCoord, setLiveCoord] = useState<CoordReadout>(() => {
    const utm = wgs84ToUtm(PROJECT_AREA_CENTER[0], PROJECT_AREA_CENTER[1]);
    return {
      lat: PROJECT_AREA_CENTER[0],
      lng: PROJECT_AREA_CENTER[1],
      zone: utm.zone,
      utmX: utm.x,
      utmY: utm.y,
      pinned: false
    };
  });

  useEffect(() => {
    rulerActiveRef.current = rulerActive;
  }, [rulerActive]);

  // پایش واقعی عرض Viewport و قابلیت لمسی (بدون User Agent)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px), (pointer: coarse)');
    const onChange = (e: MediaQueryListEvent) => setIsTouchOrMobile(e.matches);
    setIsTouchOrMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const handleBaseMapChange = useCallback((next: BaseMapKey) => {
    setBaseMap(next);
    setTileErrorCount(0);
    try {
      window.localStorage.setItem(BASEMAP_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const workshopOptions = useMemo(() => {
    const map = new Map<number, { id: number; code: string; name: string }>();
    for (const w of workshops) {
      map.set(w.id, { id: w.id, code: w.code, name: w.name });
    }
    for (const p of points) {
      if (!map.has(p.workshopId)) {
        map.set(p.workshopId, { id: p.workshopId, code: p.workshopCode, name: p.workshopName });
      }
    }
    return Array.from(map.values());
  }, [workshops, points]);

  const filteredPoints = useMemo(() => {
    return points.filter((p) => {
      if (workshopFilter !== 'ALL' && String(p.workshopId) !== workshopFilter) return false;
      if (typeFilter !== 'ALL' && p.pointType !== typeFilter) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      return true;
    });
  }, [points, workshopFilter, typeFilter, statusFilter]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (workshopFilter !== 'ALL') count += 1;
    if (typeFilter !== 'ALL') count += 1;
    if (statusFilter !== 'ALL') count += 1;
    return count;
  }, [workshopFilter, typeFilter, statusFilter]);

  const stats = useMemo(() => {
    return {
      total: filteredPoints.length,
      completed: filteredPoints.filter((p) => p.status === 'COMPLETED').length,
      active: filteredPoints.filter((p) => p.status === 'ACTIVE').length,
      planned: filteredPoints.filter((p) => p.status === 'PLANNED').length,
      pitsAndTrenches: filteredPoints.filter(
        (p) => p.pointType === 'PIT' || p.pointType === 'TRENCH'
      ).length,
      suspended: filteredPoints.filter((p) => p.status === 'SUSPENDED').length,
      voided: filteredPoints.filter((p) => p.status === 'VOIDED').length
    };
  }, [filteredPoints]);

  const rulerDistanceMeters = useMemo(() => {
    let total = 0;
    for (let i = 1; i < rulerPoints.length; i += 1) {
      total += L.latLng(rulerPoints[i - 1]).distanceTo(L.latLng(rulerPoints[i]));
    }
    return total;
  }, [rulerPoints]);

  const pageScrollModeActive = isTouchOrMobile && !mapInteractMode && !isFullscreen;

  const scheduleInvalidateSize = useCallback(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.invalidateSize({ animate: false });
    window.requestAnimationFrame(() => {
      mapInstanceRef.current?.invalidateSize({ animate: false });
    });
    window.setTimeout(() => {
      mapInstanceRef.current?.invalidateSize({ animate: false });
    }, 180);
  }, []);

  const fitAllPoints = useCallback(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const coords = filteredPoints.map((p): [number, number] => [p.lat, p.lng]);
    if (coords.length === 1) {
      map.setView(coords[0], PROJECT_DEFAULT_ZOOM);
    } else if (coords.length > 1) {
      map.fitBounds(coords, { padding: [36, 36], maxZoom: 17 });
    } else {
      map.setView(PROJECT_AREA_CENTER, PROJECT_DEFAULT_ZOOM);
    }
  }, [filteredPoints]);

  // راه‌اندازی اولیه نقشه Leaflet (zoomControl غیرفعال تا کنترل تکراری نباشد)
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapInstanceRef.current) return;

    const map = L.map(container, {
      center: PROJECT_AREA_CENTER,
      zoom: PROJECT_DEFAULT_ZOOM,
      maxZoom: 22,
      zoomControl: false,
      touchZoom: true
    });

    const featureGroup = L.layerGroup().addTo(map);
    const rulerGroup = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    featureGroupRef.current = featureGroup;
    rulerGroupRef.current = rulerGroup;

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      const utm = wgs84ToUtm(e.latlng.lat, e.latlng.lng);
      setLiveCoord((prev) =>
        prev.pinned
          ? prev
          : {
              lat: e.latlng.lat,
              lng: e.latlng.lng,
              zone: utm.zone,
              utmX: utm.x,
              utmY: utm.y,
              pinned: false
            }
      );
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      const utm = wgs84ToUtm(e.latlng.lat, e.latlng.lng);
      setLiveCoord({
        lat: e.latlng.lat,
        lng: e.latlng.lng,
        zone: utm.zone,
        utmX: utm.x,
        utmY: utm.y,
        pinned: true
      });
      if (rulerActiveRef.current) {
        setRulerPoints((prev) => [...prev, [e.latlng.lat, e.latlng.lng]]);
      }
    });

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    resizeObserver.observe(container);

    const onWindowResize = () => {
      map.invalidateSize({ animate: false });
    };
    window.addEventListener('resize', onWindowResize);
    window.addEventListener('orientationchange', onWindowResize);

    return () => {
      window.removeEventListener('resize', onWindowResize);
      window.removeEventListener('orientationchange', onWindowResize);
      resizeObserver.disconnect();
      map.remove();
      mapInstanceRef.current = null;
      baseLayerRef.current = null;
      featureGroupRef.current = null;
      rulerGroupRef.current = null;
      hasFittedInitialRef.current = false;
    };
  }, []);

  // مدیریت اسکرول صفحه در برابر حرکت روی نقشه + پشتیبانی دو انگشتی
  useEffect(() => {
    const map = mapInstanceRef.current;
    const container = mapContainerRef.current;
    if (!map || !container) return;

    if (pageScrollModeActive) {
      map.dragging.disable();
      map.touchZoom.enable();
    } else {
      map.dragging.enable();
      map.touchZoom.enable();
    }

    const onTouchStart = (e: TouchEvent) => {
      if (!pageScrollModeActive) return;
      if (e.touches.length >= 2) {
        map.dragging.enable();
      } else {
        map.dragging.disable();
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!pageScrollModeActive) return;
      if (e.touches.length >= 2) {
        e.preventDefault();
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!pageScrollModeActive) return;
      if (e.touches.length < 2) {
        map.dragging.disable();
      }
    };

    container.addEventListener('touchstart', onTouchStart, { passive: true });
    container.addEventListener('touchmove', onTouchMove, { passive: false });
    container.addEventListener('touchend', onTouchEnd, { passive: true });
    container.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchmove', onTouchMove);
      container.removeEventListener('touchend', onTouchEnd);
      container.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [pageScrollModeActive]);

  // تمام‌صفحه + invalidateSize + Escape
  useEffect(() => {
    scheduleInvalidateSize();
    if (!isFullscreen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen, scheduleInvalidateSize]);

  // تعویض لایه پایه بدون ریست مرکز، زوم یا فیلترها
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
      baseLayerRef.current = null;
    }

    setTileErrorCount(0);
    const cfg = BASE_MAPS[baseMap];

    if (cfg.offline) {
      const cadLayer = createOfflineCadGridLayer();
      cadLayer.addTo(map);
      baseLayerRef.current = cadLayer;
      return;
    }

    let failedTiles = 0;
    const onlineLayer = L.tileLayer(cfg.url, {
      maxNativeZoom: cfg.maxNativeZoom,
      maxZoom: 22,
      attribution: cfg.attribution
    });

    onlineLayer.on('tileerror', () => {
      failedTiles += 1;
      setTileErrorCount(failedTiles);
    });

    onlineLayer.on('tileload', () => {
      if (failedTiles > 0) {
        failedTiles = 0;
        setTileErrorCount(0);
      }
    });

    onlineLayer.addTo(map);
    baseLayerRef.current = onlineLayer;
  }, [baseMap]);

  // رندر نقاط، شکل متمایز چاهک/ترانشه (بنفش)، برچسب نام+عمق و مرز محدوده
  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = featureGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const bounds: [number, number][] = [];
    const boundaryCoords: [number, number][] = [];

    for (const p of filteredPoints) {
      const depthText =
        p.targetDepthM !== null ? `${p.currentDepthM} از ${p.targetDepthM} متر` : '—';
      const labelText =
        p.targetDepthM !== null ? `${p.pointCode} (${p.currentDepthM}/${p.targetDepthM}m)` : p.pointCode;

      const popupHtml = `
        <div dir="rtl" style="font-family: Vazirmatn, Tahoma, sans-serif; min-width: 190px; line-height: 1.7;">
          <div style="font-weight: 800; font-size: 0.95rem; margin-bottom: 4px;">${p.pointCode} (${POINT_TYPE_FA[p.pointType]})</div>
          <div>کارگاه: <strong>${p.workshopCode} - ${p.workshopName}</strong></div>
          <div>وضعیت: <strong>${POINT_STATUS_FA[p.status]}</strong></div>
          <div>عمق: <strong>${depthText}</strong></div>
          <div>ارتفاع: <strong>${p.elevationM} متر</strong></div>
          <div class="code-ltr" style="font-size: 0.78rem; color: #475569; margin-top: 4px;">
            WGS84: ${p.lat}, ${p.lng}<br/>
            UTM Z${p.utmZone}: ${p.utmX}, ${p.utmY}
          </div>
        </div>
      `;

      const markerTitle = `${p.pointCode} (${POINT_TYPE_FA[p.pointType]})`;
      let layer: L.Layer;
      if (p.pointType === 'PIT') {
        const icon = L.divIcon({
          className: 'gis-shape-icon',
          html: '<span class="gis-marker-hit"><span class="gis-shape-pit"></span></span>',
          iconSize: [44, 44],
          iconAnchor: [22, 22]
        });
        layer = L.marker([p.lat, p.lng], { icon, title: markerTitle, alt: markerTitle });
      } else if (p.pointType === 'TRENCH') {
        const icon = L.divIcon({
          className: 'gis-shape-icon',
          html: '<span class="gis-marker-hit"><span class="gis-shape-trench"></span></span>',
          iconSize: [44, 44],
          iconAnchor: [22, 22]
        });
        layer = L.marker([p.lat, p.lng], { icon, title: markerTitle, alt: markerTitle });
      } else {
        // نشانگر دایره‌ای با ناحیه لمسی ۴۴×۴۴ (ظاهر نشانه همان قطر قبلی است)
        const color = p.pointType === 'BOUNDARY' ? '#0284c7' : STATUS_COLOR[p.status];
        const size = p.pointType === 'BOREHOLE' ? 18 : 12;
        const icon = L.divIcon({
          className: 'gis-shape-icon',
          html: `<span class="gis-marker-hit"><span class="gis-marker-dot" style="width:${size}px;height:${size}px;background:${color}"></span></span>`,
          iconSize: [44, 44],
          iconAnchor: [22, 22]
        });
        layer = L.marker([p.lat, p.lng], { icon, title: markerTitle, alt: markerTitle });
      }

      layer.bindPopup(popupHtml);
      if (showLabels) {
        layer.bindTooltip(labelText, {
          permanent: true,
          direction: 'top',
          offset: [0, -10],
          className: 'gis-point-label'
        });
      }
      layer.addTo(group);
      bounds.push([p.lat, p.lng]);

      if (p.pointType === 'BOUNDARY') {
        boundaryCoords.push([p.lat, p.lng]);
      }
    }

    if (boundaryCoords.length >= 3) {
      L.polygon(boundaryCoords, {
        color: '#0284c7',
        weight: 2.5,
        dashArray: '8 6',
        fillColor: '#38bdf8',
        fillOpacity: 0.12
      }).addTo(group);
    } else if (boundaryCoords.length === 2) {
      L.polyline(boundaryCoords, {
        color: '#0284c7',
        weight: 2.5,
        dashArray: '8 6'
      }).addTo(group);
    }

    if (bounds.length === 1) {
      map.setView(bounds[0], PROJECT_DEFAULT_ZOOM);
      hasFittedInitialRef.current = true;
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 17 });
      hasFittedInitialRef.current = true;
    } else if (!hasFittedInitialRef.current) {
      map.setView(PROJECT_AREA_CENTER, PROJECT_DEFAULT_ZOOM);
      hasFittedInitialRef.current = true;
    }
  }, [filteredPoints, showLabels]);

  // رندر لایه خط‌کش اندازه‌گیری فاصله
  useEffect(() => {
    const group = rulerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    for (const pt of rulerPoints) {
      L.circleMarker(pt, {
        radius: 5,
        color: '#ffffff',
        weight: 2,
        fillColor: '#ea580c',
        fillOpacity: 1
      }).addTo(group);
    }

    if (rulerPoints.length >= 2) {
      L.polyline(rulerPoints, {
        color: '#ea580c',
        weight: 3,
        dashArray: '6 4'
      }).addTo(group);
    }
  }, [rulerPoints]);

  function resetFilters() {
    setWorkshopFilter('ALL');
    setTypeFilter('ALL');
    setStatusFilter('ALL');
  }

  function handleStatusOptionKeyDown(
    e: ReactKeyboardEvent<HTMLButtonElement>,
    idx: number
  ) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = (idx + 1) % STATUS_OPTIONS.length;
      const el = document.querySelector<HTMLButtonElement>(
        `[data-status-option-index="${next}"]`
      );
      el?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = (idx - 1 + STATUS_OPTIONS.length) % STATUS_OPTIONS.length;
      const el = document.querySelector<HTMLButtonElement>(
        `[data-status-option-index="${prev}"]`
      );
      el?.focus();
    }
  }

  const currentStatusMeta = STATUS_STYLE[statusFilter];

  return (
    <section
      className={`card ${isFullscreen ? 'gis-fullscreen-active' : ''}`}
      data-tab-panel="map"
    >
      <div className="card-header gis-card-header">
        <h1 className="card-title">
          <MapTrifold size={22} color="#1d4ed8" weight={iconWeight} />
          <span>نقشه هوایی و GIS گمانه‌ها و پیت‌ها</span>
        </h1>

        <div className="card-header-actions">
          <button
            type="button"
            data-map-filters-toggle="true"
            className={`btn btn-sm ${filtersOpen || activeFilterCount > 0 ? 'btn-primary' : 'btn-outline'}`}
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((prev) => !prev)}
          >
            <FunnelSimple size={18} weight="bold" />
            <span>
              فیلترها و آمار
              {activeFilterCount > 0 ? ` (${activeFilterCount} فعال)` : ''}
            </span>
          </button>
        </div>
      </div>

      {filtersOpen && (
        <div className="gis-filters-drawer" data-map-filters-panel="true">
          {/* کارت‌های آماری واقعی */}
          <div className="gis-stats-grid" aria-label="کارت‌های آماری نقشه">
            <div className="gis-stat-card" data-map-stat="total">
              <span className="gis-stat-label">مجموع نقاط</span>
              <strong className="gis-stat-value">{stats.total}</strong>
            </div>
            <div className="gis-stat-card gis-stat-completed" data-map-stat="completed">
              <span className="gis-stat-label">خاتمه‌یافته</span>
              <strong className="gis-stat-value">{stats.completed}</strong>
            </div>
            <div className="gis-stat-card gis-stat-active" data-map-stat="active">
              <span className="gis-stat-label">در حال حفاری</span>
              <strong className="gis-stat-value">{stats.active}</strong>
            </div>
            <div className="gis-stat-card gis-stat-planned" data-map-stat="planned">
              <span className="gis-stat-label">برنامه‌ریزی‌شده</span>
              <strong className="gis-stat-value">{stats.planned}</strong>
            </div>
            <div className="gis-stat-card gis-stat-pit" data-map-stat="pits">
              <span className="gis-stat-label">چاهک و ترانشه</span>
              <strong className="gis-stat-value">{stats.pitsAndTrenches}</strong>
            </div>
            <div className="gis-stat-card gis-stat-suspended" data-map-stat="suspended">
              <span className="gis-stat-label">متوقف</span>
              <strong className="gis-stat-value">{stats.suspended}</strong>
            </div>
            <div className="gis-stat-card gis-stat-voided" data-map-stat="voided">
              <span className="gis-stat-label">باطل‌شده</span>
              <strong className="gis-stat-value">{stats.voided}</strong>
            </div>
          </div>

          <div className="gis-select-grid">
            <div className="field-group gis-select-field">
              <label className="field-label" htmlFor="gis-select-basemap">
                نوع نقشه
              </label>
              <select
                id="gis-select-basemap"
                data-map-select="basemap"
                className="input gis-select"
                value={baseMap}
                onChange={(e) => handleBaseMapChange(e.target.value as BaseMapKey)}
              >
                {BASE_MAP_ORDER.map((key) => (
                  <option key={key} value={key}>
                    {BASE_MAPS[key].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group gis-select-field">
              <label className="field-label" htmlFor="gis-select-workshop">
                کارگاه
              </label>
              <select
                id="gis-select-workshop"
                data-map-select="workshop"
                className="input gis-select"
                value={workshopFilter}
                onChange={(e) => setWorkshopFilter(e.target.value)}
              >
                <option value="ALL">همه کارگاه‌ها</option>
                {workshopOptions.map((w) => (
                  <option key={w.id} value={String(w.id)}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group gis-select-field">
              <label className="field-label" htmlFor="gis-select-type">
                نوع نقطه
              </label>
              <select
                id="gis-select-type"
                data-map-select="type"
                className="input gis-select"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'ALL' | SpatialPointType)}
              >
                <option value="ALL">همه انواع نقطه</option>
                <option value="BOREHOLE">{POINT_TYPE_FA.BOREHOLE}</option>
                <option value="PIT">{POINT_TYPE_FA.PIT}</option>
                <option value="TRENCH">{POINT_TYPE_FA.TRENCH}</option>
                <option value="BOUNDARY">{POINT_TYPE_FA.BOUNDARY}</option>
              </select>
            </div>

            <div className="field-group gis-select-field">
              <span className="field-label" id="gis-status-label">
                وضعیت نقطه
              </span>
              <button
                type="button"
                data-map-select="status"
                aria-labelledby="gis-status-label gis-status-value"
                aria-haspopup="listbox"
                aria-expanded={isStatusOpen}
                className="input gis-select gis-status-trigger"
                style={{
                  backgroundColor: currentStatusMeta.bg,
                  borderColor: currentStatusMeta.border,
                  color: currentStatusMeta.text
                }}
                onClick={() => openOverlay(STATUS_OVERLAY_ID)}
              >
                <span className="gis-status-trigger-val">
                  {statusFilter === 'ALL' ? (
                    <span className="gis-swatch-multi" aria-hidden="true" />
                  ) : (
                    <span
                      className="gis-dot"
                      style={{ background: STATUS_COLOR[statusFilter] }}
                      aria-hidden="true"
                    />
                  )}
                  <span id="gis-status-value">{currentStatusMeta.label}</span>
                </span>
                <CaretDown size={18} weight="bold" />
              </button>
            </div>
          </div>

          {activeFilterCount > 0 && (
            <div className="gis-filter-footer">
              <button type="button" className="btn btn-outline btn-sm" onClick={resetFilters}>
                پاک‌کردن فیلترها
              </button>
            </div>
          )}
        </div>
      )}

      <div className="gis-layout">
        {/* نوار ابزار واحد نقشه (همگی حداقل 44px بدون ابزار تکراری) */}
        <div className="gis-toolbar" role="toolbar" aria-label="ابزارهای نقشه">
          {isTouchOrMobile && !isFullscreen && (
            <button
              type="button"
              data-map-interact-toggle="true"
              className={`btn gis-tool-btn ${mapInteractMode ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setMapInteractMode((prev) => !prev)}
            >
              {mapInteractMode ? (
                <>
                  <Scroll size={18} weight="bold" />
                  <span>اسکرول صفحه</span>
                </>
              ) : (
                <>
                  <HandGrabbing size={18} weight="bold" />
                  <span>حرکت روی نقشه</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            data-map-tool="zoom-in"
            className="btn btn-outline gis-tool-btn"
            aria-label="بزرگ‌نمایی"
            onClick={() => mapInstanceRef.current?.zoomIn()}
          >
            <MagnifyingGlassPlus size={18} weight="bold" />
          </button>

          <button
            type="button"
            data-map-tool="zoom-out"
            className="btn btn-outline gis-tool-btn"
            aria-label="کوچک‌نمایی"
            onClick={() => mapInstanceRef.current?.zoomOut()}
          >
            <MagnifyingGlassMinus size={18} weight="bold" />
          </button>

          <button
            type="button"
            data-map-tool="fit-bounds"
            className="btn btn-outline gis-tool-btn"
            aria-label="تمرکز روی کل نقاط"
            onClick={fitAllPoints}
          >
            <Crosshair size={18} weight="bold" />
            <span>تمرکز</span>
          </button>

          <button
            type="button"
            data-map-tool="legend"
            className={`btn gis-tool-btn ${legendOpen ? 'btn-primary' : 'btn-outline'}`}
            aria-expanded={legendOpen}
            onClick={() => setLegendOpen((prev) => !prev)}
          >
            <Palette size={18} weight="bold" />
            <span>راهنمای رنگ</span>
          </button>

          <button
            type="button"
            data-map-tool="labels"
            className={`btn gis-tool-btn ${showLabels ? 'btn-primary' : 'btn-outline'}`}
            aria-pressed={showLabels}
            onClick={() => setShowLabels((prev) => !prev)}
          >
            <Tag size={18} weight="bold" />
            <span>برچسب‌ها</span>
          </button>

          <button
            type="button"
            data-map-tool="ruler"
            className={`btn gis-tool-btn ${rulerActive ? 'btn-primary' : 'btn-outline'}`}
            aria-pressed={rulerActive}
            onClick={() => {
              setRulerActive((prev) => {
                if (prev) setRulerPoints([]);
                return !prev;
              });
            }}
          >
            <Ruler size={18} weight="bold" />
            <span>خط‌کش</span>
          </button>

          <button
            type="button"
            data-map-fullscreen-btn="true"
            data-map-tool="fullscreen"
            className={`btn gis-tool-btn ${isFullscreen ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setIsFullscreen((prev) => !prev)}
          >
            {isFullscreen ? (
              <>
                <ArrowsInSimple size={18} weight="bold" />
                <span>خروج تمام‌صفحه</span>
              </>
            ) : (
              <>
                <ArrowsOutSimple size={18} weight="bold" />
                <span>تمام‌صفحه</span>
              </>
            )}
          </button>
        </div>

        {rulerActive && (
          <div className="gis-ruler-bar" data-map-ruler-bar="true">
            <span>
              خط‌کش فعال (روی نقشه ضربه بزنید) — نقاط: {rulerPoints.length} | فاصله کل:{' '}
              <strong>{formatDistanceFa(rulerDistanceMeters)}</strong>
            </span>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setRulerPoints([])}
            >
              <Trash size={16} weight="bold" />
              <span>پاک‌کردن</span>
            </button>
          </div>
        )}

        {legendOpen && (
          <div className="gis-legend" data-map-legend-box="true" aria-label="راهنمای رنگ و شکل نقشه">
            {(Object.keys(STATUS_COLOR) as SpatialPointStatus[]).map((st) => (
              <span className="gis-legend-item" key={st}>
                <span className="gis-dot" style={{ background: STATUS_COLOR[st] }} />
                <span>{POINT_STATUS_FA[st]}</span>
              </span>
            ))}
            <span className="gis-legend-item">
              <span className="gis-legend-pit" />
              <span>چاهک (پیت)</span>
            </span>
            <span className="gis-legend-item">
              <span className="gis-legend-trench" />
              <span>ترانشه</span>
            </span>
            <span className="gis-legend-item">
              <span className="gis-legend-boundary" />
              <span>مرز محدوده</span>
            </span>
          </div>
        )}

        {tileErrorCount > 0 && !BASE_MAPS[baseMap].offline && (
          <div className="gis-tile-error" role="alert">
            <div className="gis-tile-error-text">
              <WarningCircle size={20} weight="bold" />
              <span>
                بارگذاری کاشی‌های «{BASE_MAPS[baseMap].label}» با خطا مواجه شد. اتصال اینترنت را
                بررسی کنید یا از لایه دیگر / موتور CAD آفلاین استفاده نمایید.
              </span>
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => handleBaseMapChange('cad-offline')}
            >
              تغییر به CAD/GIS آفلاین
            </button>
          </div>
        )}

        <div
          ref={mapContainerRef}
          data-map-container="true"
          className={`gis-map-frame ${pageScrollModeActive ? 'gis-page-scroll-mode' : ''} ${
            baseMap === 'cad-offline' ? 'gis-cad-mode' : ''
          }`}
          aria-label="نقشه هوایی و GIS محدوده"
        />

        {/* نوار مختصات زنده پایین نقشه (Lat/Lng/UTM + ثبت نقطه فقط با مجوز موجود) */}
        <div className="gis-coords-bar" data-map-coords-bar="true">
          <div className="gis-coords-values" dir="ltr">
            <span className="code-ltr">
              <strong>Lat:</strong> {liveCoord.lat.toFixed(6)}
            </span>
            <span className="code-ltr">
              <strong>Lng:</strong> {liveCoord.lng.toFixed(6)}
            </span>
            <span className="code-ltr">
              <strong>UTM Z{liveCoord.zone}:</strong> {liveCoord.utmX}, {liveCoord.utmY}
            </span>
          </div>

          {canCreatePoint && liveCoord.pinned && (
            <button
              type="button"
              data-map-create-at-coord="true"
              className="btn btn-primary btn-sm"
              onClick={() => onCreatePointAt(liveCoord.lat, liveCoord.lng)}
            >
              <MapPinPlus size={18} weight="bold" />
              <span>ثبت نقطه در این مختصات</span>
            </button>
          )}
        </div>

        {filteredPoints.length === 0 && (
          <div className="empty-state">
            هنوز هیچ گمانه یا نقطه مکانی با فیلتر فعلی ثبت نشده است.
          </div>
        )}
      </div>

      {/* لیست کشویی سفارشی و دسترس‌پذیر «وضعیت نقطه» متصل به Overlay Manager مرکزی */}
      <ManagedModal id={STATUS_OVERLAY_ID} title="انتخاب وضعیت نقطه">
        <div className="gis-status-listbox" role="listbox" aria-label="وضعیت نقطه">
          {STATUS_OPTIONS.map((opt, idx) => {
            const meta = STATUS_STYLE[opt];
            const selected = statusFilter === opt;
            return (
              <button
                key={opt}
                type="button"
                role="option"
                aria-selected={selected}
                data-status-option={opt}
                data-status-option-index={idx}
                className={`gis-status-option ${selected ? 'selected' : ''}`}
                style={{
                  backgroundColor: selected ? meta.bg : '#fff',
                  borderColor: selected ? meta.border : '#e2e8f0',
                  color: meta.text
                }}
                onKeyDown={(e) => handleStatusOptionKeyDown(e, idx)}
                onClick={() => {
                  setStatusFilter(opt);
                  closeOverlay();
                }}
              >
                <span className="gis-status-option-main">
                  {opt === 'ALL' ? (
                    <span className="gis-swatch-multi" aria-hidden="true" />
                  ) : (
                    <span
                      className="gis-dot"
                      style={{ background: STATUS_COLOR[opt] }}
                      aria-hidden="true"
                    />
                  )}
                  <span>{meta.label}</span>
                </span>
                {selected && <span className="badge badge-primary">انتخاب‌شده</span>}
              </button>
            );
          })}
        </div>
      </ManagedModal>
    </section>
  );
}