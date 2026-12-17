import { Process } from 'src/engine/core-modules/message-queue/decorators/process.decorator';
import { Processor } from 'src/engine/core-modules/message-queue/decorators/processor.decorator';
import { MessageQueue } from 'src/engine/core-modules/message-queue/message-queue.constants';
import { MessagingAutomaticCostService } from 'src/modules/inconnect-messaging/accounting/messaging-automatic-cost.service';
import { InconnectMessagingOutboxService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-outbox.service';

export const INCONNECT_MESSAGING_OUTBOX_RECOVERY_CRON_PATTERN = '* * * * *';

@Processor(MessageQueue.cronQueue)
export class InconnectMessagingOutboxRecoveryCronJob {
  constructor(
    private readonly outboxService: InconnectMessagingOutboxService,
    private readonly automaticCosts: MessagingAutomaticCostService,
  ) {}

  @Process(InconnectMessagingOutboxRecoveryCronJob.name)
  async handle(): Promise<void> {
    // Start both recoveries even if one of their transports or queries fails.
    const [publication] = await Promise.allSettled([
      this.outboxService.recoverPublishableEvents(),
      this.automaticCosts.requestRecovery(),
    ]);

    if (publication.status === 'rejected') throw publication.reason;
  }
}
