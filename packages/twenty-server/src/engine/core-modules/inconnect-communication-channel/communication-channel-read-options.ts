import { type ObjectLiteral, type SelectQueryBuilder } from 'typeorm';

export type CommunicationChannelReadOption = { id: string; name: string };

// The source must project communicationChannelId from its authorized rows.
export const readCommunicationChannelOptions = (
  source: SelectQueryBuilder<ObjectLiteral>,
  workspaceId: string,
) =>
  source.connection
    .createQueryBuilder()
    .addCommonTableExpression(source, 'readable_activity')
    .from('core.inconnectCommunicationChannel', 'channel')
    .select('channel.id', 'id')
    .addSelect('channel.name', 'name')
    .where('channel."workspaceId" = :readOptionsWorkspaceId', {
      readOptionsWorkspaceId: workspaceId,
    })
    .andWhere('channel."isActive"')
    .andWhere(`EXISTS (
      SELECT 1 FROM readable_activity activity
      WHERE activity."communicationChannelId" = channel.id
    )`)
    .orderBy('channel.name', 'ASC')
    .addOrderBy('channel.id', 'ASC')
    .getRawMany<CommunicationChannelReadOption>();
