import { Field, ObjectType } from '@nestjs/graphql';

import { IsIn, IsNotEmpty } from 'class-validator';

import { WidgetConfigurationType } from 'src/engine/metadata-modules/page-layout-widget/enums/widget-configuration-type.type';
import { type CommercialActivityConfiguration } from 'twenty-shared/types';

@ObjectType('CommercialActivityConfiguration')
export class CommercialActivityConfigurationDTO implements CommercialActivityConfiguration {
  @Field(() => WidgetConfigurationType)
  @IsIn([WidgetConfigurationType.COMMERCIAL_ACTIVITY])
  @IsNotEmpty()
  configurationType: WidgetConfigurationType.COMMERCIAL_ACTIVITY;
}
