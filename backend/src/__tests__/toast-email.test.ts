import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock antes de importar
vi.mock('nodemailer', () => ({
  default: {
    createTransport: vi.fn(() => ({
      sendMail: vi.fn(),
    })),
  },
}));

vi.mock('../config/env.js', () => ({
  env: {
    NODE_ENV: 'production',
    SMTP_HOST: 'smtp.test',
    SMTP_PORT: 587,
    SMTP_USER: 'u',
    SMTP_PASS: 'p',
    SMTP_FROM: 'noreply@test',
  },
}));

import nodemailer from 'nodemailer';
import { sendEmail, buildEmailVerificationEmail, buildPasswordResetEmail } from '../shared/utils/email.js';

describe('email utility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('retorna éxito con messageId al primer intento', async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: 'msg-123' });
    vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as never);

    // Necesito re-importar para que el transporter use el mock nuevo
    vi.resetModules();
    const { sendEmail: send } = await import('../shared/utils/email.js');
    const result = await send({ to: 'a@b.c', subject: 'Test', html: '<p>x</p>' });

    expect(result.success).toBe(true);
    expect(result.retries).toBe(0);
  });

  it('buildEmailVerificationEmail incluye URL y nombre', () => {
    const result = buildEmailVerificationEmail('https://app.test/verify?token=abc', 'Juan Pérez');
    expect(result.subject).toContain('Verifica');
    expect(result.html).toContain('https://app.test/verify?token=abc');
    expect(result.html).toContain('Juan Pérez');
  });

  it('buildPasswordResetEmail incluye reset URL', () => {
    const result = buildPasswordResetEmail('https://app.test/reset?token=xyz');
    expect(result.subject).toContain('Restablecer');
    expect(result.html).toContain('https://app.test/reset?token=xyz');
  });
});
