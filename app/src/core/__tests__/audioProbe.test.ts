/**
 * Tests for the audio-presence probe.
 *
 * The parser is exercised against real ffprobe output captured from this
 * machine (one clip with audio, one video-only file built with ffmpeg, and the
 * stderr of a probe against a dead host). The selection and counting helpers
 * are pure and tested directly.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  FfprobeParseError,
  parseFfprobeStreams,
} from '../../../tools/audio/ffprobe';
import {
  selectItems,
  summariseProbe,
  type AudioProbeEntry,
} from '../../../tools/audio/select';
import { makeItem } from './fixtures';

const HERE = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string): string => readFileSync(resolve(HERE, '../../../tools/audio/fixtures', name), 'utf8');

describe('parseFfprobeStreams', () => {
  it('reads the codec and channel count from a clip that has audio', () => {
    const summary = parseFfprobeStreams(fixture('with-audio.json'));
    expect(summary.present).toBe(true);
    expect(summary.codec).toBe('aac');
    expect(summary.channels).toBe(2);
    expect(summary.channelLayout).toBe('stereo');
    expect(summary.sampleRate).toBe(48000);
  });

  it('reports no audio for a video-only stream, without inventing fields', () => {
    const summary = parseFfprobeStreams(fixture('video-only.json'));
    expect(summary.present).toBe(false);
    expect(summary.codec).toBeUndefined();
    expect(summary.channels).toBeUndefined();
  });

  it('throws rather than claiming silence when ffprobe wrote stderr instead of JSON', () => {
    const stderr = fixture('error-stderr.txt');
    expect(stderr).toContain('I/O error');
    expect(() => parseFfprobeStreams(stderr)).toThrow(FfprobeParseError);
  });

  it('throws on empty output', () => {
    expect(() => parseFfprobeStreams('   ')).toThrow(/no output/);
  });

  it('throws when the JSON has no streams array', () => {
    expect(() => parseFfprobeStreams('{"format":{"format_name":"mp4"}}')).toThrow(/no streams array/);
  });

  it('treats an empty streams array as no audio', () => {
    expect(parseFfprobeStreams('{"streams":[]}')).toEqual({ present: false });
  });

  it('picks the audio stream when video comes first', () => {
    const summary = parseFfprobeStreams(JSON.stringify({
      streams: [
        { codec_type: 'video', codec_name: 'h264' },
        { codec_type: 'audio', codec_name: 'opus', channels: 1, channel_layout: 'mono', sample_rate: '48000' },
      ],
    }));
    expect(summary).toMatchObject({ present: true, codec: 'opus', channels: 1, channelLayout: 'mono' });
  });

  it('ignores non-numeric sample rates rather than writing NaN', () => {
    const summary = parseFfprobeStreams(JSON.stringify({
      streams: [{ codec_type: 'audio', codec_name: 'aac', sample_rate: 'N/A' }],
    }));
    expect(summary.present).toBe(true);
    expect(summary.sampleRate).toBeUndefined();
  });
});

describe('selectItems', () => {
  const items = [
    makeItem({ id: 'nasa-1', provider: 'nasa' }),
    makeItem({ id: 'nasa-2', provider: 'nasa' }),
    makeItem({ id: 'nasa-3', provider: 'nasa' }),
    makeItem({ id: 'nps-1', provider: 'nps' }),
    makeItem({ id: 'nps-2', provider: 'nps' }),
    makeItem({ id: 'noaa-1', provider: 'noaa_ocean_exploration' }),
  ];

  it('round-robins so a small sample spans every provider', () => {
    const picked = selectItems(items, { limit: 4 });
    expect(picked.map((i) => i.id)).toEqual(['nasa-1', 'nps-1', 'noaa-1', 'nasa-2']);
    expect(new Set(picked.map((i) => i.provider)).size).toBe(3);
  });

  it('can take a plain catalog-order head slice instead', () => {
    const picked = selectItems(items, { limit: 4, order: 'catalog' });
    expect(picked.map((i) => i.id)).toEqual(['nasa-1', 'nasa-2', 'nasa-3', 'nps-1']);
  });

  it('filters by provider, then round-robins within that set', () => {
    const picked = selectItems(items, { limit: 3, providers: ['nps'] });
    expect(picked.map((i) => i.id)).toEqual(['nps-1', 'nps-2']);
  });

  it('applies offset after ordering', () => {
    const picked = selectItems(items, { limit: 2, offset: 1, order: 'catalog' });
    expect(picked.map((i) => i.id)).toEqual(['nasa-2', 'nasa-3']);
  });
});

describe('summariseProbe', () => {
  const items = [
    makeItem({ id: 'nasa-1', provider: 'nasa' }),
    makeItem({ id: 'nasa-2', provider: 'nasa' }),
    makeItem({ id: 'nps-1', provider: 'nps' }),
    makeItem({ id: 'nps-2', provider: 'nps' }),
  ];
  const checkedAt = '2026-12-05T00:00:00.000Z';
  const results: Record<string, AudioProbeEntry> = {
    'nasa-1': { present: true, checkedAt, method: 'ffprobe', codec: 'aac', channels: 2 },
    'nasa-2': { present: false, checkedAt, method: 'ffprobe' },
    'nps-1': { present: true, checkedAt, method: 'ffprobe', codec: 'aac' },
    'nps-2': { present: null, checkedAt, method: 'ffprobe', error: 'timed out after 20000 ms' },
  };

  it('counts present, absent and error overall and per provider', () => {
    const summary = summariseProbe(items, results);
    expect(summary).toMatchObject({ probed: 4, present: 2, absent: 1, error: 1 });
    expect(summary.byProvider.nasa).toEqual({ probed: 2, present: 1, absent: 1, error: 0 });
    expect(summary.byProvider.nps).toEqual({ probed: 2, present: 1, absent: 0, error: 1 });
  });

  it('counts a failed probe as an error, never as silence', () => {
    const summary = summariseProbe(items, {
      'nasa-1': { present: null, checkedAt, method: 'ffprobe', error: 'boom' },
    });
    expect(summary.present).toBe(0);
    expect(summary.absent).toBe(0);
    expect(summary.error).toBe(1);
  });

  it('skips items with no recorded result', () => {
    const summary = summariseProbe(items, {});
    expect(summary.probed).toBe(0);
  });
});
