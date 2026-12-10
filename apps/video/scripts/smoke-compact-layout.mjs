import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';

const base = process.env.SKEUO_TEST_URL ?? 'http://localhost:5173';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const width of [320, 390, 768, 1024]) {
    const context = await browser.newContext({
      ...(width <= 420 ? devices['iPhone 13'] : {}),
      viewport: { width, height: 844 },
    });
    const page = await context.newPage();
    await page.goto(base);
    await page.locator('.feature-grid .video-card--compact').first().waitFor();
    const cards = await page.locator('.feature-grid .video-card--compact').evaluateAll((cards) =>
      cards.map((card) => {
        const thumbnail = card.querySelector('.thumb').getBoundingClientRect();
        const body = card.querySelector('.video-card__body').getBoundingClientRect();
        return { thumbnailRight: thumbnail.right, textLeft: body.left };
      }),
    );
    for (const { thumbnailRight, textLeft } of cards) {
      assert.ok(thumbnailRight < textLeft, `Featured video thumbnail overlaps its text at width ${width}px`);
    }
    await context.close();
  }
  console.log('PASS: Featured Videos thumbnails stay clear of text at 320, 390, 768 and 1024px.');
} finally {
  await browser.close();
}
