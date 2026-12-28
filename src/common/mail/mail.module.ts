import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { DisabledMailer } from './disabled-mailer.js';
import { Mailer } from './mailer.js';
import { OutboxMailer } from './outbox-mailer.js';

/** Un solo lugar decide cómo salen los correos de toda la app. */
@Global()
@Module({
  providers: [
    {
      provide: Mailer,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): Mailer =>
        config.get('NODE_ENV') === 'production'
          ? new DisabledMailer()
          : new OutboxMailer(config.get('MAIL_OUTBOX_DIR')),
    },
  ],
  exports: [Mailer],
})
export class MailModule {}
