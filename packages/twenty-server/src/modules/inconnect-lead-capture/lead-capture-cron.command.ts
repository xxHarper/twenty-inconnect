import { Command, CommandRunner } from 'nest-commander';

import { InjectMessageQueue } from 'src/engine/core-modules/message-queue/decorators/message-queue.decorator';
import { MessageQueue } from 'src/engine/core-modules/message-queue/message-queue.constants';
import { MessageQueueService } from 'src/engine/core-modules/message-queue/services/message-queue.service';

import { LeadCaptureWorker } from './lead-capture-worker';

@Command({
  name: 'cron:inconnect-lead-capture',
  description: 'Register the Lead Capture recovery and processing job',
})
export class LeadCaptureCronCommand extends CommandRunner {
  constructor(
    @InjectMessageQueue(MessageQueue.leadCaptureQueue)
    private readonly queue: MessageQueueService,
  ) {
    super();
  }

  async run() {
    await this.queue.addCron<undefined>({
      jobName: LeadCaptureWorker.name,
      data: undefined,
      options: { repeat: { pattern: '* * * * *' } },
    });
  }
}
