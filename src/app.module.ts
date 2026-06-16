import { Module } from '@nestjs/common';
import { InstagramModule } from './modules/instagram/instagram.module';
import { AiModule } from './modules/ai/ai.module';
import { TelegramModule } from './modules/telegram/telegram.module';
import { ConversationsModule } from './modules/conversations/conversations.module';
import { MessagesModule } from './modules/messages/messages.module';
import { DatabaseModule } from './database/database.module';

@Module({
  imports: [InstagramModule, AiModule, TelegramModule, ConversationsModule, MessagesModule, DatabaseModule],
})
export class AppModule {}
