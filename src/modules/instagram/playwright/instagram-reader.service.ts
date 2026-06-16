import { Injectable, Logger } from '@nestjs/common';
import { Page } from 'playwright';
import { InstagramMessage } from '../types/instagram-message.interface';
import { BrowserService } from './browser.service';

@Injectable()
export class InstagramReaderService {
  private readonly logger = new Logger(InstagramReaderService.name);
  private readonly inboxUrl = 'https://www.instagram.com/direct/inbox/';
  private readonly loginUrl = 'https://www.instagram.com/accounts/login/';

  constructor(private readonly browserService: BrowserService) {}

  async readLatestDm(): Promise<InstagramMessage | null> {
    const context = await this.browserService.createContext();
    const page = await this.browserService.newPage(context);

    try {
      await this.openInbox(page);

      if (await this.isLoginRequired(page)) {
        await this.waitForManualLogin(page);
        await this.browserService.saveSession(context);
        await this.openInbox(page);
      }

      return await this.extractLatestMessage(page);
    } finally {
      await context.close();
    }
  }

  private async openInbox(page: Page): Promise<void> {
    await page.goto(this.inboxUrl, {
      waitUntil: 'networkidle',
      timeout: 60_000,
    });
    await this.dismissPopups(page);
    await page.waitForTimeout(2000);
  }

  private async isLoginRequired(page: Page): Promise<boolean> {
    const url = page.url();

    if (url.includes('/accounts/login') || url.includes('/challenge/')) {
      return true;
    }

    const loginForm = page.locator('input[name="username"]');
    return loginForm.isVisible().catch(() => false);
  }

  private async waitForManualLogin(page: Page): Promise<void> {
    this.logger.warn(
      'Instagram login required. Log in manually in the browser window (up to 5 minutes).',
    );

    if (!page.url().includes('/accounts/login')) {
      await page.goto(this.loginUrl, { waitUntil: 'domcontentloaded' });
    }

    await page.waitForURL(
      (url) =>
        !url.pathname.includes('/accounts/login') &&
        !url.pathname.includes('/challenge/'),
      { timeout: 300_000 },
    );

    await page.waitForTimeout(3000);
    await this.dismissPopups(page);
    this.logger.log('Instagram login detected.');
  }

  private async dismissPopups(page: Page): Promise<void> {
    const dismissSelectors = [
      'button:has-text("Not Now")',
      'button:has-text("Not now")',
      'button:has-text("Decline optional cookies")',
      'div[role="button"]:has-text("Not Now")',
      'div[role="button"]:has-text("Not now")',
    ];

    for (const selector of dismissSelectors) {
      const button = page.locator(selector).first();
      if (await button.isVisible({ timeout: 1500 }).catch(() => false)) {
        await button.click();
        await page.waitForTimeout(500);
      }
    }
  }

  private async extractLatestMessage(
    page: Page,
  ): Promise<InstagramMessage | null> {
    await this.waitForInbox(page);

    const rowIndex = await this.findFirstConversationRowIndex(page);
    if (rowIndex === null) {
      this.logger.warn('No conversation row found to open.');
      return null;
    }

    const thread = page
      .locator('div[aria-label="Thread list"] [role="button"]')
      .nth(rowIndex);

    this.logger.log(`Opening conversation row at index ${rowIndex}`);
    await thread.scrollIntoViewIfNeeded();
    await thread.click();
    await page.waitForTimeout(1500);

    const threadReady = await this.waitForThreadPanel(page);
    if (!threadReady) {
      this.logger.warn('Thread panel did not open after clicking conversation.');
      return null;
    }

    const message = await this.readLatestMessageFromThread(page);
    if (!message) {
      this.logger.warn('Could not extract a message from the open thread.');
      return null;
    }

    this.logger.log('Read latest message from inside the chat thread.');
    return { ...message, threadRowIndex: rowIndex };
  }

  private async waitForThreadPanel(page: Page): Promise<boolean> {
    const inputSelectors = [
      'div[aria-label="Message"][contenteditable="true"]',
      'div[contenteditable="true"][role="textbox"]',
      'p[aria-label="Message"]',
    ];

    for (const selector of inputSelectors) {
      const visible = await page
        .locator(selector)
        .first()
        .isVisible({ timeout: 15_000 })
        .catch(() => false);

      if (visible) {
        return true;
      }
    }

    if (page.url().includes('/direct/t/')) {
      await page.waitForTimeout(2000);
      return true;
    }

    return false;
  }

  private async findFirstConversationRowIndex(
    page: Page,
  ): Promise<number | null> {
    return page.evaluate(() => {
      const threadList = document.querySelector('[aria-label="Thread list"]');
      if (!threadList) {
        return null;
      }

      const buttons = Array.from(threadList.querySelectorAll('[role="button"]'));

      for (let index = 0; index < buttons.length; index++) {
        const texts = Array.from(
          buttons[index].querySelectorAll('span[dir="auto"], div[dir="auto"]'),
        )
          .map((element) => element.textContent?.trim() ?? '')
          .filter(
            (text) =>
              text.length > 0 &&
              !/^\d+[mhdw]$/.test(text) &&
              !/^Active\s/i.test(text) &&
              text !== 'Verified' &&
              text !== 'Your note',
          );

        const unique = [...new Set(texts)];
        if (unique.length >= 2) {
          return index;
        }
      }

      return buttons.length > 0 ? 0 : null;
    });
  }

  private async readLatestMessageFromThread(
    page: Page,
  ): Promise<Pick<InstagramMessage, 'sender' | 'content'> | null> {
    await page.waitForTimeout(1000);

    return page.evaluate(() => {
      const isMessageText = (text: string): boolean => {
        if (!text || text.length < 1) {
          return false;
        }

        const ignored = new Set([
          'Message',
          'Send',
          'Like',
          'Your note',
          'View profile',
          'Enter',
          'Audio call',
          'Video call',
          'Conversation information',
          'View profile picture',
        ]);

        if (ignored.has(text)) {
          return false;
        }

        if (/^\d+[mhdw]$/.test(text)) {
          return false;
        }

        if (/^\d+\+?\s*new messages?$/i.test(text)) {
          return false;
        }

        if (/^Active\s/i.test(text)) {
          return false;
        }

        if (/^Seen\s/i.test(text)) {
          return false;
        }

        if (text.startsWith('Messages') || text === 'Verified') {
          return false;
        }

        return true;
      };

      const scrollMessageArea = (panel: HTMLElement): void => {
        const scrollables = Array.from(panel.querySelectorAll('div')).filter(
          (element) => element.scrollHeight > element.clientHeight + 50,
        );

        for (const element of scrollables) {
          element.scrollTop = element.scrollHeight;
        }
      };

      const input =
        document.querySelector<HTMLElement>(
          'div[aria-label="Message"][contenteditable="true"]',
        ) ??
        document.querySelector<HTMLElement>(
          'div[contenteditable="true"][role="textbox"]',
        ) ??
        document.querySelector<HTMLElement>('p[aria-label="Message"]');

      if (!input) {
        return null;
      }

      let panel: HTMLElement | null = input;
      for (let depth = 0; depth < 25 && panel?.parentElement; depth++) {
        panel = panel.parentElement;
        if (panel.querySelector('header') && panel.contains(input)) {
          break;
        }
      }

      if (!panel) {
        return null;
      }

      scrollMessageArea(panel);

      const header = panel.querySelector('header');
      const threadTitle =
        header
          ?.querySelector('span[dir="auto"], h1, h2')
          ?.textContent?.trim() ?? 'Unknown';

      const rows = Array.from(panel.querySelectorAll('div[role="row"]')).filter(
        (row) => !row.closest('[aria-label="Thread list"]'),
      );

      if (rows.length > 0) {
        for (let index = rows.length - 1; index >= 0; index--) {
          const texts = Array.from(
            rows[index].querySelectorAll('span[dir="auto"], div[dir="auto"]'),
          )
            .map((element) => element.textContent?.trim() ?? '')
            .filter(isMessageText);

          const unique = [...new Set(texts)];

          if (unique.length === 1) {
            return { sender: threadTitle, content: unique[0] };
          }

          if (unique.length >= 2) {
            return {
              sender: unique[0],
              content: unique[unique.length - 1],
            };
          }
        }
      }

      const candidates = Array.from(
        panel.querySelectorAll('span[dir="auto"], div[dir="auto"]'),
      )
        .filter(
          (element) =>
            !header?.contains(element) &&
            !input.contains(element) &&
            !element.closest('[aria-label="Thread list"]'),
        )
        .map((element) => element.textContent?.trim() ?? '')
        .filter(isMessageText);

      const uniqueCandidates = [...new Set(candidates)];
      const content = uniqueCandidates.at(-1);

      if (!content) {
        return null;
      }

      return { sender: threadTitle, content };
    });
  }

  private async waitForInbox(page: Page): Promise<void> {
    const inboxSelectors = [
      'a[href*="/direct/t/"]',
      'div[role="listbox"]',
      'div[aria-label="Thread list"]',
      'div[aria-label="Chats"]',
    ];

    for (const selector of inboxSelectors) {
      const found = await page
        .locator(selector)
        .first()
        .isVisible({ timeout: 15_000 })
        .catch(() => false);

      if (found) {
        this.logger.log(`Inbox loaded (matched: ${selector})`);
        return;
      }
    }

    this.logger.error(`Inbox did not load. Current URL: ${page.url()}`);
    throw new Error(
      `Instagram inbox did not load within timeout. URL: ${page.url()}`,
    );
  }
}
