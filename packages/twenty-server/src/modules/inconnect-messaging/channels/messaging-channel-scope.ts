import { type EntityManager } from 'typeorm';

import { communicationChannelMemberEligibility } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-authorization.service';

export const messagingConnectionTable =
  'core."inconnectMessagingProviderConnection"';
export const messagingChannelActivationTable =
  'core."inconnectMessagingChannelActivation"';

export const messagingChannelsActivated = (workspace: string) => `EXISTS (
  SELECT 1 FROM ${messagingChannelActivationTable} activation
  WHERE activation."workspaceId" = ${workspace}
)`;

export const messagingSenderReady = (direction: 'inbound' | 'outbound') => `
  sender."channelActive" AND sender."channelVerified"
  AND sender."${direction === 'inbound' ? 'channelInbound' : 'channelOutbound'}"
  AND sender."lifecycleStatus" = 'ENABLED'
  AND (sender."encryptedCredentials" IS NOT NULL OR sender.provider = 'META')
`;

export const messagingChannelJoin = `core."inconnectCommunicationChannel" channel
  ON channel."id" = sender."communicationChannelId"
  AND channel."workspaceId" = sender."workspaceId"`;

export const messagingChannelScope = ({
  workspace,
  connection,
  member,
  operation,
}: {
  workspace: string;
  connection: string;
  member?: string;
  operation: 'read' | 'inbound' | 'outbound';
}) => {
  const activated = messagingChannelsActivated(workspace);
  const legacy = `NOT ${activated} AND (sender."communicationChannelId" IS NULL OR sender."channelLegacyEligible")`;
  const legacyTransport =
    operation === 'read' ? '' : `AND sender."lifecycleStatus" = 'ENABLED'`;
  const managedTransport =
    operation === 'read' ? '' : `AND ${messagingSenderReady(operation)}`;
  const eligibility =
    member === undefined
      ? ''
      : `AND ${communicationChannelMemberEligibility(member)}`;

  return `EXISTS (
    SELECT 1 FROM ${messagingConnectionTable} sender LEFT JOIN ${messagingChannelJoin}
    WHERE sender.id = ${connection} AND sender."workspaceId" = ${workspace}
      AND ((${legacy} ${legacyTransport})
        OR (${activated} AND channel."isActive" ${managedTransport} ${eligibility}))
  )`;
};

export const readMessagingChannelsActivated = async (
  manager: EntityManager,
  workspaceId: string,
) => {
  const [row] = await manager.query<{ activated: boolean }[]>(
    `SELECT ${messagingChannelsActivated('$1::uuid')} AS activated`,
    [workspaceId],
  );

  return row.activated;
};

export const lockMessagingChannelSettings = (
  manager: EntityManager,
  workspaceId: string,
  exclusive = false,
) =>
  manager.query(
    exclusive
      ? 'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))'
      : 'SELECT pg_advisory_xact_lock_shared(hashtextextended($1, 0))',
    [`inconnect-messaging-channel-settings:${workspaceId}`],
  );

export const canUseMessagingConnection = async (
  manager: EntityManager,
  workspaceId: string,
  connectionId: string,
  operation: 'inbound' | 'outbound',
) => {
  const [row] = await manager.query<{ allowed: boolean }[]>(
    `SELECT ${messagingChannelScope({
      workspace: '$1::uuid',
      connection: '$2::uuid',
      operation,
    })} AS allowed`,
    [workspaceId, connectionId],
  );

  return row?.allowed === true;
};

// All participating configuration writers acquire the existing Attention gate
// before locking the provider connection. CRM configuration can be absent.
export const lockMessagingSenderConfiguration = async (
  manager: EntityManager,
  workspaceId: string,
) => {
  await manager.query(
    `SELECT "workspaceId" FROM core."inconnectMessagingConfiguration"
     WHERE "workspaceId" = $1::uuid FOR UPDATE`,
    [workspaceId],
  );
};
