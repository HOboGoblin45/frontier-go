import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * AdBreakPlayer.swift lives in two places: the Swift package the Apple TV app
 * will use (compiled for iOS and tvOS on macOS CI by frontier-ads.yml) and
 * the iPhone app's CocoaPods plugin. CocoaPods cannot reach a file outside
 * the pod, so it is a copy, and this keeps the copy honest.
 */
const ROOT = resolve(__dirname, '../../../..');
const pkg = readFileSync(resolve(ROOT, 'native/FrontierAds/Sources/FrontierAdsIMA/AdBreakPlayer.swift'), 'utf8');
const pod = readFileSync(resolve(ROOT, 'app/local-plugins/frontier-player/ios/Plugin/AdBreakPlayer.swift'), 'utf8');
const plugin = readFileSync(resolve(ROOT, 'app/local-plugins/frontier-player/ios/Plugin/FrontierPlayer.swift'), 'utf8');
const podspec = readFileSync(resolve(ROOT, 'app/local-plugins/frontier-player/FrontierPlayer.podspec'), 'utf8');

describe('AdBreakPlayer', () => {
  it('the iPhone copy is byte-identical to the package source', () => {
    expect(pod).toBe(pkg);
  });

  it('compiles to nothing without the IMA SDK, so a build without ads carries no ad code', () => {
    expect(pkg).toMatch(/^#if canImport\(GoogleInteractiveMediaAds\) && canImport\(UIKit\)$/m);
    expect(pkg.trimEnd().endsWith('#endif')).toBe(true);
  });

  it('turns off the persistent same-app key', () => {
    expect(pkg).toContain('settings.sameAppKeyEnabled = false');
  });

  it('the SDK is a dependency only when the build asks for ads', () => {
    expect(podspec).toMatch(/if ENV\['FRONTIER_ADS'\] == '1'\s+s\.dependency 'GoogleAds-IMA-iOS-SDK'/);
  });

  it('the native side accepts only tags that open with child or teen treatment', () => {
    const accepted = [...plugin.matchAll(/"(https:\/\/pubads\.g\.doubleclick\.net\/gampad\/ads\?[^"]*)"/g)].map((m) => m[1]);
    expect(accepted.sort()).toEqual([
      'https://pubads.g.doubleclick.net/gampad/ads?tfat=1&',
      'https://pubads.g.doubleclick.net/gampad/ads?tfat=2&',
    ]);
  });

  it('nothing asks for tracking permission', () => {
    for (const src of [pkg, plugin]) {
      expect(src).not.toMatch(/AppTrackingTransparency|ATTrackingManager|advertisingIdentifier/);
    }
  });
});
