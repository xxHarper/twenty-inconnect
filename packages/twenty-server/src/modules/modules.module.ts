import { Module } from '@nestjs/common';

import { CommunicationChannelModule } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel.module';
import { CalendarModule } from 'src/modules/calendar/calendar.module';
import { ConnectedAccountModule } from 'src/modules/connected-account/connected-account.module';
import { CommercialActivityModule } from 'src/modules/inconnect-commercial-activity/commercial-activity.module';
import { LeadCaptureModule } from 'src/modules/inconnect-lead-capture/lead-capture.module';
import { InconnectMessagingModule } from 'src/modules/inconnect-messaging/inconnect-messaging.module';
import { InconnectVoiceModule } from 'src/modules/inconnect-voice/inconnect-voice.module';
import { MessagingModule } from 'src/modules/messaging/messaging.module';
import { OnboardingInviteSuggestionsModule } from 'src/modules/onboarding-invite-suggestions/onboarding-invite-suggestions.module';
import { WorkflowModule } from 'src/modules/workflow/workflow.module';
import { WorkspaceMemberModule } from 'src/modules/workspace-member/workspace-member.module';

@Module({
  imports: [
    MessagingModule,
    InconnectMessagingModule,
    LeadCaptureModule,
    InconnectVoiceModule,
    CommercialActivityModule,
    CommunicationChannelModule,
    CalendarModule,
    ConnectedAccountModule,
    OnboardingInviteSuggestionsModule,
    WorkflowModule,
    WorkspaceMemberModule,
  ],
  providers: [],
  exports: [],
})
export class ModulesModule {}
