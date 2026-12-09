import { z } from 'zod';

import {
  getInconnectVoiceConfig,
  getVoiceInboundConfig,
  type InconnectVoiceConfig,
  isCanonicalPhone,
  type VoiceInboundConfig,
} from 'src/modules/inconnect-voice/inconnect-voice-config';

export const voiceConnectionKey = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);
export const voiceLineNumber = z.string().refine(isCanonicalPhone);
const attestation = z
  .object({
    number: voiceLineNumber,
    inbound: z.boolean(),
    outbound: z.boolean(),
  })
  .strict();
const credentialsPrefix = z
  .string()
  .regex(/^INCONNECT_VOICE_CC02_[A-Z][A-Z0-9_]{0,39}$/);
const profile = z
  .object({
    key: voiceConnectionKey,
    name: z.string().trim().min(1).max(100),
    credentialsPrefix: credentialsPrefix.optional(),
    accountCredentialsPrefix: z
      .union([z.literal('legacy'), credentialsPrefix])
      .optional(),
    verifiedNumbers: z.array(attestation).max(100),
  })
  .strict();

type Connection = {
  key: string;
  name: string;
  voice: InconnectVoiceConfig;
  reception: VoiceInboundConfig | null;
  verifiedNumbers: z.infer<typeof attestation>[];
};

export const voiceChannelMode = (env: NodeJS.ProcessEnv = process.env) =>
  env.INCONNECT_VOICE_LINE_MODE === undefined ||
  env.INCONNECT_VOICE_LINE_MODE === 'legacy'
    ? 'legacy'
    : 'channels';

export const getVoiceConnections = (env: NodeJS.ProcessEnv = process.env) => {
  if (
    env.INCONNECT_VOICE_LINE_MODE !== undefined &&
    !['legacy', 'channels'].includes(env.INCONNECT_VOICE_LINE_MODE)
  )
    return [];
  const base = getInconnectVoiceConfig(env);
  if (!base) return [];
  const legacy: Connection = {
    key: 'legacy',
    name: 'Existing Voice connection',
    voice: base,
    reception: getVoiceInboundConfig(env),
    verifiedNumbers: [],
  };

  try {
    const catalog = z
      .array(profile)
      .max(16)
      .parse(JSON.parse(env.INCONNECT_VOICE_CC02_CONNECTIONS ?? '[]'));
    const connections: Connection[] = [];
    const pairs = new Set([base.accountSid + base.applicationSid]);
    const keys = new Set<string>();
    for (const entry of catalog) {
      if (
        keys.has(entry.key) ||
        new Set(entry.verifiedNumbers.map(({ number }) => number)).size !==
          entry.verifiedNumbers.length
      )
        return [];
      keys.add(entry.key);
      if (entry.key === 'legacy') {
        if (entry.credentialsPrefix || entry.accountCredentialsPrefix)
          return [];
        legacy.name = entry.name;
        legacy.verifiedNumbers = entry.verifiedNumbers;
        continue;
      }
      if (!entry.credentialsPrefix) return [];
      const accountPrefix =
        entry.accountCredentialsPrefix === 'legacy'
          ? 'INCONNECT_VOICE'
          : (entry.accountCredentialsPrefix ?? entry.credentialsPrefix);
      const profileEnv: NodeJS.ProcessEnv = {
        ...env,
        INCONNECT_VOICE_TWIML_APP_SID:
          env[`${entry.credentialsPrefix}_TWIML_APP_SID`] ?? '',
      };
      for (const suffix of [
        'ACCOUNT_SID',
        'API_KEY_SID',
        'API_KEY_SECRET',
        'AUTH_TOKEN',
      ]) {
        profileEnv[`INCONNECT_VOICE_${suffix}`] =
          env[`${accountPrefix}_${suffix}`] ?? '';
      }
      const voice = getInconnectVoiceConfig(profileEnv);
      if (!voice) return [];
      const pair = voice.accountSid + voice.applicationSid;
      if (pairs.has(pair)) return [];
      pairs.add(pair);
      const reception = getVoiceInboundConfig(profileEnv);
      connections.push({
        key: entry.key,
        name: entry.name,
        verifiedNumbers: entry.verifiedNumbers,
        voice: {
          ...voice,
          voiceUrl: `${voice.voiceUrl}?connection=${entry.key}`,
        },
        reception: reception && {
          ...reception,
          voiceUrl: `${voice.voiceUrl}?connection=${entry.key}`,
        },
      });
    }
    const all = [legacy, ...connections];
    // A Twilio account has one webhook credential even when it has several applications.
    if (
      all.some(({ voice }) =>
        all.some(
          ({ voice: other }) =>
            voice.accountSid === other.accountSid &&
            voice.authToken !== other.authToken,
        ),
      )
    )
      return [];
    return all;
  } catch {
    return [];
  }
};
