import {
  ForbiddenException,
  ConflictException,
  Injectable,
  Optional,
  Logger,
  ServiceUnavailableException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';

import { randomUUID } from 'crypto';
import { type Request } from 'express';
import Twilio from 'twilio';
import { PermissionFlagType } from 'twenty-shared/constants';
import { z } from 'zod';

import { AccessTokenService } from 'src/engine/core-modules/auth/token/services/access-token.service';
import { RedisClientService } from 'src/engine/core-modules/redis-client/redis-client.service';
import { type EncryptedString } from 'src/engine/core-modules/secret-encryption/branded-strings/encrypted-string.type';
import { plaintextStringSchema } from 'src/engine/core-modules/secret-encryption/branded-strings/plaintext-string.type';
import { SecretEncryptionService } from 'src/engine/core-modules/secret-encryption/secret-encryption.service';
import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { PermissionsService } from 'src/engine/metadata-modules/permissions/permissions.service';
import {
  canReceiveVoice,
  getInconnectVoiceConfig,
  getVoiceInboundConfig,
  type InconnectVoiceConfig,
  VOICE_INTENT_TTL_SECONDS,
  VOICE_TOKEN_TTL_SECONDS,
} from 'src/modules/inconnect-voice/inconnect-voice-config';
import {
  InconnectVoiceCallStore,
  voiceConferenceParticipation,
  withVoiceHistoryChannelScope,
} from 'src/modules/inconnect-voice/inconnect-voice-call.store';
import { InconnectVoiceDestinationService } from 'src/modules/inconnect-voice/inconnect-voice-destination.service';
import { InconnectVoiceDirectoryService } from 'src/modules/inconnect-voice/inconnect-voice-directory.service';
import {
  canDialVoiceNumber,
  normalizeVoiceDialNumber,
  requireVoiceDialNumber,
} from 'src/modules/inconnect-voice/inconnect-voice-dial-number';
import { isTwilioCallSid } from 'src/modules/inconnect-voice/inconnect-voice-lifecycle';
import {
  InconnectVoiceProviderService,
  readSignedVoiceWebhook,
  voiceProgressUrl,
} from 'src/modules/inconnect-voice/inconnect-voice-provider.service';

import {
  credentialSchema,
  getVoiceCredential,
  getVoiceIdentity,
  resolveVoiceActor,
  type VoiceAuthContext,
} from 'src/modules/inconnect-voice/inconnect-voice-actor';

import {
  getVoiceInboundIdentity,
  InconnectVoiceInboundSessionService,
} from 'src/modules/inconnect-voice/inconnect-voice-inbound-session.service';

import { getVoiceConferenceConfig } from 'src/modules/inconnect-voice/inconnect-voice-conference-config';
import { InconnectVoiceConferenceService } from 'src/modules/inconnect-voice/inconnect-voice-conference.service';

import { InconnectVoiceLinesService } from 'src/modules/inconnect-voice/inconnect-voice-lines.service';
import { voiceChannelMode } from 'src/modules/inconnect-voice/inconnect-voice-lines.config';

const intentSchema = z
  .object({
    intentId: z.string().uuid(),
    recordId: z.string().uuid().nullable(),
    lineId: z.string().uuid().optional(),
    manual: z.literal(true).optional(),
    browserIdentity: z
      .string()
      .regex(/^inc_[a-f0-9_]+$/i)
      .optional(),
    actorMemberId: z.string().uuid(),
    destination: z.string(),
    callerId: z.string(),
    expiresAt: z.number().int(),
    credential: credentialSchema,
  })
  .strict()
  .refine((intent) => intent.recordId !== null || intent.manual === true);

const forbidden = () => new ForbiddenException('Voice call is unavailable');

const getIntentKey = (config: InconnectVoiceConfig, intentId: string) =>
  `inconnectVoice:intent:${config.accountSid}:${config.applicationSid}:${getVoiceIdentity(config)}:${intentId}`;

const consumeIntentScript = `
  local intent = redis.call('GET', KEYS[1])
  if not intent then return false end
  if redis.call('DEL', KEYS[1]) ~= 1 then return false end
  return intent
`;

@Injectable()
export class InconnectVoiceService {
  private readonly logger = new Logger(InconnectVoiceService.name);

  constructor(
    private readonly accessTokens: AccessTokenService,
    private readonly destination: InconnectVoiceDestinationService,
    private readonly redis: RedisClientService,
    private readonly encryption: SecretEncryptionService,
    private readonly calls: InconnectVoiceCallStore,
    private readonly provider: InconnectVoiceProviderService,
    private readonly directory: InconnectVoiceDirectoryService,
    private readonly permissions: PermissionsService,
    @Optional()
    private readonly inboundSessions?: InconnectVoiceInboundSessionService,
    @Optional() private readonly conference?: InconnectVoiceConferenceService,
    @Optional() private readonly lines?: InconnectVoiceLinesService,
  ) {}

  status(context: VoiceAuthContext): {
    status: 'not-configured' | 'disabled' | 'ready';
  } {
    const config = getInconnectVoiceConfig();

    if (!config) return { status: 'not-configured' };
    resolveVoiceActor(context, config);

    return { status: config.enabled ? 'ready' : 'disabled' };
  }

  async phoneAccess(request: Request) {
    const config = getInconnectVoiceConfig();
    if (!config) throw forbidden();
    const inbound = getVoiceInboundConfig();
    const member = request.userWorkspaceId;
    const actor = resolveVoiceActor(
      request,
      inbound && canReceiveVoice(inbound, member)
        ? { ...config, dialUserWorkspaceIds: [member] }
        : config,
    );
    await this.directory.rolePermissions(actor);

    return { available: true };
  }

  private async hasFlag(
    actor: UserWorkspaceAuthContext,
    flag: PermissionFlagType,
  ) {
    const { rolePermissionConfig } =
      await this.directory.rolePermissions(actor);
    return this.permissions.checkRolesPermissions(
      rolePermissionConfig,
      actor.workspace.id,
      flag,
    );
  }

  private async throttle(
    config: InconnectVoiceConfig,
    action: 'lookup' | 'manual-session',
    seconds: number,
  ) {
    let accepted: string | null;
    try {
      accepted = await this.redis
        .getClient()
        .set(getIntentKey(config, action), '1', 'EX', seconds, 'NX');
    } catch {
      throw new ServiceUnavailableException('Voice is unavailable');
    }
    if (accepted !== 'OK')
      throw new HttpException(
        'Too many Voice requests',
        HttpStatus.TOO_MANY_REQUESTS,
      );
  }

  async dialLines(request: Request, recordId?: string) {
    if (voiceChannelMode() === 'legacy')
      return { mode: 'legacy' as const, lines: [] };
    const config = getInconnectVoiceConfig();
    if (!config || !this.lines) throw forbidden();
    const actor = resolveVoiceActor(request, config);
    if (
      actor.userWorkspaceId !== config.userWorkspaceId &&
      !(await this.hasFlag(actor, PermissionFlagType.DIAL_INCONNECT_VOICE))
    )
      throw forbidden();
    const lines = await this.lines.eligible(request, 'outbound');
    if (recordId) await this.linkedAuthority(actor, config, recordId);
    return {
      mode: 'channels' as const,
      lines: lines.map(({ id, name, number, channelName, connectionKey }) => ({
        id,
        name,
        number,
        channelName,
        connectionKey,
      })),
    };
  }

  async lookup(request: Request, input: string, after?: string) {
    const config = getInconnectVoiceConfig();
    if (!config) throw forbidden();
    const actor = resolveVoiceActor(request, config);
    await this.throttle(
      { ...config, userWorkspaceId: actor.userWorkspaceId },
      'lookup',
      1,
    );
    const phone = normalizeVoiceDialNumber(input, config);
    const result = await this.directory.lookup(actor, config, phone, after);
    const canCall =
      config.enabled &&
      canDialVoiceNumber(phone, config) &&
      (voiceChannelMode() === 'legacy' ||
        Boolean((await this.dialLines(request)).lines.length));

    return {
      ...result,
      destination: phone.number,
      canCall,
      canCallUnlinked:
        !after &&
        result.candidates.length === 0 &&
        canCall &&
        (await this.hasFlag(actor, PermissionFlagType.DIAL_INCONNECT_VOICE)),
    };
  }

  private async manualAuthority(
    actor: UserWorkspaceAuthContext,
    config: InconnectVoiceConfig,
    input: string,
    recordId: string | null,
  ) {
    const phone = requireVoiceDialNumber(input, config);
    if (
      recordId === null &&
      !(await this.hasFlag(actor, PermissionFlagType.DIAL_INCONNECT_VOICE))
    )
      throw forbidden();

    // A zero visible match has the same outcome whether restricted Leads exist or not.
    // Recheck the authorized exact set in both the reservation and the routing claim.
    const scope = await this.directory.dialCondition(
      actor,
      config,
      phone,
      recordId,
    );
    return { destination: phone.number, scope };
  }

  async issue(
    request: Request,
    recordId: string | null,
    manualInput?: string,
    inboundSessionId?: string,
    lineId?: string,
  ) {
    const multi = voiceChannelMode() === 'channels';
    if (!multi && lineId) throw forbidden();
    const selected = multi ? await this.lines?.outbound(request, lineId) : null;
    const config: InconnectVoiceConfig | null | undefined = multi
      ? selected?.voice
      : getInconnectVoiceConfig();

    if (!config?.enabled)
      throw new ServiceUnavailableException('Outbound Voice is unavailable');

    const actor = resolveVoiceActor(request, config);
    if (
      actor.userWorkspaceId !== config.userWorkspaceId &&
      !(await this.hasFlag(actor, PermissionFlagType.DIAL_INCONNECT_VOICE))
    )
      throw forbidden();
    const credential = getVoiceCredential(request);
    const manual = manualInput !== undefined;
    if (manual)
      await this.throttle(
        { ...config, userWorkspaceId: actor.userWorkspaceId },
        'manual-session',
        10,
      );
    const { destination, scope } = manual
      ? await this.manualAuthority(actor, config, manualInput, recordId)
      : await this.linkedAuthority(actor, config, recordId);
    const inbound = multi ? selected?.reception : getVoiceInboundConfig();
    const useRegisteredDevice = Boolean(
      inboundSessionId &&
      inbound &&
      canReceiveVoice(inbound, actor.userWorkspaceId) &&
      (await this.inboundSessions?.current(
        inbound,
        inboundSessionId,
        actor.workspaceMemberId,
        false,
        ...(inbound.distribution ? ([actor.userWorkspaceId] as const) : []),
      )),
    );
    if (inboundSessionId && !useRegisteredDevice) throw forbidden();
    const browserIdentity =
      inboundSessionId && inbound
        ? getVoiceInboundIdentity(
            inbound,
            inboundSessionId,
            actor.userWorkspaceId,
          )
        : getVoiceIdentity({
            ...config,
            userWorkspaceId: actor.userWorkspaceId,
          });
    const intentId = randomUUID();
    const intentExpiresAt = Date.now() + VOICE_INTENT_TTL_SECONDS * 1_000;
    const intent = {
      intentId,
      recordId,
      ...(config.line ? { lineId: config.line.id } : {}),
      ...(manual ? { manual: true } : {}),
      ...(useRegisteredDevice ||
      actor.userWorkspaceId !== config.userWorkspaceId
        ? { browserIdentity }
        : {}),
      actorMemberId: actor.workspaceMemberId,
      destination,
      expiresAt: intentExpiresAt,
      callerId: config.callerId,
      credential,
    };

    let stage:
      | 'encrypt-intent'
      | 'sign-token'
      | 'store-intent'
      | 'reserve-call' = 'encrypt-intent';
    let reason = 'operation-failed';

    try {
      // Seal only the original credential needed to revalidate this human at the callback.
      const sealed = this.encryption.encryptVersioned(
        plaintextStringSchema.parse(JSON.stringify(intent)),
        { workspaceId: config.workspaceId },
      );
      stage = 'sign-token';
      const token = new Twilio.jwt.AccessToken(
        config.accountSid,
        config.apiKeySid,
        config.apiKeySecret,
        {
          identity: browserIdentity,
          ttl: VOICE_TOKEN_TTL_SECONDS,
        },
      );
      token.addGrant(
        new Twilio.jwt.AccessToken.VoiceGrant({
          outgoingApplicationSid: config.applicationSid,
          incomingAllow: useRegisteredDevice,
        }),
      );
      const jwt = token.toJwt();
      stage = 'store-intent';
      const stored = await this.redis
        .getClient()
        .set(
          getIntentKey(
            { ...config, userWorkspaceId: actor.userWorkspaceId },
            intentId,
          ),
          sealed,
          'EX',
          VOICE_INTENT_TTL_SECONDS,
          'NX',
        );
      if (stored !== 'OK') {
        reason = 'intent-not-stored';
        throw forbidden();
      }

      stage = 'reserve-call';
      const authority = {
        workspaceId: actor.workspace.id,
        actorMemberId: actor.workspaceMemberId,
      };
      const recovery = await this.calls.leaseReconciliation(config, authority);
      if (recovery) await this.provider.reconcile(inbound ?? config, recovery);

      const actorLabel = [actor.user.firstName, actor.user.lastName]
        .filter(Boolean)
        .join(' ')
        .trim();
      if (
        !(await this.calls.reserve(
          config,
          {
            ...authority,
            id: intentId,
            recordId,
            destination,
            expiresAt: intentExpiresAt,
          },
          actorLabel,
          scope,
          ...(inbound?.distribution ? ([true] as const) : []),
        ))
      ) {
        throw new ConflictException(
          'Another Voice call is active or pending confirmation',
        );
      }

      return { token: jwt, intentId, intentExpiresAt, destination };
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      if (stage === 'reserve-call' && error instanceof ForbiddenException)
        throw error;
      if (
        stage === 'store-intent' &&
        error instanceof Error &&
        error.message.startsWith('NOPERM ')
      ) {
        reason = 'redis-acl-denied';
      }

      // Redis errors may contain the key, account identifiers, or connection details.
      this.logger.warn({ event: 'voice-session-unavailable', stage, reason });
      throw new ServiceUnavailableException('Outbound Voice is unavailable');
    }
  }

  private async linkedAuthority(
    actor: UserWorkspaceAuthContext,
    config: InconnectVoiceConfig,
    recordId: string | null,
  ) {
    if (!recordId) throw forbidden();
    const destination = await this.destination.resolve(actor, config, recordId);
    const scope = await this.destination.getRecordCondition(actor, config);
    return { destination, scope };
  }

  async renderTwiml(request: Request & { rawBody?: Buffer }) {
    const hint = this.lines?.webhookHints(request).get('intentId');
    const original =
      hint && this.lines ? await this.lines.existing(hint) : null;
    const config: InconnectVoiceConfig | null =
      original?.voice ??
      (voiceChannelMode() === 'legacy' ? getInconnectVoiceConfig() : null);
    if (!config) throw forbidden();
    let reservation:
      | Parameters<InconnectVoiceCallStore['denyRouting']>[1]
      | undefined;

    try {
      const params = readSignedVoiceWebhook(request, config, config.voiceUrl);
      const signedActorId = (
        config.dialUserWorkspaceIds ?? [config.userWorkspaceId]
      ).find((userWorkspaceId) => {
        const identity = getVoiceIdentity({ ...config, userWorkspaceId });
        return new RegExp(`^client:${identity}(?:_[a-f0-9]{32})?$`).test(
          params.From ?? '',
        );
      });
      if (
        !signedActorId ||
        !isTwilioCallSid(params.CallSid) ||
        !z.string().uuid().safeParse(params.intentId).success
      )
        throw forbidden();

      const inbound =
        original?.reception ?? (config.line ? null : getVoiceInboundConfig());
      const conferenceConfig = inbound && getVoiceConferenceConfig(inbound);
      if (conferenceConfig && this.conference) {
        const replay = await this.conference.replayRoot(
          conferenceConfig,
          params.CallSid,
          signedActorId,
        );
        if (replay) return replay;
      }

      if (
        !config.enabled ||
        Boolean(config.line) !== (voiceChannelMode() === 'channels') ||
        (config.line && !original?.ready)
      )
        throw forbidden();

      // A signed device can consume only the intent for its own UserWorkspace.
      const intentKey = getIntentKey(
        { ...config, userWorkspaceId: signedActorId },
        params.intentId,
      );
      const sealed = await this.redis
        .getClient()
        .eval(consumeIntentScript, 1, intentKey);
      if (typeof sealed !== 'string') throw forbidden();
      const intent = intentSchema.parse(
        JSON.parse(
          this.encryption.decryptVersionedOrThrow(sealed as EncryptedString, {
            workspaceId: config.workspaceId,
          }),
        ),
      );
      if (
        intent.intentId !== params.intentId ||
        intent.lineId !== config.line?.id ||
        params.From !==
          `client:${intent.browserIdentity ?? getVoiceIdentity(config)}` ||
        intent.expiresAt <= Date.now() ||
        intent.callerId !== config.callerId
      )
        throw forbidden();

      reservation = {
        id: intent.intentId,
        workspaceId: config.workspaceId,
        actorMemberId: intent.actorMemberId,
        recordId: intent.recordId,
        destination: intent.destination,
        expiresAt: intent.expiresAt,
      };

      // The standard validator uses only the credential headers for this request shape.
      const auth = await this.accessTokens.validateTokenByRequest({
        headers: intent.credential,
      } as Request);
      const actor = resolveVoiceActor(auth, config);
      if (
        actor.workspaceMemberId !== intent.actorMemberId ||
        actor.userWorkspaceId !== signedActorId ||
        (actor.userWorkspaceId !== config.userWorkspaceId &&
          !(await this.hasFlag(actor, PermissionFlagType.DIAL_INCONNECT_VOICE)))
      )
        throw forbidden();
      const { destination, scope } = intent.manual
        ? await this.manualAuthority(
            actor,
            config,
            intent.destination,
            intent.recordId,
          )
        : await this.linkedAuthority(actor, config, intent.recordId);
      if (destination !== intent.destination || intent.expiresAt <= Date.now())
        throw forbidden();

      const response = new Twilio.twiml.VoiceResponse();
      response
        .dial({
          action: voiceProgressUrl(config, intent.intentId, 'dial'),
          method: 'POST',
          callerId: config.callerId,
          record: 'do-not-record',
          timeLimit: 300,
        })
        .number(
          {
            statusCallback: voiceProgressUrl(config, intent.intentId, 'number'),
            statusCallbackMethod: 'POST',
            statusCallbackEvent: [
              'initiated',
              'ringing',
              'answered',
              'completed',
            ],
          },
          destination,
        );

      const admission =
        destination === config.allowedDestination
          ? this.conference?.admission(
              conferenceConfig,
              intent.intentId,
              'outbound',
              params.CallSid,
              {
                memberId: actor.workspaceMemberId,
                userWorkspaceId: actor.userWorkspaceId,
                sessionId: null,
                name: [actor.user.firstName, actor.user.lastName]
                  .filter(Boolean)
                  .join(' '),
              },
            )
          : null;
      let conferenceXml: string | null = null;
      const claimed = admission
        ? await this.calls.claim(
            config,
            reservation,
            params.CallSid,
            scope,
            async (manager) => {
              if (await admission.initialize(manager))
                conferenceXml = admission.xml;
            },
          )
        : await this.calls.claim(config, reservation, params.CallSid, scope);
      if (!claimed) throw forbidden();

      return conferenceXml ?? response.toString();
    } catch {
      if (reservation) {
        try {
          await this.calls.denyRouting(config, reservation);
        } catch {
          this.logger.warn('Voice routing denial could not be persisted');
        }
      }
      throw forbidden();
    }
  }

  async progressCallback(request: Request & { rawBody?: Buffer }) {
    const id = new URLSearchParams(request.originalUrl.split('?')[1]).get('id');
    const original = id && this.lines ? await this.lines.existing(id) : null;
    const config: InconnectVoiceConfig | null =
      original?.voice ??
      (voiceChannelMode() === 'legacy' ? getInconnectVoiceConfig() : null);
    if (!config) throw forbidden();
    try {
      return await this.provider.callback(request, config);
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      // Failed persistence must remain retryable and must not expose bound SQL parameters.
      throw new ServiceUnavailableException('Voice callback is unavailable');
    }
  }

  private async historyAuthority(request: Request, recordId: string) {
    const config = getInconnectVoiceConfig();
    if (!config) throw forbidden();
    const inbound = getVoiceInboundConfig();
    const member = request.userWorkspaceId;
    const baseHistory =
      member === config.userWorkspaceId ||
      (member && config.historyUserWorkspaceIds.includes(member));
    const eligible =
      member && (baseHistory || (inbound && canReceiveVoice(inbound, member)));
    const actor = resolveVoiceActor(request, {
      ...config,
      dialUserWorkspaceIds: eligible ? [member] : [],
    });
    const scope = await this.destination.authorizeHistory(
      actor,
      config,
      recordId,
    );

    return {
      actor,
      config,
      scope: baseHistory
        ? scope
        : {
            ...scope,
            sql: `((call.direction = 'inbound' AND call."actorMemberId" = :inboundHistoryMember)
              OR ${voiceConferenceParticipation(':inboundHistoryMember')}) AND (${scope.sql})`,
            parameters: {
              ...scope.parameters,
              inboundHistoryMember: actor.workspaceMemberId,
            },
          },
      authority: {
        workspaceId: actor.workspace.id,
        actorMemberId: actor.workspaceMemberId,
      },
    };
  }

  async recordingAuthority(
    request: Request,
    recordId: string,
    download: boolean,
  ) {
    const authority = await this.historyAuthority(request, recordId);
    if (
      download &&
      !(await this.hasFlag(authority.actor, PermissionFlagType.DOWNLOAD_FILE))
    )
      throw forbidden();
    return authority;
  }

  async canDownloadRecording(actor: UserWorkspaceAuthContext) {
    return this.hasFlag(actor, PermissionFlagType.DOWNLOAD_FILE);
  }

  async recordingAdministrator(request: Request, admins: string[]) {
    const config = getInconnectVoiceConfig();
    if (!config) throw forbidden();
    const actor = resolveVoiceActor(request, {
      ...config,
      dialUserWorkspaceIds: admins,
    });
    if (!(await this.hasFlag(actor, PermissionFlagType.SECURITY)))
      throw forbidden();
    return actor;
  }

  async commercialActivityQuery(
    request: Request,
    objectMetadataId: string,
    recordId: string,
  ) {
    const config = getInconnectVoiceConfig();

    if (
      !config ||
      config.workspaceId !== request.workspace?.id ||
      config.objectId !== objectMetadataId
    ) {
      return null;
    }

    const {
      actor,
      config: authorizedConfig,
      scope,
    } = await this.historyAuthority(request, recordId);

    return this.calls.commercialActivityQuery(
      authorizedConfig,
      recordId,
      scope,
      actor.workspaceMemberId,
    );
  }

  async historyAccess(request: Request, recordId: string) {
    const { config } = await this.historyAuthority(request, recordId);
    return { objectMetadataId: config.objectId };
  }

  async history(
    request: Request,
    recordId: string,
    before?: string,
    channelId?: string,
  ) {
    const { actor, config, scope, authority } = await this.historyAuthority(
      request,
      recordId,
    );
    const data = await this.calls.history(
      config,
      recordId,
      scope,
      authority.actorMemberId,
      before,
      channelId,
    );
    if (!data)
      throw new ServiceUnavailableException('Voice history is unavailable');

    const page = data.rows.slice(0, 20);
    const members = page.flatMap(({ actorMemberId, conference }) => [
      actorMemberId,
      ...(conference?.participants.map(({ memberId }) => memberId) ?? []),
      ...(conference?.transfers.flatMap(({ fromMemberId, toMemberId }) => [
        fromMemberId,
        toMemberId,
      ]) ?? []),
    ]);
    const names = await this.destination.historyMemberNames(actor, members);
    const label = (id: string | null) => (id && names.get(id)) || '';

    return {
      ...data,
      rows: page.map(({ actorMemberId, conference, ...row }) => ({
        ...row,
        actorLabel: label(actorMemberId),
        conference: conference && {
          participants: conference.participants.map(
            ({ memberId, ...participant }) => ({
              ...participant,
              name: label(memberId),
            }),
          ),
          transfers: conference.transfers.map(
            ({ fromMemberId, toMemberId, ...transfer }) => ({
              ...transfer,
              from: label(fromMemberId),
              to: label(toMemberId),
            }),
          ),
        },
      })),
      next: data.rows.length > 20 ? data.rows[19].id : null,
    };
  }

  async recents(request: Request, before?: string, channelId?: string) {
    const config = getInconnectVoiceConfig();
    if (!config) throw forbidden();
    const inbound = getVoiceInboundConfig();
    const memberId = request.userWorkspaceId;
    const canReadOutbound = Boolean(
      memberId &&
      (config.dialUserWorkspaceIds ?? [config.userWorkspaceId]).includes(
        memberId,
      ),
    );
    const canReadInbound = Boolean(
      inbound && canReceiveVoice(inbound, memberId),
    );
    const actor = resolveVoiceActor(request, {
      ...config,
      dialUserWorkspaceIds:
        memberId && (canReadOutbound || canReadInbound) ? [memberId] : [],
    });
    const unlinked = await this.hasFlag(
      actor,
      PermissionFlagType.READ_UNLINKED_INCONNECT_VOICE_HISTORY,
    );
    const v3Participation = voiceConferenceParticipation(
      ':voiceV3RecentMember',
    );
    const outboundRecentScope = canReadOutbound ? 'TRUE' : v3Participation;
    const conditions =
      (canReadOutbound || canReadInbound) && unlinked
        ? [
            `(call.direction = 'outbound' AND call."recordId" IS NULL AND call."objectMetadataId" IS NULL
              AND (${outboundRecentScope}))`,
          ]
        : [];
    let name = 'NULL::text';
    let parameters: Record<string, unknown> = {
      voiceV3RecentMember: actor.workspaceMemberId,
    };
    try {
      const phone = normalizeVoiceDialNumber(config.allowedDestination, config);
      const lead = await this.directory.query(actor, config, phone);
      if (lead) {
        lead.query.andWhere(`${lead.id} = call."recordId"`);
        conditions.push(`(call.direction = 'outbound' AND call."objectMetadataId" = :voiceObjectId AND call.destination = :voiceRecentDestination
        AND (${outboundRecentScope}) AND EXISTS (${lead.query.clone().select('1').getQuery()}))`);
        name = `CASE WHEN call."recordId" IS NOT NULL THEN (${lead.query.select(lead.name).getQuery()}) END`;
        parameters = {
          ...parameters,
          ...lead.query.getParameters(),
          voiceObjectId: config.objectId,
          voiceRecentDestination: phone.number,
        };
      }
    } catch (error) {
      if (!(error instanceof ForbiddenException) || !unlinked) throw error;
    }

    if (inbound && canReadInbound) {
      if (inbound.distribution && unlinked) {
        conditions.push(`(call.direction = 'inbound' AND call."recordId" IS NULL AND call."objectMetadataId" IS NULL
          AND call."callerId" = :inboundUnlinkedSource AND call.destination = :inboundUnlinkedReceiver)`);
        parameters = {
          ...parameters,
          inboundUnlinkedSource: inbound.source,
          inboundUnlinkedReceiver: inbound.receiver,
        };
      }
      try {
        const phone = normalizeVoiceDialNumber(inbound.source, inbound);
        const lead = await this.directory.query(actor, inbound, phone);
        lead.query.andWhere(`${lead.id} = call."recordId"`);
        const ownParams = lead.query.getParameters();
        const namespace = (sql: string) =>
          sql.replace(
            /(?<!:):(\.\.\.)?([A-Za-z_][A-Za-z0-9_]*)/g,
            (original: string, spread: string | undefined, key: string) =>
              Object.prototype.hasOwnProperty.call(ownParams, key)
                ? `:${spread ?? ''}inbound_${key}`
                : original,
          );
        conditions.push(`(call.direction = 'inbound' AND call."objectMetadataId" = :inboundObject
          AND call."callerId" = :inboundSource AND call.destination = :inboundReceiver
          AND EXISTS (${namespace(lead.query.clone().select('1').getQuery())}))`);
        name = `CASE WHEN call.direction = 'inbound' THEN (${namespace(lead.query.select(lead.name).getQuery())}) ELSE ${name} END`;
        parameters = {
          ...parameters,
          ...Object.fromEntries(
            Object.entries(ownParams).map(([key, value]) => [
              `inbound_${key}`,
              value,
            ]),
          ),
          inboundObject: inbound.objectId,
          inboundSource: phone.number,
          inboundReceiver: inbound.receiver,
        };
      } catch (error) {
        if (!(error instanceof ForbiddenException) || !conditions.length)
          throw error;
      }
    }

    const recents = await this.calls.recents(
      {
        workspaceId: actor.workspace.id,
        actorMemberId: actor.workspaceMemberId,
      },
      { sql: `(${conditions.join(' OR ') || 'FALSE'})`, parameters },
      name,
      before,
      channelId,
    );
    return canReadOutbound
      ? recents
      : {
          ...recents,
          rows: recents.rows.map((row) => ({ ...row, canRedial: false })),
        };
  }

  async callStatus(
    request: Request,
    recordId: string | null,
    callId: string,
    action?: 'cancel' | 'reconcile',
    manual = false,
  ) {
    const legacy =
      getInconnectVoiceConfig()?.userWorkspaceId === request.userWorkspaceId;
    const getAuthority = () =>
      recordId === null
        ? this.unlinkedProgressAuthority(request)
        : manual || !legacy
          ? this.linkedProgressAuthority(request, recordId)
          : this.historyAuthority(request, recordId);
    const getScopedAuthority = async () => {
      const resolved = await getAuthority();

      return {
        ...resolved,
        scope: withVoiceHistoryChannelScope(
          resolved.scope,
          resolved.authority.actorMemberId,
        ),
      };
    };
    const { config, scope, authority } = await getScopedAuthority();
    const read = (condition: typeof scope) =>
      this.calls.callStatus(
        config,
        recordId,
        condition,
        callId,
        authority.actorMemberId,
      );
    const current = await read(scope);
    if (!current) throw forbidden();
    if (!action) return { ...current, observedAt: Date.now() };

    if (action === 'cancel' || current.status === 'reserved') {
      await this.calls.cancelReservation(
        authority,
        callId,
        action !== 'cancel',
        scope,
      );
    } else {
      const original = this.lines
        ? await this.lines.existing(callId, 'id', authority.workspaceId)
        : null;
      const providerConfig =
        original?.reception ?? original?.voice ?? (this.lines ? null : config);
      if (!providerConfig) throw forbidden();
      const target = await this.calls.leaseReconciliation(
        providerConfig,
        authority,
        callId,
        { ...scope, sql: `call.direction = 'outbound' AND (${scope.sql})` },
      );
      if (target) await this.provider.reconcile(providerConfig, target);
    }

    const refreshed = await getScopedAuthority();
    const updated = await read(refreshed.scope);
    if (!updated) throw forbidden();
    return { ...updated, observedAt: Date.now() };
  }

  private async linkedProgressAuthority(request: Request, recordId: string) {
    const config = getInconnectVoiceConfig();
    if (!config) throw forbidden();
    const actor = resolveVoiceActor(request, config);
    const phone = normalizeVoiceDialNumber(config.allowedDestination, config);
    const scope = await this.directory.dialCondition(
      actor,
      config,
      phone,
      recordId,
    );
    return {
      config,
      scope: {
        sql: `call.direction = 'outbound' AND call."objectMetadataId" = :voiceProgressObject AND call."recordId" = :voiceProgressRecord
          AND call.destination = :voiceProgressDestination AND (${scope.sql})`,
        parameters: {
          ...scope.parameters,
          voiceProgressObject: config.objectId,
          voiceProgressRecord: recordId,
          voiceProgressDestination: phone.number,
        },
      },
      authority: {
        workspaceId: actor.workspace.id,
        actorMemberId: actor.workspaceMemberId,
      },
    };
  }

  private async unlinkedProgressAuthority(request: Request) {
    const config = getInconnectVoiceConfig();
    if (!config) throw forbidden();
    const actor = resolveVoiceActor(request, config);
    if (!(await this.hasFlag(actor, PermissionFlagType.DIAL_INCONNECT_VOICE)))
      throw forbidden();

    return {
      config,
      scope: {
        sql: `call.direction = 'outbound' AND call."objectMetadataId" IS NULL AND call."recordId" IS NULL
          AND call."expiresAt" > clock_timestamp() - interval '8 minutes'`,
        parameters: {},
      },
      authority: {
        workspaceId: actor.workspace.id,
        actorMemberId: actor.workspaceMemberId,
      },
    };
  }
}
