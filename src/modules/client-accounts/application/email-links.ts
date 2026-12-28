import type { EmailLinkPurpose } from '../domain/account-mails.js';

export interface EmailLink {
  accountId: string;
  purpose: EmailLinkPurpose;
  /** Solo el resumen: quien lea la base no puede usar el enlace. */
  tokenHash: string;
  createdAt: Date;
  expiresAt: Date;
}

/** Enlaces enviados por correo. Hay a lo sumo uno vigente por cuenta y propósito. */
export abstract class EmailLinks {
  /** Guarda el nuevo y deja sin efecto el anterior del mismo propósito. */
  abstract replace(link: EmailLink): Promise<void>;
  abstract lastSentAt(
    accountId: string,
    purpose: EmailLinkPurpose,
  ): Promise<Date | null>;
  /** Gasta el enlace y devuelve su cuenta; null si no existe, venció, ya se usó o es de otra cuenta. */
  abstract consume(query: {
    tokenHash: string;
    purpose: EmailLinkPurpose;
    now: Date;
    accountId?: string;
  }): Promise<string | null>;
}
