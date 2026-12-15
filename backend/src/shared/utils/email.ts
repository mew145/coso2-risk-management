import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';
import { logger } from './logger.js';

const transporter = nodemailer.createTransport({
  host: env.SMTP_HOST ?? 'localhost',
  port: env.SMTP_PORT,
  secure: env.SMTP_PORT === 465,
  auth:
    env.SMTP_USER && env.SMTP_PASS
      ? { user: env.SMTP_USER, pass: env.SMTP_PASS }
      : undefined,
});

export interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
}

export interface SendEmailResult {
  success: boolean;
  messageId?: string;
  retries: number;
  error?: string;
}

/**
 * Enmascara direcciones para logs (PII): `juan.perez@deltaconsult.bo` → `j***@deltaconsult.bo`.
 * Acepta listas separadas por coma.
 */
export function maskEmail(address: string): string {
  return address
    .split(',')
    .map((raw) => {
      const addr = raw.trim();
      const at = addr.lastIndexOf('@');
      if (at <= 0) return '***';
      return `${addr[0]}***${addr.slice(at)}`;
    })
    .join(', ');
}

/** Enmascara cualquier email embebido en un texto (p.ej. mensajes de error SMTP "5.1.1 <x@y> rejected"). */
function maskEmailsInText(text: string): string {
  return text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, (m) => maskEmail(m));
}

const MAX_RETRIES = 3;
const BASE_DELAY_MS = 500;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Dev sin SMTP_HOST: no envía, solo loguea (evita errores ECONNREFUSED en local)
function isDevWithoutSmtp(): boolean {
  return env.NODE_ENV !== 'production' && !env.SMTP_HOST;
}

export async function sendEmail(options: SendEmailOptions): Promise<SendEmailResult> {
  if (isDevWithoutSmtp()) {
    logger.info('email: dev skip (no SMTP configured)', { to: maskEmail(options.to), subject: options.subject });
    return { success: true, messageId: 'dev-skip', retries: 0 };
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const info = await transporter.sendMail({
        from: env.SMTP_FROM,
        to: options.to,
        subject: options.subject,
        html: options.html,
      });
      logger.info('email: sent', { to: maskEmail(options.to), subject: options.subject, messageId: info.messageId, attempt: attempt + 1 });
      return { success: true, messageId: info.messageId, retries: attempt };
    } catch (err) {
      lastError = err;
      const msg = maskEmailsInText(err instanceof Error ? err.message : String(err));
      logger.warn('email: retry', { to: maskEmail(options.to), attempt: attempt + 1, error: msg });
      if (attempt < MAX_RETRIES - 1) {
        await sleep(BASE_DELAY_MS * Math.pow(2, attempt));
      }
    }
  }

  const errorMsg = lastError instanceof Error ? lastError.message : String(lastError);
  logger.error('email: failed all retries', { to: maskEmail(options.to), subject: options.subject, error: maskEmailsInText(errorMsg), retries: MAX_RETRIES });
  return { success: false, retries: MAX_RETRIES, error: errorMsg };
}

// ── Templates ────────────────────────────────────────────────────────────────

function brandWrapper(innerHtml: string): string {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      ${innerHtml}
      <hr style="border: none; border-top: 1px solid #ddd; margin: 24px 0;" />
      <p style="color: #888; font-size: 12px;">Delta Consult Ltda. · Sistema Gerencial COSO II</p>
    </div>
  `;
}

function ctaButton(url: string, label: string): string {
  return `<a href="${url}" style="display: inline-block; padding: 12px 24px; background-color: #E8A838; color: #fff; text-decoration: none; border-radius: 4px; font-weight: bold;">${label}</a>`;
}

export function buildInvitationEmail(
  inviteUrl: string,
  inviterName: string,
  inviteeName: string,
): { subject: string; html: string } {
  return {
    subject: 'Invitación al Sistema de Auditoría — Delta Consult',
    html: brandWrapper(`
      <h2 style="color: #1B3A5C;">Bienvenido a Delta Consult</h2>
      <p>Hola <strong>${inviteeName}</strong>,</p>
      <p><strong>${inviterName}</strong> te ha invitado a acceder al Sistema de Auditoría COSO II de Delta Consult.</p>
      <p>Haz clic en el siguiente enlace para crear tu contraseña y activar tu cuenta:</p>
      <p style="margin: 24px 0;">${ctaButton(inviteUrl, 'Activar mi cuenta')}</p>
      <p>Este enlace expira en <strong>48 horas</strong>. Si no esperabas esta invitación, ignora este correo.</p>
    `),
  };
}

export function buildPasswordResetEmail(resetUrl: string): { subject: string; html: string } {
  return {
    subject: 'Restablecer contraseña — Delta Consult',
    html: brandWrapper(`
      <h2 style="color: #1B3A5C;">Restablecimiento de contraseña</h2>
      <p>Has solicitado restablecer tu contraseña. Haz clic en el siguiente enlace para establecer una nueva contraseña:</p>
      <p style="margin: 24px 0;">${ctaButton(resetUrl, 'Restablecer contraseña')}</p>
      <p>Este enlace expira en <strong>1 hora</strong>. Si no solicitaste este cambio, ignora este correo.</p>
    `),
  };
}

export function buildEmailVerificationEmail(verifyUrl: string, userName: string): { subject: string; html: string } {
  return {
    subject: 'Verifica tu correo electrónico — Delta Consult',
    html: brandWrapper(`
      <h2 style="color: #1B3A5C;">Verificación de correo electrónico</h2>
      <p>Hola <strong>${userName}</strong>,</p>
      <p>Para asegurar el acceso a tu cuenta, verifica tu correo electrónico haciendo clic en el siguiente enlace:</p>
      <p style="margin: 24px 0;">${ctaButton(verifyUrl, 'Verificar mi correo')}</p>
      <p>Este enlace expira en <strong>24 horas</strong>. Si no creaste esta cuenta, ignora este correo.</p>
    `),
  };
}

export function buildNotificationEmail(
  title: string,
  message: string,
  actionUrl?: string,
  actionLabel?: string,
): { subject: string; html: string } {
  const action = actionUrl && actionLabel ? `<p style="margin: 24px 0;">${ctaButton(actionUrl, actionLabel)}</p>` : '';
  return {
    subject: `${title} — Delta Consult`,
    html: brandWrapper(`
      <h2 style="color: #1B3A5C;">${title}</h2>
      <p>${message}</p>
      ${action}
    `),
  };
}
