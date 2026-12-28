import { createHash, randomBytes } from 'node:crypto';
import {
  BusinessRuleViolation,
  TooManyAttempts,
} from '../../../common/errors/domain-error.js';
import { buttonMail } from '../../../common/mail/mail-layout.js';
import type { Mailer } from '../../../common/mail/mailer.js';
import { normalizeEmail } from '../../../common/security/credential-check.js';
import type { LoginThrottle } from '../../../common/security/login-throttle.js';
import type { PasswordHasher } from '../../../common/security/password-hasher.js';
import {
  accountMail,
  LINK_TTL_MS,
  linkUrl,
  RESEND_WAIT_MS,
  type EmailLinkPurpose,
} from '../domain/account-mails.js';
import type {
  ClientAccountRecord,
  ClientAccountRepository,
} from './client-account-repository.js';
import { invalidSession, type ClientProfiles } from './client-profiles.js';
import type { ClientSessions } from './client-sessions.js';
import type { EmailLinks } from './email-links.js';

const digest = (token: string) =>
  createHash('sha256').update(token).digest('hex');

const invalidLink = () =>
  new BusinessRuleViolation(
    'El enlace venció o ya se usó. Pide otro.',
    'EMAIL_LINK_INVALID',
  );

/** Lo que pasa por correo: confirmar que es suyo y cambiar una contraseña olvidada. */
export class AccountEmailsService {
  constructor(
    private readonly accounts: ClientAccountRepository,
    private readonly profiles: ClientProfiles,
    private readonly sessions: ClientSessions,
    private readonly links: EmailLinks,
    private readonly mailer: Mailer,
    private readonly hasher: PasswordHasher,
    private readonly throttle: LoginThrottle,
    private readonly portalUrl: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** `TOO_MANY_ATTEMPTS` si acaba de salir otro; si ya está confirmado no hace nada. */
  async sendConfirmation(accountId: string): Promise<void> {
    const account = await this.accounts.findById(accountId);
    if (!account) throw invalidSession();
    if (account.emailVerifiedAt) return;
    const waitMs = await this.waitMs(account, 'CONFIRM_EMAIL');
    if (waitMs > 0) throw new TooManyAttempts(Math.ceil(waitMs / 1000));
    await this.send(account, 'CONFIRM_EMAIL');
  }

  /**
   * Exige la sesión de esa misma cuenta. Sin ella, alguien podría registrarse con el correo de otro y esperar a que el
   * dueño abriera el enlace para quedarse con su ficha y sus pedidos.
   */
  async confirm(accountId: string, token: string): Promise<void> {
    const account = await this.accounts.findById(accountId);
    if (!account) throw invalidSession();
    if (account.emailVerifiedAt) return;
    const owner = await this.links.consume({
      tokenHash: digest(token),
      purpose: 'CONFIRM_EMAIL',
      now: this.now(),
      accountId,
    });
    if (!owner) throw invalidLink();
    await this.verified(account);
  }

  /** Nunca dice si ese correo tiene cuenta: quien pregunta recibe siempre la misma respuesta. */
  async requestReset(email: string): Promise<void> {
    const account = await this.accounts.findByEmail(normalizeEmail(email));
    if (!account || !(await this.profiles.isActive(account))) return;
    if ((await this.waitMs(account, 'RESET_PASSWORD')) > 0) return;
    await this.send(account, 'RESET_PASSWORD');
  }

  /** Cambia la contraseña y cierra las sesiones abiertas. Quien abrió el enlace también demostró que el correo es suyo. */
  async reset(token: string, password: string): Promise<void> {
    const accountId = await this.links.consume({
      tokenHash: digest(token),
      purpose: 'RESET_PASSWORD',
      now: this.now(),
    });
    const account = accountId && (await this.accounts.findById(accountId));
    if (!account) throw invalidLink();
    await this.accounts.setPassword(
      account.id,
      await this.hasher.hash(password),
    );
    await this.sessions.revokeAll(account.id);
    this.throttle.reset(account.email);
    if (!account.emailVerifiedAt) await this.verified(account);
  }

  private async verified(account: ClientAccountRecord) {
    await this.profiles.joinRecord(account);
    await this.accounts.markVerified(account.id, this.now());
  }

  private async waitMs(
    account: ClientAccountRecord,
    purpose: EmailLinkPurpose,
  ) {
    const last = await this.links.lastSentAt(account.id, purpose);
    return last ? last.getTime() + RESEND_WAIT_MS - this.now().getTime() : 0;
  }

  private async send(account: ClientAccountRecord, purpose: EmailLinkPurpose) {
    const token = randomBytes(32).toString('base64url');
    const now = this.now();
    await this.links.replace({
      accountId: account.id,
      purpose,
      tokenHash: digest(token),
      createdAt: now,
      expiresAt: new Date(now.getTime() + LINK_TTL_MS[purpose]),
    });
    const { name } = await this.profiles.of(account);
    const url = linkUrl(this.portalUrl, purpose, token);
    await this.mailer.send(
      buttonMail(accountMail(purpose, { to: account.email, name, url })),
    );
  }
}
