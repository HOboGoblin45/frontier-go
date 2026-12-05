/**
 * Parser for `ffprobe -v error -print_format json -show_streams` output.
 *
 * Split out from the probe so the interpretation can be tested against real
 * ffprobe fixtures without a network or a binary. The probe only asks ffprobe
 * for the streams it already needs; this module turns that JSON into the
 * question the catalog cares about: does the footage carry audio, and what
 * kind.
 */

/** The subset of an ffprobe stream object this project reads. */
export interface FfprobeStream {
  codec_type?: string;
  codec_name?: string;
  channels?: number;
  channel_layout?: string;
  /** ffprobe prints this as a string ("48000"), not a number. */
  sample_rate?: string;
  bit_rate?: string;
}

export interface FfprobeDocument {
  streams?: FfprobeStream[];
  format?: { format_name?: string; duration?: string };
}

/** What a successful probe concluded about an item's audio. */
export interface AudioStreamSummary {
  present: boolean;
  codec?: string;
  channels?: number;
  channelLayout?: string;
  sampleRate?: number;
  /** Present only when the stream carries one; ffprobe omits it for some codecs. */
  bitRate?: number;
}

/**
 * Thrown when ffprobe's output cannot be read as its JSON document. A probe
 * that returns this must be recorded as an error, never as "no audio": the
 * difference between an unreadable answer and a silent clip is the whole point
 * of the exercise.
 */
export class FfprobeParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FfprobeParseError';
  }
}

function positiveInt(value: string | number | undefined): number | undefined {
  if (value === undefined) return undefined;
  const n = typeof value === 'number' ? value : Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * Read ffprobe's JSON from stdout. Returns the first audio stream's summary,
 * or `{ present: false }` when ffprobe listed streams but none of them is
 * audio. Throws `FfprobeParseError` when the text is not the expected
 * document, so a failed probe cannot be mistaken for a silent clip.
 */
export function parseFfprobeStreams(stdout: string): AudioStreamSummary {
  const text = stdout.trim();
  if (text.length === 0) {
    throw new FfprobeParseError('ffprobe returned no output');
  }

  let doc: FfprobeDocument;
  try {
    doc = JSON.parse(text) as FfprobeDocument;
  } catch {
    throw new FfprobeParseError(`ffprobe output is not JSON: ${text.slice(0, 120)}`);
  }

  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.streams)) {
    throw new FfprobeParseError('ffprobe output has no streams array');
  }

  const audio = doc.streams.find((s) => s && s.codec_type === 'audio');
  if (!audio) return { present: false };

  return {
    present: true,
    codec: audio.codec_name,
    channels: positiveInt(audio.channels),
    channelLayout: audio.channel_layout,
    sampleRate: positiveInt(audio.sample_rate),
    bitRate: positiveInt(audio.bit_rate),
  };
}
