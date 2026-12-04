import { Router } from 'express';
import { prisma } from '../../config/prisma';
import { Errors } from '../../utils/errors';
import { param } from '../../utils/response';
import { storageAdapter } from '../integrations/sandbox.adapters';

export const evidenceRouter = Router();

evidenceRouter.get('/signed/:token', async (req, res, next) => {
  try {
    const decoded = storageAdapter.verifySignedToken(param(req, 'token'));
    const evidence = await prisma.claimEvidence.findUnique({ where: { id: decoded.evidenceId } });
    if (!evidence || evidence.storageKey !== decoded.storageKey) {
      return next(Errors.notFound('Evidence artifact not found'));
    }

    const buffer = await storageAdapter.readFile(evidence.storageKey);
    res.setHeader('Content-Type', evidence.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${evidence.fileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(buffer);
  } catch (err) {
    return next(err);
  }
});
