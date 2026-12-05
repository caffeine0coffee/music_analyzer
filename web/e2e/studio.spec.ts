import { expect, test } from '@playwright/test';
import fs from 'node:fs';

test.describe('Music Analyzer Studio E2E (Demo Mode)', () => {
  test('full flow: track selection -> multi-track play/mute/solo -> A-B loop/speed/pitch -> section jump & edit -> WAV/mix/ZIP export', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    // 1. Login via Demo Mode
    await page.goto('/');
    await expect(page.getByTestId('demo-login-btn')).toBeVisible();
    await page.getByTestId('demo-login-btn').click();

    await expect(page.getByTestId('demo-badge')).toBeVisible();
    await expect(page.getByTestId('studio-track-title')).toContainText('Midnight City Groove');

    // Wait for stems to finish decoding
    await expect(page.getByTestId('stem-loading-banner')).toBeHidden();

    // Switch track and switch back to verify track selection
    await page.getByTestId('track-item-trk_demo_acoustic_morning').click();
    await expect(page.getByTestId('studio-track-title')).toContainText('Acoustic Morning');
    await expect(page.getByTestId('stem-loading-banner')).toBeHidden();

    await page.getByTestId('track-item-trk_demo_midnight_groove').click();
    await expect(page.getByTestId('studio-track-title')).toContainText('Midnight City Groove');
    await expect(page.getByTestId('stem-loading-banner')).toBeHidden();

    // 2. Multi-track playback + Mute / Solo
    const playBtn = page.getByTestId('play-pause-btn');
    await playBtn.click();
    await expect(playBtn).toContainText('一時停止');

    // Let playback advance slightly
    await page.waitForTimeout(500);
    const timeText = await page.getByTestId('time-display').innerText();
    expect(timeText).not.toMatch(/^0:00\.0\s*\//);

    // Mute vocals & Solo bass
    const muteVocals = page.getByTestId('mute-btn-vocals');
    await muteVocals.click();
    await expect(muteVocals).toHaveAttribute('aria-pressed', 'true');

    const soloBass = page.getByTestId('solo-btn-bass');
    await soloBass.click();
    await expect(soloBass).toHaveAttribute('aria-pressed', 'true');

    // Pause playback
    await playBtn.click();
    await expect(playBtn).toContainText('再生');

    // 3. A-B Loop + Tempo & Pitch shift
    await page.getByTestId('section-block-sec_2').click();
    await page.getByTestId('loop-set-a-btn').click();
    await page.getByTestId('section-block-sec_3').click();
    await page.getByTestId('loop-set-b-btn').click();
    await expect(page.getByTestId('loop-toggle-btn')).toContainText('ON');
    await expect(page.getByTestId('active-loop-indicator')).toBeVisible();

    // Speed change
    const tempoSlider = page.getByTestId('tempo-slider');
    await tempoSlider.fill('0.75');
    await expect(page.getByTestId('tempo-value')).toHaveText('0.75x');

    // Pitch change (+2 semitones)
    await page.getByTestId('pitch-up-btn').click();
    await page.getByTestId('pitch-up-btn').click();
    await expect(page.getByTestId('pitch-value')).toHaveText('+2 半音');

    // Clear loop
    await page.getByTestId('loop-clear-btn').click();
    await expect(page.getByTestId('active-loop-indicator')).toBeHidden();

    // 4. Section jump, one-click section loop, and manual editing
    await page.getByTestId('section-block-sec_3').click();
    await expect(page.getByTestId('time-display')).toContainText('0:06.0');

    await page.getByTestId('section-loop-sec_3').click();
    await expect(page.getByTestId('active-loop-indicator')).toContainText('6.0s – 10.0s');

    // Edit sections: rename first section and add a new one, then save
    await page.getByTestId('toggle-section-edit-btn').click();
    await expect(page.getByTestId('section-editor-panel')).toBeVisible();
    await page.getByTestId('section-label-input-0').fill('opening');
    await page.getByTestId('add-section-btn').click();
    await page.getByTestId('save-sections-btn').click();

    await expect(page.getByTestId('section-saved-badge')).toBeVisible();
    await expect(page.getByTestId('section-block-sec_1')).toContainText('opening');

    // 5. Exports: Individual WAV, Custom Mix WAV, and All Stems ZIP
    // Un-solo bass so custom mix has all non-muted stems (vocals muted = minus-one!)
    await soloBass.click();
    await expect(soloBass).toHaveAttribute('aria-pressed', 'false');

    const [wavDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('download-wav-drums').click(),
    ]);
    expect(wavDownload.suggestedFilename()).toMatch(/_drums\.wav$/);
    const wavPath = await wavDownload.path();
    expect(wavPath).toBeTruthy();
    expect(fs.statSync(wavPath!).size).toBeGreaterThan(1000);

    const [mixDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-custom-mix-btn').click(),
    ]);
    expect(mixDownload.suggestedFilename()).toMatch(/_custom_mix\.wav$/);
    const mixPath = await mixDownload.path();
    expect(mixPath).toBeTruthy();
    expect(fs.statSync(mixPath!).size).toBeGreaterThan(1000);

    const [zipDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-zip-btn').click(),
    ]);
    expect(zipDownload.suggestedFilename()).toMatch(/_stems\.zip$/);
    const zipPath = await zipDownload.path();
    expect(zipPath).toBeTruthy();
    expect(fs.statSync(zipPath!).size).toBeGreaterThan(2000);

    // 6. New Job registration & Job queue tab
    await page.getByTestId('open-new-job-btn').click();
    await page.getByTestId('youtube-url-input').fill('https://www.youtube.com/watch?v=e2etest999');
    await page.getByTestId('job-title-input').fill('E2E Test Song');
    await page.getByTestId('submit-job-btn').click();

    await page.getByTestId('sidebar-tab-jobs').click();
    await expect(page.getByText('E2E Test Song')).toBeVisible();

    // Retry failed sample job
    await page.getByTestId('retry-job-job_demo_failed_01').click();
    await expect(page.getByTestId('retry-job-job_demo_failed_01')).toBeHidden();

    expect(consoleErrors).toEqual([]);
  });

  test('responsive layout works on mobile viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?demo=1');

    await expect(page.getByTestId('studio-track-title')).toContainText('Midnight City Groove');
    await expect(page.getByTestId('stem-loading-banner')).toBeHidden();

    // Open mobile sidebar drawer
    await page.getByRole('button', { name: 'ライブラリを開く' }).click();
    const drawer = page.getByTestId('mobile-sidebar-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByTestId('track-item-trk_demo_acoustic_morning')).toBeVisible();
    await drawer.getByTestId('track-item-trk_demo_acoustic_morning').click();
    await expect(page.getByTestId('studio-track-title')).toContainText('Acoustic Morning');
  });
});
