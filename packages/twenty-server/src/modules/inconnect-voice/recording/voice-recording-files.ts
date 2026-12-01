import { createHash } from 'crypto';
import { constants } from 'fs';
import {
  link,
  mkdir,
  open,
  realpath,
  unlink,
  type FileHandle,
} from 'fs/promises';
import { dirname, join, resolve } from 'path';
import { type Readable, Writable } from 'stream';
import { pipeline } from 'stream/promises';

import { z } from 'zod';

import { VOICE_RECORDING_MAX_BYTES } from 'src/modules/inconnect-voice/recording/voice-recording-policy';
import { verifyVoiceMp3 } from 'src/modules/inconnect-voice/recording/voice-recording-mp3';

export const voiceRecordingPath = (id: string) =>
  `inconnect-voice/${z.string().uuid().parse(id)}.mp3`;

const recordingFilePath = async (
  root: string,
  workspaceId: string,
  segmentId: string,
  create: boolean,
) => {
  const base = resolve(root);
  if (base === '/' || (await realpath(base)) !== base)
    throw new Error('Voice storage root is unavailable');
  const scope = join(base, z.string().uuid().parse(workspaceId));
  const path = join(scope, voiceRecordingPath(segmentId));
  const directory = join(scope, 'inconnect-voice');
  for (const parent of [scope, directory]) {
    if (create) {
      try {
        await mkdir(parent, { mode: 0o700 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
    }
    if ((await realpath(parent)) !== parent)
      throw new Error('Voice storage location is unavailable');
  }
  if (!path.startsWith(directory + '/'))
    throw new Error('Voice storage location is unavailable');
  return path;
};

const checkedFile = async (file: FileHandle, size: number, sha256: string) => {
  const stats = await file.stat();
  if (
    !stats.isFile() ||
    (stats.mode & 0o077) !== 0 ||
    stats.size !== size ||
    !Number.isSafeInteger(size) ||
    size < 1 ||
    size > VOICE_RECORDING_MAX_BYTES
  )
    throw new Error('Invalid Voice file');
  const hash = createHash('sha256');
  const buffer = Buffer.alloc(64 * 1024);
  let position = 0;
  while (position < size) {
    const { bytesRead } = await file.read(
      buffer,
      0,
      Math.min(buffer.length, size - position),
      position,
    );
    if (!bytesRead) throw new Error('Voice file ended during integrity check');
    hash.update(buffer.subarray(0, bytesRead));
    position += bytesRead;
  }
  if (hash.digest('hex') !== sha256)
    throw new Error('Voice file integrity check failed');
};

export const openVerifiedVoiceRecording = async (
  root: string,
  workspaceId: string,
  id: string,
  size: number,
  sha256: string,
) => {
  const path = await recordingFilePath(root, workspaceId, id, false);
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    await checkedFile(file, size, sha256);
    return file;
  } catch (error) {
    await file.close();
    throw error;
  }
};

export const storeVoiceRecording = async (
  root: string,
  identity: { workspaceId: string; id: string; lease: string },
  audio: Readable,
  expectedSize: number | null,
  duration: number,
) => {
  const path = await recordingFilePath(
    root,
    identity.workspaceId,
    identity.id,
    true,
  );
  const stage = `${path}.${z.string().uuid().parse(identity.lease)}.partial`;
  const verified = verifyVoiceMp3(expectedSize, duration);
  const file = await open(stage, 'wx', 0o600);
  try {
    const write = async (chunk: Buffer) => {
      let offset = 0;
      while (offset < chunk.length) {
        const { bytesWritten } = await file.write(
          chunk,
          offset,
          chunk.length - offset,
        );
        if (!bytesWritten) throw new Error('Voice file write did not progress');
        offset += bytesWritten;
      }
    };
    await pipeline(
      audio,
      verified.stream,
      new Writable({
        write(chunk: Buffer, _encoding, next) {
          void write(chunk).then(
            () => next(),
            (error: Error) => next(error),
          );
        },
      }),
    );
    await file.sync();
    const integrity = verified.result();
    try {
      // Linking on the same volume publishes complete immutable bytes without overwriting a previous attempt.
      await link(stage, path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    const published = await openVerifiedVoiceRecording(
      root,
      identity.workspaceId,
      identity.id,
      integrity.size,
      integrity.sha256,
    );
    await published.close();
    // The first publication may have created both directories beneath the mounted root.
    for (const parent of [
      dirname(path),
      dirname(dirname(path)),
      resolve(root),
    ]) {
      const directory = await open(
        parent,
        constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
      );
      try {
        await directory.sync();
      } finally {
        await directory.close();
      }
    }
    return integrity;
  } finally {
    await file.close();
    await unlink(stage);
  }
};

export const getVoiceAudioRange = (
  header: string | undefined,
  size: number,
) => {
  if (!header) return { start: 0, end: size - 1, partial: false };
  const match = /^bytes=(\d{1,15})?-(\d{1,15})?$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1]
    ? Number(match[1])
    : Math.max(0, size - Number(match[2]));
  const end =
    match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start < size && start <= end ? { start, end, partial: true } : null;
};
