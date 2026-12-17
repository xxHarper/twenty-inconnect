import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  UseGuards,
} from '@nestjs/common';
import { Args, Mutation, Query } from '@nestjs/graphql';

import { QueryFailedError } from 'typeorm';
import { z } from 'zod';

import { MetadataResolver } from 'src/engine/api/graphql/graphql-config/decorators/metadata-resolver.decorator';
import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';
import { getWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { CustomPermissionGuard } from 'src/engine/guards/custom-permission.guard';
import { UserAuthGuard } from 'src/engine/guards/user-auth.guard';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';
import { MessagingAccountingCatalogService } from 'src/modules/inconnect-messaging/accounting/messaging-accounting-catalog.service';
import { MessagingCostEstimationService } from 'src/modules/inconnect-messaging/accounting/messaging-cost-estimation.service';
import { MessagingCostQueryService } from 'src/modules/inconnect-messaging/accounting/messaging-cost-query.service';
import { MessagingCostRequestService } from 'src/modules/inconnect-messaging/accounting/messaging-cost-request.service';
import {
  InconnectMessagingCostDashboardInput,
  InconnectMessagingCostRefresh,
  InconnectMessagingCostReport,
  InconnectMessagingCostUpdateRequest,
  InconnectMessagingMessageCost,
} from 'src/modules/inconnect-messaging/accounting/messaging-financial.dto';
import {
  InconnectMessagingFinancialConnectionPage,
  InconnectMessagingPublishTariffInput,
  InconnectMessagingTariffPage,
  type InconnectMessagingTariffVersion,
} from 'src/modules/inconnect-messaging/accounting/messaging-tariff.dto';

const getFinancialActor = () => {
  const actor = getWorkspaceAuthContext();

  if (actor.type !== 'user' || actor.application !== undefined) {
    throw new ForbiddenException();
  }

  return actor;
};

const financialMutation = async <T>(operation: () => Promise<T>) => {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof HttpException) throw error;
    if (error instanceof z.ZodError)
      throw new BadRequestException('Invalid financial input');
    if (
      error instanceof QueryFailedError &&
      ['23505', 'P0001'].includes(error.driverError?.code)
    ) {
      throw new ConflictException(
        'Financial version conflicts with existing data',
      );
    }
    throw new InternalServerErrorException(
      'Financial operation could not be completed',
    );
  }
};

@MetadataResolver()
@UseGuards(WorkspaceAuthGuard, UserAuthGuard, CustomPermissionGuard)
export class InconnectMessagingFinancialResolver {
  constructor(
    private readonly costs: MessagingCostQueryService,
    private readonly estimation: MessagingCostEstimationService,
    private readonly catalog: MessagingAccountingCatalogService,
    private readonly requests: MessagingCostRequestService,
  ) {}

  @Query(() => InconnectMessagingMessageCost, { nullable: true })
  inconnectMessagingMessageCost(
    @Args('messageId', { type: () => UUIDScalarType }) messageId: string,
  ) {
    return this.costs.findForMessage<InconnectMessagingMessageCost>(
      getFinancialActor(),
      messageId,
    );
  }

  @Query(() => [InconnectMessagingMessageCost], { nullable: true })
  inconnectMessagingConversationMessageCosts(
    @Args('conversationId', { type: () => UUIDScalarType })
    conversationId: string,
    @Args('messageIds', { type: () => [UUIDScalarType] }) messageIds: string[],
  ) {
    if (messageIds.length < 1 || messageIds.length > 50) {
      throw new BadRequestException('Select between 1 and 50 messages');
    }

    return this.costs.findForConversationMessages<InconnectMessagingMessageCost>(
      getFinancialActor(),
      conversationId,
      messageIds,
    );
  }

  @Query(() => InconnectMessagingCostReport, { nullable: true })
  inconnectMessagingConversationCosts(
    @Args('conversationId', { type: () => UUIDScalarType })
    conversationId: string,
  ) {
    return this.costs.summarize<InconnectMessagingCostReport>(
      getFinancialActor(),
      { conversationId },
    );
  }

  @Query(() => InconnectMessagingCostReport, { nullable: true })
  inconnectMessagingCostDashboard(
    @Args('filters', { type: () => InconnectMessagingCostDashboardInput })
    filters: InconnectMessagingCostDashboardInput,
  ) {
    return this.costs.dashboard<InconnectMessagingCostReport>(
      getFinancialActor(),
      filters,
    );
  }

  @Mutation(() => InconnectMessagingCostUpdateRequest)
  requestInconnectMessagingCostUpdate(
    @Args('filters', { type: () => InconnectMessagingCostDashboardInput })
    filters: InconnectMessagingCostDashboardInput,
  ) {
    return financialMutation(() =>
      this.requests.request(getFinancialActor(), filters),
    );
  }

  @Query(() => InconnectMessagingFinancialConnectionPage)
  inconnectMessagingFinancialConnections(
    @Args('after', { type: () => UUIDScalarType, nullable: true })
    after?: string,
  ) {
    return this.catalog.listConnections(
      getFinancialActor(),
      after ?? undefined,
    );
  }

  @Query(() => InconnectMessagingTariffPage)
  inconnectMessagingTariffVersions(
    @Args('providerConnectionId', { type: () => UUIDScalarType })
    providerConnectionId: string,
    @Args('after', { type: () => UUIDScalarType, nullable: true })
    after?: string,
  ) {
    return this.catalog.listTariffs<InconnectMessagingTariffVersion>(
      getFinancialActor(),
      providerConnectionId,
      after ?? undefined,
    );
  }

  @Mutation(() => UUIDScalarType)
  async publishInconnectMessagingTariff(
    @Args('providerConnectionId', { type: () => UUIDScalarType })
    providerConnectionId: string,
    @Args('tariff', { type: () => InconnectMessagingPublishTariffInput })
    tariff: InconnectMessagingPublishTariffInput,
  ) {
    const { id } = await financialMutation(() =>
      this.catalog.publishRate(getFinancialActor(), providerConnectionId, {
        ...tariff,
        effectiveUntil: tariff.effectiveUntil ?? null,
        supersedesId: tariff.supersedesId ?? undefined,
      }),
    );

    return id;
  }

  @Mutation(() => Boolean)
  async refreshInconnectMessagingMessageCosts(
    @Args('messageId', { type: () => UUIDScalarType }) messageId: string,
  ) {
    await financialMutation(() =>
      this.estimation.refreshEstimates(getFinancialActor(), messageId),
    );

    return true;
  }

  @Mutation(() => InconnectMessagingCostRefresh)
  refreshInconnectMessagingConversationCosts(
    @Args('conversationId', { type: () => UUIDScalarType })
    conversationId: string,
    @Args('after', { type: () => UUIDScalarType, nullable: true })
    after?: string,
  ) {
    return financialMutation(() =>
      this.estimation.refreshConversationEstimates(
        getFinancialActor(),
        conversationId,
        after ?? undefined,
      ),
    );
  }
}
