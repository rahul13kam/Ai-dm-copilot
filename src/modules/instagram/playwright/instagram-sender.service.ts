import { Injectable, Logger } from '@nestjs/common';
import { Page } from 'playwright';
import { BrowserService } from './browser.service';

@Injectable()
export class InstagramSenderService {
  private readonly logger = new Logger(InstagramSenderService.name);
  private readonly inboxUrl = 'https://www.instagram.com/direct/inbox/';

  constructor(private readonly browserService: BrowserService) {}

  async sendReply(threadRowIndex: number, message: string): Promise<void> {
    const context = await this.browserService.createContext();
    const page = await this.browserService.newPage(context);

    try {
      await page.goto(this.inboxUrl, {
        waitUntil: 'networkidle',
        timeout: 60_000,
      });
      await this.dismissPopups(page);
      await page.waitForTimeout(2000);

      const thread = page
        .locator('div[aria-label="Thread list"] [role="button"]')
        .nth(threadRowIndex);

      await thread.scrollIntoViewIfNeeded();
      await thread.click();
      await page.waitForTimeout(2000);

      const input = page
        .locator('div[aria-label="Message"][contenteditable="true"]')
        .first();
      await input.waitFor({ timeout: 30_000 });
      await input.click();
      await input.pressSequentially(message, { delay: 40 });
      await page.keyboard.press('Enter');

      this.logger.log(`Sent Instagram reply to thread row ${threadRowIndex}`);
    } finally {
      await context.close();
    }
  }

  private async dismissPopups(page: Page): Promise<void> {
    const dismissSelectors = [
      'button:has-text("Not Now")',
      'button:has-text("Not now")',
    ];

    for (const selector of dismissSelectors) {
      const button = page.locator(selector).first();
      if (await button.isVisible({ timeout: 1500 }).catch(() => false)) {
        await button.click();
        await page.waitForTimeout(500);
      }
    }
  }
}
