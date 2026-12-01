import { Injectable } from '@nestjs/common';

import { type Request } from 'express';
import { type EntityManager } from 'typeorm';
import { z } from 'zod';

import { type VoiceConferenceConfig } from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import {
  conferenceParticipant,
  openVoiceTransfer,
} from 'src/modules/inconnect-voice/inconnect-voice-conference-state';
import {
  InconnectVoiceConferenceStore,
  type LockedConference,
  forbiddenConference,
} from 'src/modules/inconnect-voice/inconnect-voice-conference.store';
import { readSignedVoiceWebhook } from 'src/modules/inconnect-voice/inconnect-voice-provider.service';
import {
  activePilotAuthorization,
  commercialAudioConnected,
  consultationPrivacyDecision,
  recordingEpoch,
  recordingHookUrl,
  recordingPilotAllows,
  recordingRuntime,
} from 'src/modules/inconnect-voice/recording/voice-recording-policy';
import {
  isRecordingSid,
  readRecordingDuration,
  sendRecordingControl,
  type RecordingEvidence,
} from 'src/modules/inconnect-voice/recording/voice-recording-provider';
import {
  type VoiceSegment,
  VoiceRecordingStore,
} from 'src/modules/inconnect-voice/recording/voice-recording-store';

type RecordingControl = { type: 'start' | 'stop'; row: VoiceSegment };
const callbackQuery = z
  .object({ id: z.string().uuid(), segment: z.string().uuid() })
  .strict();

@Injectable()
export class VoiceRecordingCaptureService {
  constructor(
    private readonly recordings: VoiceRecordingStore,
    private readonly conferences: InconnectVoiceConferenceStore,
  ) {}

  private async approvedPolicy(
    config: VoiceConferenceConfig,
    call: LockedConference,
    manager: EntityManager,
  ) {
    const runtime = recordingRuntime();
    const customer =
      call.direction === 'inbound' ? call.callerId : call.destination;
    if (
      !runtime?.admission ||
      !runtime.recover ||
      !call.recordId ||
      !recordingPilotAllows(runtime, config, call.state, customer)
    )
      return null;
    const policy = await this.recordings.policy(
      call.workspaceId,
      manager,
      true,
    );
    return policy?.[call.direction] ? policy : null;
  }

  async liveView(call: LockedConference, manager: EntityManager) {
    const consent = call.state.recording;
    if (consent?.active) {
      const segment = await this.recordings.getLocked(
        manager,
        call,
        consent.active,
      );
      const capture = segment?.capture;
      return {
        status:
          capture === 'recording'
            ? 'recording'
            : capture === 'starting' || capture === 'stopping'
              ? 'processing'
              : 'error',
      } as const;
    }
    if (!consent) return null;
    return {
      status:
        openVoiceTransfer(call.state)?.mode === 'assisted'
          ? 'paused'
          : consent.failedEpoch === recordingEpoch(call.state)
            ? 'error'
            : 'processing',
    } as const;
  }

  async plan(
    config: VoiceConferenceConfig,
    call: LockedConference,
    manager: EntityManager,
    canStart: () => Promise<boolean>,
  ): Promise<RecordingControl | { type: 'wait' | 'blocked' } | null> {
    const { state } = call;
    const consent = state.recording;
    const transfer = openVoiceTransfer(state);
    if (
      state.roomEndedAt ||
      state.endedAt ||
      conferenceParticipant(state, state.customer).leftAt ||
      conferenceParticipant(state, state.owner).leftAt ||
      transfer?.phase === 'restoring'
    )
      return null;
    if (consent?.active) {
      const row = await this.recordings.getLocked(
        manager,
        call,
        consent.active,
      );
      if (
        (row?.capture === 'starting' || row?.capture === 'stopping') &&
        row.controlExpired
      ) {
        await this.recordings.changeControl(manager, row, 'uncertain');
        row.capture = 'uncertain';
      }
      if (transfer?.phase !== 'holding') return null;
      const decision = consultationPrivacyDecision(state, row?.capture);
      if (decision === 'allow') return null;
      if (decision === 'wait') return { type: 'wait' };
      const retryExactStop =
        row?.capture === 'uncertain' && row.stopTransferId !== transfer.id;
      if ((decision === 'block' && !retryExactStop) || !row?.recordingSid)
        return { type: 'blocked' };
      await this.recordings.changeControl(
        manager,
        row,
        'stopping',
        transfer.id,
      );
      return { type: 'stop', row };
    }

    if (!state.sid || !commercialAudioConnected(state)) return null;
    const customerSid = conferenceParticipant(state, state.customer).sid;
    const runtime = recordingRuntime();
    if (!runtime || !customerSid || (!consent && !runtime.pilotAuthorization))
      return null;

    const epoch = recordingEpoch(state);
    if (consent?.failedEpoch === epoch) return null;
    const policy = await this.approvedPolicy(config, call, manager);
    if (!policy || (consent && consent.policyRevision !== policy.revision))
      return null;

    const approval = activePilotAuthorization(
      runtime,
      config,
      state,
      policy.revision,
      call.now,
    );
    if (!consent || 'authorization' in consent) {
      if (!approval) return null;
      if (consent && consent.authorization.reference !== approval.reference)
        return null;
    }
    if (!(await canStart())) return null;

    const row = await this.recordings.start(manager, call, customerSid, epoch);
    if (!row) return null;
    // Reserve the exact segment and its evidence under the call lock before dispatching to Twilio.
    if (consent) {
      consent.active = row.id;
    } else if (approval) {
      state.recording = {
        authorization: {
          kind: 'pilot-preauthorized',
          reference: approval.reference,
          authorizedAt: approval.authorizedAt,
        },
        policyRevision: policy.revision,
        configuredNotice: policy.notice,
        appliedAt: call.now,
        active: row.id,
      };
    }
    return { type: 'start', row };
  }

  async control(config: VoiceConferenceConfig, effect: RecordingControl) {
    try {
      const evidence = await sendRecordingControl(
        config,
        effect.row,
        effect.type,
      );
      await this.applyEvidence(
        config,
        effect.row.callId,
        effect.row.id,
        evidence,
      );
    } catch {
      // The dispatch marker precedes the provider request. A lost response never causes another start.
      await this.conferences.withConference(
        config.voice,
        effect.row.callId,
        async (call, manager) => {
          const row = await this.recordings.getLocked(
            manager,
            call,
            effect.row.id,
          );
          if (
            row?.capture === (effect.type === 'start' ? 'starting' : 'stopping')
          ) {
            await this.recordings.changeControl(manager, row, 'uncertain');
          }
        },
      );
    }
  }

  async callback(
    config: VoiceConferenceConfig,
    request: Request & { rawBody?: Buffer },
  ) {
    const url = new URL(request.originalUrl, config.voice.inboundUrl);
    const query = callbackQuery.safeParse(Object.fromEntries(url.searchParams));
    if (!query.success) throw forbiddenConference();
    const { id, segment } = query.data;
    const params = readSignedVoiceWebhook(
      request,
      config.voice,
      recordingHookUrl(config.voice, id, segment),
    );
    const status = params.RecordingStatus;
    const sid = params.RecordingSid;
    const duration = readRecordingDuration(params.RecordingDuration);
    if (
      !isRecordingSid(sid) ||
      params.RecordingSource !== 'StartCallRecordingAPI' ||
      (status !== 'in-progress' &&
        status !== 'completed' &&
        status !== 'absent') ||
      (status === 'completed' && duration === null)
    )
      throw forbiddenConference();
    await this.applyEvidence(
      config,
      id,
      segment,
      { sid, status, duration: status === 'completed' ? duration : null },
      params,
    );
  }

  async applyEvidence(
    config: VoiceConferenceConfig,
    callId: string,
    id: string,
    evidence: RecordingEvidence,
    callback?: Record<string, string>,
  ) {
    await this.conferences.withConference(
      config.voice,
      callId,
      async (call, manager) => {
        const row = await this.recordings.getLocked(manager, call, id);
        if (
          !row ||
          row.customerSid !==
            conferenceParticipant(call.state, call.state.customer).sid ||
          (callback &&
            (callback.CallSid !== row.customerSid ||
              (callback.ConferenceSid &&
                callback.ConferenceSid !== row.conferenceSid)))
        )
          throw forbiddenConference();
        const sealed = await this.recordings.recordEvidence(
          manager,
          row,
          evidence,
          Boolean(callback),
        );
        if (sealed && call.state.recording?.active === id) {
          call.state.recording.active = null;
          if (
            !call.state.roomEndedAt &&
            !call.state.endedAt &&
            (evidence.status === 'absent' || !row.stopTransferId)
          )
            call.state.recording.failedEpoch = row.epoch;
          await this.conferences.save(manager, call);
        }
      },
    );
  }
}
