import { Field, InputType, Int, ObjectType } from '@nestjs/graphql';

import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';

@ObjectType()
export class InconnectMessagingCostComponent {
  @Field(() => String) component: string;
  @Field(() => String) classification: string;
  @Field(() => String) status: string;
  @Field(() => String, { nullable: true }) amount: string | null;
  @Field(() => String, { nullable: true }) currency: string | null;
  @Field(() => String, { nullable: true }) category: string | null;
}

@ObjectType()
export class InconnectMessagingCostReconciliation {
  @Field(() => String) component: string;
  @Field(() => String) state: string;
  @Field(() => String, { nullable: true }) amount: string | null;
  @Field(() => String, { nullable: true }) currency: string | null;
  @Field(() => Boolean) certifiedCoverage: boolean;
}

@ObjectType()
export class InconnectMessagingMessageCost {
  @Field(() => UUIDScalarType) messageId: string;
  @Field(() => String) transport: string;
  @Field(() => [InconnectMessagingCostComponent])
  estimates: InconnectMessagingCostComponent[];
  @Field(() => [InconnectMessagingCostReconciliation])
  reconciliation: InconnectMessagingCostReconciliation[];
}

@ObjectType()
export class InconnectMessagingMoneySubtotal {
  @Field(() => String) component: string;
  @Field(() => String) currency: string;
  @Field(() => String) amount: string;
  @Field(() => String) components: string;
  @Field(() => Boolean, { nullable: true }) reconciled: boolean | null;
}

@ObjectType()
export class InconnectMessagingCategorySubtotal {
  @Field(() => String, { nullable: true }) category: string | null;
  @Field(() => String) component: string;
  @Field(() => String, { nullable: true }) currency: string | null;
  @Field(() => String, { nullable: true }) amount: string | null;
  @Field(() => String) components: string;
}

@ObjectType()
export class InconnectMessagingDailyCost {
  @Field(() => String) day: string;
  @Field(() => String) messageCount: string;
  @Field(() => String, { nullable: true }) freeMessageCount: string | null;
  @Field(() => String, { nullable: true }) billableMessageCount: string | null;
  @Field(() => String) estimatedMessageCount: string;
}

@ObjectType()
export class InconnectMessagingDailyEstimate {
  @Field(() => String) day: string;
  @Field(() => String) currency: string;
  @Field(() => String) component: string;
  @Field(() => String) amount: string;
}

@ObjectType()
export class InconnectMessagingFinancialFilterOption {
  @Field(() => UUIDScalarType) id: string;
  @Field(() => String) label: string;
}

@ObjectType()
export class InconnectMessagingCostReport {
  @Field(() => String, { nullable: true }) nextScheduledCostAt?: string | null;
  @Field(() => String, { nullable: true }) lastCostUpdateAt?: string | null;
  @Field(() => String, { nullable: true }) pendingCostMessageCount?:
    | string
    | null;
  @Field(() => String, { nullable: true }) costRequestState?: string | null;
  @Field(() => Boolean, { nullable: true }) canRequestCostUpdate?:
    | boolean
    | null;
  @Field(() => String) messageCount: string;
  @Field(() => String, { nullable: true }) freeMessageCount: string | null;
  @Field(() => String, { nullable: true }) billableMessageCount: string | null;
  @Field(() => String) pricingEvidenceMessageCount: string;
  @Field(() => Boolean) pricingClassificationAvailable: boolean;
  @Field(() => String, { nullable: true })
  unclassifiedPricingMessageCount: string | null;
  @Field(() => String) noEvidenceMessageCount: string;
  @Field(() => String) unratedMessageCount: string;
  @Field(() => String, { nullable: true }) contradictoryMessageCount:
    | string
    | null;
  @Field(() => String) evaluatedMessageCount: string;
  @Field(() => String) needsEstimationCount: string;
  @Field(() => String) unestimatedMessageCount: string;
  @Field(() => String) estimatedMessageCount: string;
  @Field(() => String) fullyObservedMessageCount: string;
  @Field(() => String) reconciliationConflictCount: string;
  @Field(() => Boolean) estimatedCoverageComplete: boolean;
  @Field(() => Boolean) observedCoverageComplete: boolean;
  @Field(() => [InconnectMessagingFinancialFilterOption])
  senders: InconnectMessagingFinancialFilterOption[];
  @Field(() => [InconnectMessagingFinancialFilterOption])
  channels: InconnectMessagingFinancialFilterOption[];
  @Field(() => [InconnectMessagingMoneySubtotal])
  estimatedByCurrency: InconnectMessagingMoneySubtotal[];
  @Field(() => [InconnectMessagingMoneySubtotal])
  observedByCurrency: InconnectMessagingMoneySubtotal[];
  @Field(() => [InconnectMessagingCategorySubtotal])
  byCategory: InconnectMessagingCategorySubtotal[];
  @Field(() => [InconnectMessagingDailyCost])
  periods: InconnectMessagingDailyCost[];
  @Field(() => [InconnectMessagingDailyEstimate])
  dailyEstimated: InconnectMessagingDailyEstimate[];
}

@ObjectType()
export class InconnectMessagingCostUpdateRequest {
  @Field(() => Int) queued: number;
  @Field(() => Int) alreadyRequested: number;
}

@InputType()
export class InconnectMessagingFinancialRecordInput {
  @Field(() => UUIDScalarType) objectMetadataId: string;
  @Field(() => UUIDScalarType) recordId: string;
}

@InputType()
export class InconnectMessagingCostDashboardInput {
  @Field(() => String) from: string;
  @Field(() => String) until: string;
  @Field(() => String, { nullable: true }) timeZone?: string;
  @Field(() => String, { nullable: true }) transport?: string;
  @Field(() => UUIDScalarType, { nullable: true })
  communicationChannelId?: string;
  @Field(() => UUIDScalarType, { nullable: true })
  providerConnectionId?: string;
  @Field(() => String, { nullable: true }) category?: string;
  @Field(() => InconnectMessagingFinancialRecordInput, { nullable: true })
  linkedRecord?: InconnectMessagingFinancialRecordInput;
}

@ObjectType()
export class InconnectMessagingCostRefresh {
  @Field(() => Int) updated: number;
  @Field(() => Int) failed: number;
  @Field(() => Boolean) hasMore: boolean;
  @Field(() => UUIDScalarType, { nullable: true }) nextCursor: string | null;
}
