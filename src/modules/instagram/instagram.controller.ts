import { Controller, Get } from '@nestjs/common';
import { InstagramService } from './instagram.service';
import { InstagramMessage } from './types/instagram-message.interface';

@Controller('instagram')
export class InstagramController {
  constructor(private readonly instagramService: InstagramService) {}

  @Get('messages')
  getLatestMessages(): Promise<InstagramMessage | null> {
    return this.instagramService.getLatestMessages();
  }
}
