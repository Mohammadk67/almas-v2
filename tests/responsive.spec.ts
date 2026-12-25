import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';

const WIDTHS = [320, 360, 390, 430, 768, 1024, 1280, 1440];

async function mockApi(page: Page, roleCode: 'ADM' | 'TECH' = 'ADM') {
  await page.route(
    /tile\.openstreetmap\.org|arcgisonline\.com|tile\.opentopomap\.org|mt[0-3]\.google\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net/,
    (route) => route.fulfill({ status: 204, body: '' })
  );

  await page.route('**/api/v1/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/auth/bootstrap-status')) {
      return route.fulfill({ json: { needsBootstrap: false } });
    }
    if (url.includes('/auth/me')) {
      return route.fulfill({
        json: {
          impersonationEnabled: false,
          user:
            roleCode === 'ADM'
              ? {
                  id: 1,
                  username: 'admin',
                  employeeCode: 'EMP-001',
                  fullName: 'محمد کریم‌زاده',
                  roleCode: 'ADM',
                  roleTitleFa: 'مدیریت سیستم و پشتیبانی (ADM)',
                  pillar: 'EXEC',
                  scopeType: 'ALL',
                  workshopId: null,
                  workshopCode: null,
                  workshopName: null,
                  isActive: true,
                  impersonation: null
                }
              : {
                  id: 2,
                  username: 'tech1',
                  employeeCode: 'EMP-002',
                  fullName: 'رسول نوروزی',
                  roleCode: 'TECH',
                  roleTitleFa: 'تکنسین شیفت حفاری',
                  pillar: 'DRILLING',
                  scopeType: 'WORKSHOP',
                  workshopId: 1,
                  workshopCode: 'WS-01',
                  workshopName: 'کارگاه حفاری ۱',
                  isActive: true,
                  impersonation: null
                }
        }
      });
    }
    if (url.includes('/workshops')) {
      return route.fulfill({
        json: {
          workshops: [
            { id: 1, code: 'WS-01', name: 'کارگاه حفاری ۱', isActive: true, isSample: true, createdAt: '2026-12-25T05:00:00Z', updatedAt: '2026-12-25T05:00:00Z' },
            { id: 2, code: 'WS-02', name: 'کارگاه حفاری ۲', isActive: true, isSample: true, createdAt: '2026-12-25T05:00:00Z', updatedAt: '2026-12-25T05:00:00Z' }
          ]
        }
      });
    }
    if (url.includes('/rigs')) {
      return route.fulfill({ json: { rigs: [] } });
    }
    if (url.includes('/spatial-points')) {
      return route.fulfill({
        json: {
          points: [
            {
              id: 1, pointCode: 'BH-01', pointType: 'BOREHOLE', workshopId: 1, workshopCode: 'WS-01', workshopName: 'کارگاه حفاری ۱',
              lat: 32.484, lng: 53.842, utmZone: 39, utmX: 767141.32, utmY: 3597121.14, elevationM: 1450,
              targetDepthM: 250, currentDepthM: 60, dip: -90, azimuth: 0, status: 'ACTIVE',
              lockedRigId: 1, lockedRigCode: 'RIG-01', notes: null, isActive: true, isSample: true,
              createdAt: '2026-12-25T05:00:00Z', updatedAt: '2026-12-25T05:00:00Z'
            },
            {
              id: 2, pointCode: 'PIT-01', pointType: 'PIT', workshopId: 2, workshopCode: 'WS-02', workshopName: 'کارگاه حفاری ۲',
              lat: 32.486, lng: 53.845, utmZone: 39, utmX: 767418.12, utmY: 3597349.84, elevationM: 1462,
              targetDepthM: null, currentDepthM: 0, dip: null, azimuth: null, status: 'PLANNED',
              lockedRigId: null, lockedRigCode: null, notes: null, isActive: true, isSample: true,
              createdAt: '2026-12-25T05:00:00Z', updatedAt: '2026-12-25T05:00:00Z'
            },
            {
              id: 3, pointCode: 'TR-01', pointType: 'TRENCH', workshopId: 1, workshopCode: 'WS-01', workshopName: 'کارگاه حفاری ۱',
              lat: 32.483, lng: 53.844, utmZone: 39, utmX: 767330.0, utmY: 3597015.0, elevationM: 1448,
              targetDepthM: null, currentDepthM: 0, dip: null, azimuth: null, status: 'COMPLETED',
              lockedRigId: null, lockedRigCode: null, notes: null, isActive: true, isSample: true,
              createdAt: '2026-12-25T05:00:00Z', updatedAt: '2026-12-25T05:00:00Z'
            }
          ]
        }
      });
    }
    if (url.includes('/staff')) return route.fulfill({ json: { staff: [] } });
    if (url.includes('/dictionaries/delay-reasons')) return route.fulfill({ json: { delayReasons: [] } });
    if (url.includes('/dictionaries/consumables')) return route.fulfill({ json: { consumables: [] } });
    if (url.includes('/users')) return route.fulfill({ json: { users: [] } });
    if (url.includes('/audit')) return route.fulfill({ json: { logs: [] } });
    if (url.includes('/backups')) return route.fulfill({ json: { snapshots: [] } });
    return route.fulfill({ status: 404, json: { error: 'NOT_FOUND' } });
  });
}

test('آزمون کامل ۲۳ بند تب نقشه روی عرض‌های 320 تا 1440 + CAD آفلاین + دسترسی‌ها + axe', async ({ page }) => {
  test.setTimeout(120000);
  fs.mkdirSync('output/screenshots', { recursive: true });
  await mockApi(page, 'ADM');

  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-mobile-tab-btn="map"]').click();
  await expect(page.getByRole('heading', { name: 'نقشه هوایی و GIS گمانه‌ها و پیت‌ها' })).toBeVisible();

  // پنل فیلترها و راهنمای رنگ در پیش‌فرض بسته باشند
  await expect(page.locator('[data-map-filters-panel="true"]')).toHaveCount(0);
  await expect(page.locator('[data-map-legend-box="true"]')).toHaveCount(0);

  // اسکرول صفحه پیش‌فرض و دکمه حرکت روی نقشه
  const mapEl = page.locator('[data-map-container="true"]');
  await expect(mapEl).toHaveClass(/gis-page-scroll-mode/);
  const interactBtn = page.locator('[data-map-interact-toggle="true"]');
  await expect(interactBtn).toContainText('حرکت روی نقشه');
  await interactBtn.click();
  await expect(interactBtn).toContainText('اسکرول صفحه');
  await interactBtn.click();
  await expect(interactBtn).toContainText('حرکت روی نقشه');

  // بررسی اندازه حداقل 44px برای تمام دکمه‌های ابزار نقشه
  for (const tool of ['zoom-in', 'zoom-out', 'fit-bounds', 'legend', 'labels', 'ruler', 'fullscreen']) {
    const btn = page.locator(`[data-map-tool="${tool}"]`);
    await expect(btn).toBeVisible();
    const box = await btn.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.height, `Tool ${tool} height < 44`).toBeGreaterThanOrEqual(44);
      expect(box.width, `Tool ${tool} width < 44`).toBeGreaterThanOrEqual(44);
    }
  }

  // تست باز و بسته شدن راهنمای رنگ و خط‌کش
  await page.locator('[data-map-tool="legend"]').click();
  await expect(page.locator('[data-map-legend-box="true"]')).toBeVisible();
  await page.locator('[data-map-tool="legend"]').click();
  await expect(page.locator('[data-map-legend-box="true"]')).toHaveCount(0);

  await page.locator('[data-map-tool="ruler"]').click();
  await expect(page.locator('[data-map-ruler-bar="true"]')).toBeVisible();
  await page.locator('[data-map-tool="ruler"]').click();
  await expect(page.locator('[data-map-ruler-bar="true"]')).toHaveCount(0);

  // باز کردن فیلترها و آمار و بررسی کارت‌های آماری واقعی
  await page.locator('[data-map-filters-toggle="true"]').click();
  await expect(page.locator('[data-map-stat="total"]')).toContainText('3');
  await expect(page.locator('[data-map-stat="pits"]')).toContainText('2');
  await expect(page.locator('[data-map-stat="active"]')).toContainText('1');

  // بررسی لیست کشویی سفارشی «وضعیت نقطه» متصل به Overlay Manager
  const statusTrigger = page.locator('[data-map-select="status"]');
  await statusTrigger.click();
  const activeOption = page.locator('[data-status-option="ACTIVE"]');
  await expect(activeOption).toBeVisible();
  await activeOption.click();
  await expect(statusTrigger).toContainText('در حال حفاری');
  await expect(page.locator('[data-map-stat="total"]')).toContainText('1');

  // پاک‌کردن فیلتر تا هر ۳ نقطه (گمانه، چاهک، ترانشه) روی نقشه باشند
  await page.getByRole('button', { name: 'پاک‌کردن فیلترها' }).click();
  await expect(page.locator('[data-map-stat="total"]')).toContainText('3');

  // بررسی ۷ مدل نقشه و صفر درخواست اینترنتی در CAD/GIS آفلاین
  const baseSelect = page.locator('[data-map-select="basemap"]');
  await expect(baseSelect).toHaveValue('google-hybrid');
  await expect(baseSelect.locator('option')).toHaveCount(7);

  const offlineTileRequests: string[] = [];
  const onReq = (req: { url: () => string }) => {
    const u = req.url();
    if (/tile\.openstreetmap\.org|arcgisonline\.com|tile\.opentopomap\.org|mt[0-3]\.google\.com/.test(u)) {
      offlineTileRequests.push(u);
    }
  };
  await baseSelect.selectOption('cad-offline');
  await page.waitForTimeout(150);
  page.on('request', onReq);
  await page.locator('[data-map-tool="zoom-in"]').click();
  await page.waitForTimeout(250);
  page.off('request', onReq);
  expect(offlineTileRequests).toEqual([]);

  // کلیک روی نقشه: نمایش نوار مختصات و دکمه ثبت برای مدیر (ADM)
  await mapEl.click({ position: { x: 100, y: 100 } });
  await expect(page.locator('[data-map-coords-bar="true"]')).toBeVisible();
  await expect(page.locator('[data-map-create-at-coord="true"]')).toBeVisible();

  // بررسی دسترسی‌پذیری axe روی موبایل 360px با پنل فیلترها، راهنمای رنگ و همه نشانگرها (گمانه، چاهک، ترانشه)
  await page.locator('[data-map-tool="legend"]').click();
  const axeRes = await new AxeBuilder({ page }).analyze();
  const serious = axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);

  // بررسی تمام عرض‌های 320 تا 1440 بدون اسکرول افقی (تغییر اندازه واقعی بدون ریلود تکراری)
  for (const width of WIDTHS) {
    const height = width < 768 ? 780 : 900;
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(150);
    await expect(page.locator('[data-tab-panel="map"]')).toBeVisible();
    const overflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth
    }));
    expect(overflow.scrollW, `Horizontal overflow at width=${width}`).toBeLessThanOrEqual(overflow.innerW + 1);
    if ([360, 768, 1280].includes(width)) {
      await page.screenshot({ path: `output/screenshots/map-final-${width}px.png` });
    }
  }
});

test('عدم نمایش دکمه ثبت نقطه روی نقشه برای نقش میدانی TECH', async ({ page }) => {
  await mockApi(page, 'TECH');
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-mobile-tab-btn="map"]').click();
  await page.locator('[data-map-container="true"]').click({ position: { x: 100, y: 100 } });
  await expect(page.locator('[data-map-coords-bar="true"]')).toBeVisible();
  await expect(page.locator('[data-map-create-at-coord="true"]')).toHaveCount(0);
});