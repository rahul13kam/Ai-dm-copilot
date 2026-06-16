import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly ollamaUrl =
    process.env.OLLAMA_URL ?? 'http://localhost:11434';
  private readonly model = process.env.OLLAMA_MODEL ?? 'llama3.2:1b';

  async generateReply(message: string): Promise<string> {
    this.logger.log(`Generating AI reply via Ollama (${this.model})...`);

    try {
      const response = await axios.post(
        `${this.ollamaUrl}/api/generate`,
        {
          model: this.model,
          prompt: `
You are Rahul.

Reply like a friendly Instagram user.
Reply in Hindi (Hinglish is fine — Hindi with occasional English words).
Keep it short and casual, like a real DM.

Message:
${message}
          `.trim(),
          stream: false,
        },
        { timeout: 120_000 },
      );

      return response.data.response?.trim() ?? '';
    } catch (error) {
      throw new Error(this.formatOllamaError(error));
    }
  }

  private formatOllamaError(error: unknown): string {
    if (axios.isAxiosError(error)) {
      if (error.code === 'ECONNREFUSED' || error.code === 'ENOTFOUND') {
        return `Ollama is not running at ${this.ollamaUrl}. Install from https://ollama.com, then run: ollama run ${this.model}`;
      }

      if (error.response?.status === 404) {
        return `Model "${this.model}" not found. Run: ollama pull ${this.model}`;
      }

      const detail =
        typeof error.response?.data === 'object' &&
        error.response.data !== null &&
        'error' in error.response.data
          ? String(error.response.data.error)
          : error.message;

      return `Ollama request failed: ${detail}`;
    }

    if (error instanceof Error) {
      return error.message || 'Unknown Ollama error';
    }

    return 'Unknown Ollama error';
  }
}
