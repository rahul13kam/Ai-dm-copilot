import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { AiService } from '../ai/ai.service';
import { TelegramService } from '../telegram/telegram.service';
import { InstagramReaderService } from './playwright/instagram-reader.service';
import { InstagramMessage } from './types/instagram-message.interface';

@Injectable()
export class InstagramService implements OnApplicationBootstrap {
  private readonly logger = new Logger(InstagramService.name);

  constructor(
    private readonly instagramReader: InstagramReaderService,
    private readonly aiService: AiService,
    private readonly telegramService: TelegramService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.INSTAGRAM_FETCH_ON_START === 'false') {
      return;
    }

    try {
      await this.getLatestMessages();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Instagram fetch failed: ${message}`);
    }
  }

  async getLatestMessages(): Promise<InstagramMessage | null> {
    this.logger.log('Fetching latest Instagram DM...');

    const message = await this.instagramReader.readLatestDm();

    if (!message) {
      this.logger.warn('No Instagram message found.');
      return null;
    }

    const incoming = `Incoming:\n${message.content}`;
    console.log(incoming);
    this.logger.log(incoming);

    try {
      const reply = await this.aiService.generateReply(message.content);
      const aiReply = `AI Reply:\n${reply}`;
      console.log(aiReply);
      this.logger.log(aiReply);

      const approvalId = await this.telegramService.requestApproval({
        sender: message.sender,
        incoming: message.content,
        reply,
        threadRowIndex: message.threadRowIndex,
      });

      if (approvalId) {
        this.logger.log(
          `Waiting for Telegram approve/reject (id: ${approvalId})`,
        );
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.error(`AI reply failed: ${detail}`);
    }

    return message;
  }
}
