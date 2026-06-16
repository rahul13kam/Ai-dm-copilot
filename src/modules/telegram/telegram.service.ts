import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Markup, Telegraf } from 'telegraf';
import { InstagramSenderService } from '../instagram/playwright/instagram-sender.service';
import { PendingApproval } from './types/pending-approval.interface';

@Injectable()
export class TelegramService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramService.name);
  private bot: Telegraf | null = null;
  private readonly pending = new Map<string, PendingApproval>();
  private readonly botToken = process.env.TELEGRAM_BOT_TOKEN;
  private readonly chatId = process.env.TELEGRAM_CHAT_ID;

  constructor(private readonly moduleRef: ModuleRef) {}

  onModuleInit(): void {
    if (!this.botToken) {
      this.logger.warn(
        'TELEGRAM_BOT_TOKEN not set — approve/reject disabled. Create a bot via @BotFather.',
      );
      return;
    }

    this.bot = new Telegraf(this.botToken);
    this.registerHandlers();
    void this.bot.launch();
    this.logger.log('Telegram bot started — waiting for approve/reject taps.');
  }

  async onModuleDestroy(): Promise<void> {
    await this.bot?.stop();
  }

  async requestApproval(
    approval: Omit<PendingApproval, 'id'>,
  ): Promise<string | null> {
    if (!this.bot || !this.chatId) {
      this.logger.warn(
        'Telegram not configured — set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env',
      );
      return null;
    }

    const id = crypto.randomUUID();
    this.pending.set(id, { ...approval, id });

    const text = [
      '📩 New Instagram DM',
      '',
      `From: ${approval.sender}`,
      `Message: ${approval.incoming}`,
      '',
      '🤖 Suggested reply:',
      approval.reply,
    ].join('\n');

    await this.bot.telegram.sendMessage(
      this.chatId,
      text,
      Markup.inlineKeyboard([
        [
          Markup.button.callback('✅ Approve', `approve:${id}`),
          Markup.button.callback('❌ Reject', `reject:${id}`),
        ],
      ]),
    );

    this.logger.log(`Approval request sent to Telegram (id: ${id})`);
    return id;
  }

  private registerHandlers(): void {
    if (!this.bot) {
      return;
    }

    this.bot.start((ctx) => {
      const chatId = ctx.chat?.id;
      this.logger.log(`Telegram /start from chat id: ${chatId}`);
      void ctx.reply(
        `Your chat id is: ${chatId}\n\nAdd this to .env as TELEGRAM_CHAT_ID`,
      );
    });

    this.bot.action(/^approve:(.+)$/, async (ctx) => {
      if (!this.isAuthorized(ctx.from?.id, ctx.chat?.id)) {
        await ctx.answerCbQuery('Unauthorized');
        return;
      }

      const id = ctx.match[1];
      const pending = this.pending.get(id);

      if (!pending) {
        await ctx.answerCbQuery('Expired or already handled');
        return;
      }

      await ctx.answerCbQuery('Sending to Instagram...');

      try {
        const sender = this.moduleRef.get(InstagramSenderService, {
          strict: false,
        });
        await sender.sendReply(pending.threadRowIndex, pending.reply);
        this.pending.delete(id);
        await ctx.editMessageText(
          `${this.getCallbackMessageText(ctx)}\n\n✅ Sent!`,
        );
        this.logger.log(`Approved and sent reply (id: ${id})`);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        await ctx.answerCbQuery('Send failed');
        await ctx.reply(`❌ Failed to send: ${detail}`);
        this.logger.error(`Approve send failed: ${detail}`);
      }
    });

    this.bot.action(/^reject:(.+)$/, async (ctx) => {
      if (!this.isAuthorized(ctx.from?.id, ctx.chat?.id)) {
        await ctx.answerCbQuery('Unauthorized');
        return;
      }

      const id = ctx.match[1];
      this.pending.delete(id);
      await ctx.answerCbQuery('Rejected');
      await ctx.editMessageText(
        `${this.getCallbackMessageText(ctx)}\n\n❌ Rejected`,
      );
      this.logger.log(`Reply rejected (id: ${id})`);
    });
  }

  private isAuthorized(
    userId: number | undefined,
    chatId: number | undefined,
  ): boolean {
    if (!this.chatId || chatId === undefined) {
      return false;
    }

    return String(chatId) === this.chatId;
  }

  private getCallbackMessageText(ctx: {
    callbackQuery: { message?: unknown };
  }): string {
    const message = ctx.callbackQuery.message;
    if (
      message &&
      typeof message === 'object' &&
      'text' in message &&
      typeof message.text === 'string'
    ) {
      return message.text;
    }

    return 'Instagram DM approval';
  }
}
