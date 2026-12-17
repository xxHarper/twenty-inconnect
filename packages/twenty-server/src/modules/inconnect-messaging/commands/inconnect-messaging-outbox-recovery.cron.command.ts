import { Command, CommandRunner, Option } from 'nest-commander';

import { InjectMessageQueue } from 'src/engine/core-modules/message-queue/decorators/message-queue.decorator';
import { MessageQueue } from 'src/engine/core-modules/message-queue/message-queue.constants';
import { MessageQueueService } from 'src/engine/core-modules/message-queue/services/message-queue.service';
import {
  MESSAGING_PERIODIC_COST_JOB,
  readMessagingCostSchedule,
} from 'src/modules/inconnect-messaging/accounting/messaging-cost-schedule';
import {
  INCONNECT_MESSAGING_OUTBOX_RECOVERY_CRON_PATTERN,
  InconnectMessagingOutboxRecoveryCronJob,
} from 'src/modules/inconnect-messaging/jobs/inconnect-messaging-outbox-recovery.cron.job';

@Command({
  name: 'cron:inconnect-messaging:outbox-recovery',
  description: 'Publishes durable INCONNECT Messaging realtime hints',
})
export class InconnectMessagingOutboxRecoveryCronCommand extends CommandRunner {
  constructor(
    @InjectMessageQueue(MessageQueue.cronQueue)
    private readonly messageQueueService: MessageQueueService,
  ) {
    super();
  }

  @Option({
    flags: '--remove-financial-periodic',
    description:
      'Remove the periodic cost scheduler while preserving Messaging recovery',
  })
  parseRemoveFinancialPeriodic(): true {
    return true;
  }

  async run(
    _args: string[] = [],
    options: { removeFinancialPeriodic?: boolean } = {},
  ): Promise<void> {
    if (options.removeFinancialPeriodic) {
      await this.messageQueueService.removeCron({
        jobName: MESSAGING_PERIODIC_COST_JOB,
      });
      return;
    }

    await this.messageQueueService.addCron<undefined>({
      jobName: InconnectMessagingOutboxRecoveryCronJob.name,
      data: undefined,
      options: {
        repeat: {
          pattern: INCONNECT_MESSAGING_OUTBOX_RECOVERY_CRON_PATTERN,
        },
      },
    });
    const { pattern } = readMessagingCostSchedule();

    await this.messageQueueService.addCron<undefined>({
      jobName: MESSAGING_PERIODIC_COST_JOB,
      data: undefined,
      options: { repeat: { pattern, tz: 'UTC' } },
    });
  }
}
