import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { TelegramModule } from '../telegram/telegram.module';
import { InstagramController } from './instagram.controller';
import { InstagramService } from './instagram.service';
import { BrowserService } from './playwright/browser.service';
import { InstagramReaderService } from './playwright/instagram-reader.service';
import { InstagramSenderService } from './playwright/instagram-sender.service';

@Module({
  imports: [AiModule, TelegramModule],
  controllers: [InstagramController],
  providers: [
    InstagramService,
    BrowserService,
    InstagramReaderService,
    InstagramSenderService,
  ],
  exports: [InstagramSenderService],
})
export class InstagramModule {}
