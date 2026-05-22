import type { NextFunction, Request, Response } from 'express';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { reportService } from './report.service.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

function getIp(req: Request): string | undefined {
  return Array.isArray(req.ip) ? req.ip[0] : req.ip;
}

function sendFile(
  res: Response,
  output: { buffer: Buffer; filename: string; contentType: string },
): void {
  res.setHeader('Content-Type', output.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${output.filename}"`);
  res.setHeader('Content-Length', output.buffer.length.toString());
  res.send(output.buffer);
}

export class ReportController {
  async diagnosisPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      // Streaming: pipea PDF directo a la response sin buffer en memoria
      await reportService.streamDiagnosisPdf(req.params.id as string, userId, res, getIp(req));
    } catch (err) {
      next(err);
    }
  }

  async responsesXlsx(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const output = await reportService.renderResponsesXlsx(
        req.params.id as string,
        userId,
        getIp(req),
      );
      sendFile(res, output);
    } catch (err) {
      next(err);
    }
  }

  async risksXlsx(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const output = await reportService.renderRisksXlsx(
        req.params.id as string,
        userId,
        getIp(req),
      );
      sendFile(res, output);
    } catch (err) {
      next(err);
    }
  }

  async executiveSummaryPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const output = await reportService.renderExecutiveSummaryPdf(
        req.params.id as string,
        userId,
        getIp(req),
      );
      sendFile(res, output);
    } catch (err) {
      next(err);
    }
  }

  async consolidatedPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const body = req.body as { projectIds: string[] };
      const output = await reportService.renderConsolidatedPdf(body.projectIds, userId, getIp(req));
      sendFile(res, output);
    } catch (err) {
      next(err);
    }
  }
}

export const reportController = new ReportController();
