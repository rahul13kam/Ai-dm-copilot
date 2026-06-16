import {
  Injectable,
  Logger,
  OnModuleDestroy,
} from '@nestjs/common';
import { Browser, BrowserContext, Page, chromium } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class BrowserService implements OnModuleDestroy {
  private readonly logger = new Logger(BrowserService.name);
  private browser: Browser | null = null;
  private readonly sessionPath = path.join(
    process.cwd(),
    'data',
    'instagram-session.json',
  );

  hasSession(): boolean {
    return fs.existsSync(this.sessionPath);
  }

  async createContext(): Promise<BrowserContext> {
    const browser = await this.getBrowser();
    const options = this.hasSession()
      ? { storageState: this.sessionPath }
      : {};

    return browser.newContext(options);
  }

  async saveSession(context: BrowserContext): Promise<void> {
    const dir = path.dirname(this.sessionPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    await context.storageState({ path: this.sessionPath });
    this.logger.log(`Instagram session saved to ${this.sessionPath}`);
  }

  async newPage(context: BrowserContext): Promise<Page> {
    return context.newPage();
  }

  private async getBrowser(): Promise<Browser> {
    if (!this.browser) {
      this.logger.log('Launching Chromium (headless: false)...');
      this.browser = await chromium.launch({
        headless: false,
      });
    }

    return this.browser;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }
}
