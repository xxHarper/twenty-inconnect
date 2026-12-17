import { Process } from 'src/engine/core-modules/message-queue/decorators/process.decorator';
import { Processor } from 'src/engine/core-modules/message-queue/decorators/processor.decorator';
import { MessageQueue } from 'src/engine/core-modules/message-queue/message-queue.constants';
import {
  MESSAGING_AUTOMATIC_COST_JOB,
  MessagingAutomaticCostService,
} from 'src/modules/inconnect-messaging/accounting/messaging-automatic-cost.service';
import { MESSAGING_PERIODIC_COST_JOB } from 'src/modules/inconnect-messaging/accounting/messaging-cost-schedule';

@Processor(MessageQueue.cronQueue)
export class MessagingAutomaticCostJob {
  constructor(private readonly automaticCosts: MessagingAutomaticCostService) {}

  @Process(MESSAGING_AUTOMATIC_COST_JOB)
  async handle(): Promise<void> {
    await this.automaticCosts.recoverDueCosts();
  }

  @Process(MESSAGING_PERIODIC_COST_JOB)
  async handlePeriodic(): Promise<void> {
    await this.automaticCosts.processPeriodicCosts();
  }
}
