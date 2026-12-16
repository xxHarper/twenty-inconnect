import { Field, InputType, ObjectType } from '@nestjs/graphql';

import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';

@ObjectType()
@InputType('InconnectMessagingTariffScopeInput')
export class InconnectMessagingTariffScope {
  @Field(() => String) market: string;
  @Field(() => String) category: string;
  @Field(() => String) pricingModel: string;
  @Field(() => String) pricingType: string;
  @Field(() => String) volumeTier: string;
  @Field(() => String) contract: string;
  @Field(() => String) direction: string;
  @Field(() => String) currency: string;
}

@ObjectType()
@InputType('InconnectMessagingTariffSourceInput')
export class InconnectMessagingTariffSource {
  @Field(() => String) kind: string;
  @Field(() => String) reference: string;
  @Field(() => String) item: string;
  @Field(() => String) observedAt: string;
}

@InputType()
export class InconnectMessagingPublishTariffInput {
  @Field(() => String) component: string;
  @Field(() => String) version: string;
  @Field(() => String) amount: string;
  @Field(() => String) effectiveFrom: string;
  @Field(() => String, { nullable: true }) effectiveUntil: string | null;
  @Field(() => UUIDScalarType, { nullable: true }) supersedesId?: string;
  @Field(() => InconnectMessagingTariffScope)
  scope: InconnectMessagingTariffScope;
  @Field(() => InconnectMessagingTariffSource)
  source: InconnectMessagingTariffSource;
}

@ObjectType()
export class InconnectMessagingTariffVersion {
  @Field(() => UUIDScalarType) id: string;
  @Field(() => String) component: string;
  @Field(() => String) version: string;
  @Field(() => String) amount: string;
  @Field(() => String) effectiveFrom: string;
  @Field(() => String, { nullable: true }) effectiveUntil: string | null;
  @Field(() => Boolean) superseded: boolean;
  @Field(() => UUIDScalarType, { nullable: true }) supersedesId: string | null;
  @Field(() => InconnectMessagingTariffScope)
  scope: InconnectMessagingTariffScope;
  @Field(() => InconnectMessagingTariffSource)
  source: InconnectMessagingTariffSource;
}

@ObjectType()
export class InconnectMessagingTariffPage {
  @Field(() => [InconnectMessagingTariffVersion])
  nodes: InconnectMessagingTariffVersion[];
  @Field(() => UUIDScalarType, { nullable: true }) nextCursor: string | null;
}

@ObjectType()
export class InconnectMessagingFinancialConnection {
  @Field(() => UUIDScalarType) id: string;
  @Field(() => String) displayName: string;
  @Field(() => String) provider: string;
}

@ObjectType()
export class InconnectMessagingFinancialConnectionPage {
  @Field(() => [InconnectMessagingFinancialConnection])
  nodes: InconnectMessagingFinancialConnection[];
  @Field(() => UUIDScalarType, { nullable: true }) nextCursor: string | null;
}
