#!/usr/bin/env node
import { chromium } from 'playwright';
import { start as startServer } from './lib/e2e-server.mjs';

function overlaps(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

async function checkViewport(page, label, mobile) {
  const issues = [];
  if (mobile) {
    // #noBidetToggle lives under More filters / the filter sheet - only check
    // controls that sit on the primary mobile chrome for overlap.
    const filterBtn = await page.locator('#mobileFilterBtn').boundingBox();
    const guests = await page.locator('#limitedAccessToggle').boundingBox();
    const boxes = [
      ['filters-btn', filterBtn],
      ['include-hotels', guests],
    ].filter(([, b]) => b);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        if (overlaps(boxes[i][1], boxes[j][1])) {
          issues.push(`${boxes[i][0]} overlaps ${boxes[j][0]}`);
        }
      }
    }
    await page.locator('#mobileFilterBtn').click();
    await page.waitForTimeout(200);
    const sheetNoBidet = await page.locator('[data-sheet="nobidet"]').count();
    if (!sheetNoBidet) issues.push('filter sheet missing No-bidet too toggle');
    await page.keyboard.press('Escape');
  } else {
    const segmented = await page.locator('#placeFilter').boundingBox();
    const guests = await page.locator('#limitedAccessToggle').boundingBox();
    const more = await page.locator('.more-filters summary').boundingBox();
    const boxes = [
      ['segmented', segmented],
      ['include-hotels', guests],
      ['more-filters', more],
    ].filter(([, b]) => b);

    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        if (overlaps(boxes[i][1], boxes[j][1])) {
          issues.push(`${boxes[i][0]} overlaps ${boxes[j][0]}`);
        }
      }
    }

    if (segmented && guests && segmented.bottom > guests.top + 2) {
      issues.push('segmented bleeds into toggle row');
    }

    // Open More filters so #noBidetToggle is measurable, then confirm it does
    // not collide with the primary Include hotels toggle row and stays bounded
    // inside the sidebar without overflowing past the footer or squishing the list.
    await page.locator('.more-filters summary').click();
    await page.waitForTimeout(150);
    const noBidet = await page.locator('#noBidetToggle').boundingBox();
    if (!noBidet) {
      issues.push('no-bidet toggle missing inside More filters');
    } else if (guests && overlaps(guests, noBidet)) {
      issues.push('include-hotels overlaps no-bidet inside More filters');
    }

    await page.locator('#noBidetToggle').click();
    await page.waitForTimeout(200);
    const layout = await page.evaluate(() => {
      const sidebar = document.querySelector('.sidebar')?.getBoundingClientRect();
      const head = document.querySelector('.sidebar-head')?.getBoundingClientRect();
      const panel = document.querySelector('.more-panel')?.getBoundingClientRect();
      const list = document.querySelector('#locationList')?.getBoundingClientRect();
      const footer = document.querySelector('.site-footer')?.getBoundingClientRect();
      const topbar = document.querySelector('.topbar')?.getBoundingClientRect();
      return {
        sidebar,
        head,
        panel,
        list,
        footer,
        topbar,
        bodyScrollTop: document.body.scrollTop,
        docScrollTop: document.documentElement.scrollTop,
      };
    });
    if (layout.panel && layout.sidebar && layout.panel.bottom > layout.sidebar.bottom + 1) {
      issues.push(`more-panel overflows sidebar (${Math.round(layout.panel.bottom)} > ${Math.round(layout.sidebar.bottom)})`);
    }
    if (layout.head && layout.footer && layout.head.bottom > layout.footer.top + 1) {
      issues.push(`sidebar-head overflows into footer (${Math.round(layout.head.bottom)} > ${Math.round(layout.footer.top)})`);
    }
    if (!layout.list || layout.list.height < 180) {
      issues.push(`locationList squished when More filters is open (height=${Math.round(layout.list?.height || 0)})`);
    }
    if (layout.bodyScrollTop !== 0 || layout.docScrollTop !== 0 || (layout.topbar && layout.topbar.top < -1)) {
      issues.push(`outer viewport scrolled unexpectedly (body=${layout.bodyScrollTop}, doc=${layout.docScrollTop})`);
    }

    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    const stillOpen = await page.locator('#moreFilters').evaluate((el) => Boolean(el.open));
    if (stillOpen) {
      issues.push('Escape did not close desktop More filters popover');
    }
  }

  if (issues.length) {
    throw new Error(`${label}: ${issues.join('; ')}`);
  }
  console.log(`  ✓ ${label}`);
}

const viewports = [
  { name: 'mobile-list', width: 390, height: 844, mobile: true },
  { name: 'sidebar-desktop', width: 1280, height: 800, mobile: false },
];

const { server, url } = await startServer(8765);
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage();

  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    if (vp.mobile) {
      await page.locator('.mobile-tab[data-view="list"]').click();
      await page.waitForTimeout(200);
    }
    await checkViewport(page, vp.name, vp.mobile);
  }

  // Toggle interaction
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('.mobile-tab[data-view="list"]').click();
  const guestsBtn = page.locator('#limitedAccessToggle');
  await guestsBtn.click();
  await page.waitForTimeout(100);
  const pressed = await guestsBtn.getAttribute('aria-pressed');
  if (pressed !== 'true') throw new Error('guests-only toggle did not activate');
  console.log('  ✓ guests-only toggle works');

  console.log('\nAll filter layout checks passed.');
} finally {
  await browser?.close();
  server.close();
}
