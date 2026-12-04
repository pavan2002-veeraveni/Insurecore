import { NextFunction, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction) {
  const incoming = req.header('X-Request-Id');
  const reqId = incoming && incoming.length <= 64 ? incoming : `req_${uuidv4()}`;
  req.requestId = reqId;
  res.setHeader('X-Request-Id', reqId);
  next();
}
