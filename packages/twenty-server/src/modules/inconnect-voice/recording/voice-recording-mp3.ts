import { Transform } from 'stream';
import { createHash } from 'crypto';

import { VOICE_RECORDING_MAX_BYTES } from 'src/modules/inconnect-voice/recording/voice-recording-policy';

export class InvalidVoiceMedia extends Error {}

const MPEG1_BITRATES = [
  0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320,
];
const LOWER_BITRATES = [
  0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160,
];

const frameBytes = (data: Buffer) => {
  const version = (data[1] >> 3) & 3;
  const layer = (data[1] >> 1) & 3;
  const rateIndex = (data[2] >> 2) & 3;
  const bitrateIndex = data[2] >> 4;
  const bitrate = (version === 3 ? MPEG1_BITRATES : LOWER_BITRATES)[
    bitrateIndex
  ];
  const baseRate = [44100, 48000, 32000][rateIndex];
  if (
    data[0] !== 255 ||
    (data[1] & 224) !== 224 ||
    version === 1 ||
    layer !== 1 ||
    !baseRate ||
    !bitrate ||
    data[3] >> 6 !== 3
  )
    throw new InvalidVoiceMedia('Invalid mono MP3 frame');
  const sampleRate = baseRate / (version === 3 ? 1 : version === 2 ? 2 : 4);
  const size =
    Math.floor(((version === 3 ? 144000 : 72000) * bitrate) / sampleRate) +
    ((data[2] >> 1) & 1);
  return { size, seconds: (version === 3 ? 1152 : 576) / sampleRate };
};

export const verifyVoiceMp3 = (
  expectedSize: number | null,
  duration: number,
) => {
  const hash = createHash('sha256');
  let pending: Buffer<ArrayBufferLike> = Buffer.alloc(0);
  let size = 0;
  let frames = 0;
  let seconds = 0;
  let headerRead = false;
  let skip = 0;
  const stream = new Transform({
    transform(chunk: Buffer, _encoding, next) {
      try {
        size += chunk.length;
        if (
          size > VOICE_RECORDING_MAX_BYTES ||
          (expectedSize !== null && size > expectedSize)
        )
          throw new InvalidVoiceMedia('Voice media size exceeds bounds');
        hash.update(chunk);
        pending = Buffer.concat([pending, chunk]);
        if (!headerRead && pending.length >= 10) {
          headerRead = true;
          if (pending.subarray(0, 3).toString('ascii') === 'ID3') {
            const flags = pending[5];
            const lengthBytes = [...pending.subarray(6, 10)];
            if (
              ![2, 3, 4].includes(pending[3]) ||
              lengthBytes.some((byte) => byte > 127)
            )
              throw new InvalidVoiceMedia('Invalid MP3 tag');
            skip =
              10 +
              lengthBytes.reduce((n, byte) => (n << 7) | byte, 0) +
              (pending[3] === 4 && flags & 16 ? 10 : 0);
            if (skip > 128 * 1024)
              throw new InvalidVoiceMedia('MP3 tag exceeds bounds');
          }
        }
        if (skip) {
          const skipped = Math.min(skip, pending.length);
          pending = pending.subarray(skipped);
          skip -= skipped;
        }
        while (headerRead && !skip && pending.length >= 4) {
          if (
            pending.subarray(0, 3).toString('ascii') === 'TAG' &&
            pending.length <= 128
          )
            break;
          const frame = frameBytes(pending);
          if (pending.length < frame.size) break;
          pending = pending.subarray(frame.size);
          frames++;
          seconds += frame.seconds;
        }
        next(null, chunk);
      } catch (error) {
        next(error instanceof Error ? error : new InvalidVoiceMedia());
      }
    },
    flush(next) {
      const trailingTag =
        pending.length === 128 &&
        pending.subarray(0, 3).toString('ascii') === 'TAG';
      if (expectedSize !== null && expectedSize !== size)
        return next(new Error('Incomplete Voice response'));
      if (
        skip ||
        frames < 2 ||
        (pending.length && !trailingTag) ||
        Math.abs(seconds - duration) > 2
      )
        return next(
          new InvalidVoiceMedia('Incomplete or mismatched Voice MP3'),
        );
      return next();
    },
  });
  return { stream, result: () => ({ size, sha256: hash.digest('hex') }) };
};
