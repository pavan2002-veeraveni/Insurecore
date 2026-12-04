import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { Errors } from '../../utils/errors';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

function verifyMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (mimeType === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return buffer.subarray(0, 4).toString('ascii') === 'RIFF';
  }
  return false;
}

export const storageAdapter = {
  async saveEvidenceFile(claimId: string, file: Express.Multer.File) {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      throw Errors.unprocessable(
        `Unsupported MIME type ${file.mimetype}. Allowed: PDF, PNG, JPEG, WEBP.`,
        'INVALID_FILE_TYPE'
      );
    }
    if (file.size > env.maxUploadSizeBytes) {
      throw Errors.unprocessable('File exceeds maximum allowed upload size.', 'FILE_TOO_LARGE');
    }
    if (!verifyMagicBytes(file.buffer, file.mimetype)) {
      throw Errors.unprocessable('File binary header does not match declared MIME type.', 'INVALID_FILE_SIGNATURE');
    }

    const ext = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
    const safeKey = `${claimId}/${uuidv4()}${ext}`;
    const fullPath = path.resolve(env.localStoragePath, safeKey);

    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, file.buffer);

    const checksum = crypto.createHash('sha256').update(file.buffer).digest('hex');

    return {
      storageKey: safeKey,
      checksum,
      sizeBytes: file.size,
      mimeType: file.mimetype,
      originalName: path.basename(file.originalname),
    };
  },

  generateSignedUrl(evidenceId: string, storageKey: string, userId: string): { token: string; expiresAt: string } {
    const exp = Math.floor(Date.now() / 1000) + env.signedUrlTtlSeconds;
    const payload = Buffer.from(JSON.stringify({ evidenceId, storageKey, userId, exp })).toString('base64url');
    const sig = crypto.createHmac('sha256', env.signedUrlSecret).update(payload).digest('base64url');
    return {
      token: `${payload}.${sig}`,
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  },

  verifySignedToken(token: string): { evidenceId: string; storageKey: string; userId: string; exp: number } {
    const parts = token.split('.');
    if (parts.length !== 2) {
      throw Errors.unauthorized('Malformed signed URL token');
    }
    const [payload, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', env.signedUrlSecret).update(payload).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw Errors.unauthorized('Invalid signed URL signature');
    }
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      evidenceId: string;
      storageKey: string;
      userId: string;
      exp: number;
    };
    if (decoded.exp < Math.floor(Date.now() / 1000)) {
      throw Errors.unauthorized('Signed URL has expired');
    }
    return decoded;
  },

  async readFile(storageKey: string): Promise<Buffer> {
    const baseDir = path.resolve(env.localStoragePath);
    const fullPath = path.resolve(baseDir, storageKey);
    if (!fullPath.startsWith(baseDir)) {
      throw Errors.forbidden('Invalid storage path');
    }
    try {
      return await fs.readFile(fullPath);
    } catch {
      // For seeded placeholder files, generate deterministic synthetic preview PDF bytes
      if (storageKey.startsWith('seed/') || storageKey.startsWith('policy-docs/')) {
        return Buffer.from(`%PDF-1.4\n% InsureCore Synthetic Seed Document: ${storageKey}\n%%EOF\n`);
      }
      throw Errors.notFound('Stored evidence file not found');
    }
  },
};

export const paymentGatewaySandbox = {
  signWebhookPayload(rawPayload: string): string {
    return crypto.createHmac('sha256', env.paymentWebhookSecret).update(rawPayload).digest('hex');
  },

  verifyWebhookSignature(rawPayload: string, signature: string | undefined): boolean {
    if (!signature) return false;
    const expected = this.signWebhookPayload(rawPayload);
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  },

  async initiatePayout(params: {
    paymentNumber: string;
    amount: string;
    payeeAccountRef: string;
    simulateFailure?: boolean;
  }) {
    const providerRef = `SBX-PAY-${uuidv4().slice(0, 8).toUpperCase()}`;
    const eventId = `evt_${uuidv4()}`;

    await prisma.integrationEvent.create({
      data: {
        provider: 'PAYMENT_GATEWAY_SANDBOX',
        operation: 'INITIATE_PAYOUT',
        status: params.simulateFailure ? 'FAILED' : 'ACCEPTED',
        requestData: {
          paymentNumber: params.paymentNumber,
          amount: params.amount,
          payeeAccountRef: params.payeeAccountRef,
          sandboxMode: true,
        },
        responseData: {
          providerRef,
          eventId,
          simulatedFailure: Boolean(params.simulateFailure),
        },
      },
    });

    return {
      providerRef,
      eventId,
      status: params.simulateFailure ? ('FAILED' as const) : ('SUCCEEDED' as const),
      failureReason: params.simulateFailure ? 'SANDBOX_DECLINED_INSUFFICIENT_CLEARING' : null,
    };
  },
};

export const identityVerificationMock = {
  async verifyCustomer(customerId: string, fullName: string) {
    const reference = `MOCK-KYC-${uuidv4().slice(0, 8).toUpperCase()}`;
    await prisma.integrationEvent.create({
      data: {
        provider: 'IDENTITY_VERIFICATION_MOCK',
        operation: 'VERIFY_IDENTITY',
        status: 'VERIFIED_MOCK',
        requestData: { customerId, fullName },
        responseData: {
          reference,
          verified: true,
          mockNotice: 'Synthetic mock identity verification — not real third-party KYC.',
        },
      },
    });

    return {
      verified: true,
      isMockAdapter: true,
      reference,
      notice: 'Mock identity verification completed (non-production sandbox adapter).',
    };
  },
};

export const notificationSandboxAdapter = {
  async sendEmail(to: string, subject: string, body: string) {
    await prisma.integrationEvent.create({
      data: {
        provider: 'EMAIL_SANDBOX',
        operation: 'SEND_EMAIL',
        status: 'DELIVERED_SANDBOX',
        requestData: { to, subject },
        responseData: { bodyPreview: body.slice(0, 120), sandboxMode: true },
      },
    });
    return { delivered: true, channel: 'EMAIL_SANDBOX' };
  },

  async sendSms(to: string, message: string) {
    await prisma.integrationEvent.create({
      data: {
        provider: 'SMS_SANDBOX',
        operation: 'SEND_SMS',
        status: 'DELIVERED_SANDBOX',
        requestData: { to },
        responseData: { messagePreview: message.slice(0, 100), sandboxMode: true },
      },
    });
    return { delivered: true, channel: 'SMS_SANDBOX' };
  },
};
