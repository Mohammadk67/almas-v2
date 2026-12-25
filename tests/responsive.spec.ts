import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';

const WIDTHS = [320, 360, 390, 430, 768, 1024, 1280, 1440];

async function mockAdminApi(page: Page) {
  await page.route('**/api/v1/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/auth/bootstrap-status')) {
      return route.fulfill({ json: { needsBootstrap: false } });
    }
    if (url.includes('/auth/me')) {
      return route.fulfill({
        json: {
          impersonationEnabled: false,
          user: {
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
    if (url.includes('/users')) {
      return route.fulfill({
        json: {
          users: [
            {
              id: 1, username: 'admin.superlongname', employeeCode: 'EMP-001', fullName: 'محمد کریم‌زاده',
              roleCode: 'ADM', roleTitleFa: 'مدیریت سیستم و پشتیبانی (ADM)', pillar: 'EXEC',
              scopeType: 'ALL', workshopId: null, workshopCode: null, workshopName: null, isActive: true, impersonation: null
            },
            {
              id: 2, username: 'rasoul.tech', employeeCode: 'EMP-002', fullName: 'رسول نوروزی',
              roleCode: 'TECH', roleTitleFa: 'تکنسین شیفت حفاری', pillar: 'DRILLING',
              scopeType: 'WORKSHOP', workshopId: 1, workshopCode: 'WS-01', workshopName: 'کارگاه حفاری ۱', isActive: true, impersonation: null
            }
          ]
        }
      });
    }
    if (url.includes('/audit')) {
      const logs = Array.from({ length: 18 }, (_, i) => ({
        id: 100 - i,
        actorUserId: 1,
        actorFullName: 'محمد کریم‌زاده',
        actorRole: 'ADM',
        impersonatedByUserId: null,
        action: i % 2 === 0 ? 'IMPERSONATION_SETTING_CHANGED' : 'WORKSHOP_CREATED',
        entityType: 'system_setting',
        entityId: `impersonation_enabled_${i}`,
        beforeJson: null,
        afterJson: null,
        reason: 'بررسی سناریوی ممیزی روی گوشی واقعی بدون سرریز افقی',
        createdAt: '2026-12-25T05:20:00.000Z'
      }));
      return route.fulfill({ json: { logs } });
    }
    if (url.includes('/backups')) {
      return route.fulfill({ json: { snapshots: [] } });
    }
    return route.fulfill({ status: 404, json: { error: 'NOT_FOUND' } });
  });
}

test('مسیر اجباری مدیر در تمام عرض‌های موبایل، تبلت و دسکتاپ بدون اسکرول افقی', async ({ page }) => {
  fs.mkdirSync('output/screenshots', { recursive: true });
  await mockAdminApi(page);

  for (const width of WIDTHS) {
    const height = width < 768 ? 780 : 900;
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.waitForSelector('[data-tab-panel="workshops"]');

    const isMobileOrTablet = width < 1024;
    const btnAttr = isMobileOrTablet ? 'data-mobile-tab-btn' : 'data-tab-btn';

    for (const tab of ['workshops', 'audit', 'users', 'backups', 'workshops'] as const) {
      const btn = page.locator(`[${btnAttr}="${tab}"]`);
      await expect(btn).toBeVisible();
      const box = await btn.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.x).toBeGreaterThanOrEqual(-1);
        expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
      }

      await btn.click();
      await expect(page.locator(`[data-tab-panel="${tab}"]`)).toBeVisible();
      await expect(page.locator('[data-tab-panel]')).toHaveCount(1);

      const overflow = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        scrollY: window.scrollY
      }));
      expect(overflow.scrollW, `Horizontal overflow at width=${width}, tab=${tab}`).toBeLessThanOrEqual(overflow.innerW + 1);
      expect(overflow.scrollY, `Did not scroll to top at width=${width}, tab=${tab}`).toBeLessThanOrEqual(5);

      if (tab === 'audit' && [360, 768, 1280].includes(width)) {
        await page.screenshot({ path: `output/screenshots/adm-audit-${width}px.png` });
      }
    }
  }

  // بررسی دسترسی‌پذیری axe روی عرض موبایل 360px
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/');
  await page.waitForSelector('[data-tab-panel="workshops"]');
  const axeRes = await new AxeBuilder({ page }).analyze();
  const serious = axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
});