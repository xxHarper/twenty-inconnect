import { z } from 'zod';

const callSid = z.string().regex(/^CA[0-9a-f]{32}$/i);
const conferenceSid = z.string().regex(/^CF[0-9a-f]{32}$/i);
const participantSchema = z.object({
  id: z.string().uuid(),
  memberId: z.string().uuid().nullable(),
  userWorkspaceId: z.string().uuid().nullable(),
  sessionId: z.string().uuid().nullable(),
  name: z.string(),
  sid: callSid.nullable(),
  dispatch: z.enum(['pending', 'submitted', 'root']),
  dispatchedAt: z.string().nullable(),
  inboundOfferId: z.string().uuid().nullable(),
  ringSeconds: z.number().int().min(8).max(25).nullable(),
  decision: z.enum(['accept', 'decline']).nullable(),
  screened: z.boolean(),
  joinedAt: z.string().nullable(),
  leftAt: z.string().nullable(),
  result: z
    .enum(['no-answer', 'declined', 'failed', 'disconnected'])
    .nullable(),
});

export type VoiceConferenceParticipant = z.infer<typeof participantSchema>;

const transferSchema = z.object({
  id: z.string().uuid(),
  from: z.string().uuid(),
  to: z.string().uuid(),
  mode: z.enum(['direct', 'assisted']),
  phase: z.enum([
    'holding',
    'offering',
    'consulting',
    'completing',
    'restoring',
    'finished',
  ]),
  outcome: z
    .enum([
      'completed',
      'canceled',
      'no-answer',
      'declined',
      'failed',
      'disconnected',
    ])
    .nullable(),
  createdAt: z.string(),
  endedAt: z.string().nullable(),
});

const recordingFields = {
  policyRevision: z.string().regex(/^[1-9]\d{0,17}$/),
  active: z.string().uuid().nullable(),
  failedEpoch: z.string().optional(),
};

const recordingAuthorization = z.union([
  z
    .object({
      ...recordingFields,
      attestedBy: z.string().uuid(),
      attestedAt: z.string(),
      notice: z.string().min(1).max(2000),
    })
    .strict(),
  z
    .object({
      ...recordingFields,
      authorization: z
        .object({
          kind: z.literal('pilot-preauthorized'),
          reference: z.string().uuid(),
          authorizedAt: z.string().datetime({ offset: true }),
        })
        .strict(),
      appliedAt: z.string(),
      configuredNotice: z.string().min(1).max(2000),
    })
    .strict(),
]);

export const voiceConferenceSchema = z
  .object({
    version: z.literal(1),
    sid: conferenceSid.nullable(),
    rootSid: callSid,
    recording: recordingAuthorization.optional(),
    customer: z.string().uuid(),
    owner: z.string().uuid(),
    initialAgent: z.string().uuid(),
    participants: z.array(participantSchema).min(2).max(38),
    transfers: z.array(transferSchema).max(32),
    inboundOfferId: z.string().uuid().nullable(),
    hold: z.boolean(),
    ownerHeld: z.boolean(),
    pendingHold: z
      .object({ id: z.string().uuid(), value: z.boolean() })
      .nullable(),
    holdCommands: z
      .array(
        z.object({
          id: z.string().uuid(),
          participant: z.string().uuid(),
          value: z.boolean(),
        }),
      )
      .max(128),
    error: z.enum(['provider', 'disconnected']).nullable(),
    startedAt: z.string().nullable(),
    endedAt: z.string().nullable(),
    roomEndedAt: z.string().nullable(),
    intervals: z.array(
      z.object({
        kind: z.enum(['conversation', 'hold', 'consultation']),
        participant: z.string().uuid(),
        start: z.string(),
        end: z.string().nullable(),
      }),
    ),
  })
  .refine((state) => {
    const participants = new Map(
      state.participants.map((participant) => [participant.id, participant]),
    );
    const root = state.participants.filter(
      (participant) => participant.dispatch === 'root',
    );
    const sids = state.participants.flatMap((participant) =>
      participant.sid ? [participant.sid] : [],
    );
    return (
      participants.size === state.participants.length &&
      new Set(sids).size === sids.length &&
      root.length === 1 &&
      root[0].sid === state.rootSid &&
      participants.get(state.customer)?.memberId === null &&
      Boolean(
        participants.get(state.owner)?.memberId &&
        participants.get(state.initialAgent)?.memberId,
      ) &&
      state.transfers.filter((transfer) => !transfer.endedAt).length <= 1 &&
      new Set(state.transfers.map((transfer) => transfer.id)).size ===
        state.transfers.length &&
      state.transfers.every(
        (transfer) =>
          transfer.to !== transfer.from &&
          Boolean(
            participants.get(transfer.from)?.memberId &&
            participants.get(transfer.to)?.memberId,
          ) &&
          (transfer.phase === 'finished') === (transfer.endedAt !== null),
      )
    );
  });

export type VoiceConference = z.infer<typeof voiceConferenceSchema>;
export type VoiceTransfer = z.infer<typeof transferSchema>;

export const openVoiceTransfer = (state: VoiceConference) =>
  state.transfers.find(({ endedAt }) => endedAt === null);

export const conferenceParticipant = (state: VoiceConference, id: string) => {
  const participant = state.participants.find(
    (candidate) => candidate.id === id,
  );
  if (!participant) throw new Error('Incomplete Voice conference state');
  return participant;
};

export const isJoined = (participant: VoiceConferenceParticipant) =>
  Boolean(participant.joinedAt && !participant.leftAt);

export const newConferenceParticipant = (
  id: string,
  agent: Pick<
    VoiceConferenceParticipant,
    'memberId' | 'userWorkspaceId' | 'sessionId' | 'name'
  >,
  sid: string | null = null,
): VoiceConferenceParticipant => ({
  id,
  ...agent,
  sid,
  dispatch: sid ? 'root' : 'pending',
  dispatchedAt: null,
  inboundOfferId: null,
  ringSeconds: null,
  decision: null,
  screened: Boolean(sid),
  joinedAt: null,
  leftAt: null,
  result: null,
});

export const newVoiceConference = (
  customer: VoiceConferenceParticipant,
  owner: VoiceConferenceParticipant,
  inboundOfferId: string | null,
): VoiceConference => {
  const rootSid = customer.sid ?? owner.sid;
  if (!rootSid) throw new Error('Missing Voice conference root');
  return {
    version: 1,
    sid: null,
    rootSid,
    customer: customer.id,
    owner: owner.id,
    initialAgent: owner.id,
    participants: [customer, { ...owner, inboundOfferId }],
    transfers: [],
    inboundOfferId,
    hold: false,
    ownerHeld: false,
    pendingHold: null,
    holdCommands: [],
    error: null,
    startedAt: null,
    endedAt: null,
    roomEndedAt: null,
    intervals: [],
  };
};

export const projectConferenceIntervals = (
  state: VoiceConference,
  now: string,
) => {
  const customer = conferenceParticipant(state, state.customer);
  const owner = conferenceParticipant(state, state.owner);
  const transfer = openVoiceTransfer(state);
  const interval = state.intervals[state.intervals.length - 1];
  const handoff =
    transfer?.phase === 'completing' &&
    !state.hold &&
    (state.ownerHeld || owner.leftAt)
      ? conferenceParticipant(state, transfer.to)
      : owner;
  const connected =
    state.startedAt &&
    !state.endedAt &&
    !state.roomEndedAt &&
    isJoined(customer);
  const consulting =
    transfer?.phase === 'consulting' &&
    isJoined(owner) &&
    isJoined(conferenceParticipant(state, transfer.to));
  const kind = !connected
    ? null
    : state.hold
      ? consulting
        ? 'consultation'
        : 'hold'
      : isJoined(handoff)
        ? 'conversation'
        : null;
  if (
    interval &&
    !interval.end &&
    (interval.kind !== kind || interval.participant !== handoff.id)
  )
    interval.end = now;
  if (kind && (!interval || interval.end))
    state.intervals.push({
      kind,
      participant: handoff.id,
      start: now,
      end: null,
    });
};
