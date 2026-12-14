import { createReadStream } from 'node:fs';
import type { NextFunction, Request, Response } from 'express';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { successResponse } from '../../shared/dto/response.dto.js';
import { AppError } from '../../shared/errors/appError.js';
import { reportService } from './report.service.js';
import { archiveReport } from './report-archive.js';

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

/** Archiva el informe (historial) y luego lo envía al cliente. */
async function sendAndArchive(
  res: Response,
  output: { buffer: Buffer; filename: string; contentType: string },
  meta: { type: string; userId: string; projectId?: string | null },
): Promise<void> {
  const format = output.filename.toLowerCase().endsWith('.xlsx') ? 'xlsx' : 'pdf';
  await archiveReport({
    buffer: output.buffer,
    fileName: output.filename,
    format,
    type: meta.type,
    projectId: meta.projectId ?? null,
    userId: meta.userId,
  });
  sendFile(res, output);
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
      const id = req.params.id as string;
      const output = await reportService.renderResponsesXlsx(id, userId, getIp(req));
      await sendAndArchive(res, output, { type: 'responses', userId, projectId: null });
    } catch (err) {
      next(err);
    }
  }

  async risksXlsx(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const output = await reportService.renderRisksXlsx(id, userId, getIp(req));
      await sendAndArchive(res, output, { type: 'risks', userId, projectId: id });
    } catch (err) {
      next(err);
    }
  }

  async executiveSummaryPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const output = await reportService.renderExecutiveSummaryPdf(id, userId, getIp(req));
      await sendAndArchive(res, output, { type: 'executive-summary', userId, projectId: id });
    } catch (err) {
      next(err);
    }
  }

  async madurezCosoPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const output = await reportService.renderMadurezCosoPdf(id, userId, getIp(req));
      await sendAndArchive(res, output, { type: 'madurez-coso', userId, projectId: id });
    } catch (err) {
      next(err);
    }
  }

  async mapaRiesgosPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const output = await reportService.renderMapaRiesgosPdf(id, userId, getIp(req));
      await sendAndArchive(res, output, { type: 'mapa-riesgos', userId, projectId: id });
    } catch (err) {
      next(err);
    }
  }

  async tableroKriPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const output = await reportService.renderTableroKriPdf(id, userId, getIp(req));
      await sendAndArchive(res, output, { type: 'tablero-kri', userId, projectId: id });
    } catch (err) { next(err); }
  }

  async deficienciasCgrPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const output = await reportService.renderDeficienciasCgrPdf(id, userId, getIp(req));
      await sendAndArchive(res, output, { type: 'deficiencias-cgr', userId, projectId: id });
    } catch (err) { next(err); }
  }

  async comparativoPortafolioPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const body = req.body as { projectIds: string[] };
      const output = await reportService.renderComparativoPortafolioPdf(body.projectIds, userId, getIp(req));
      await sendAndArchive(res, output, { type: 'comparativo-portafolio', userId, projectId: null });
    } catch (err) { next(err); }
  }

  async evolucionClientePdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const output = await reportService.renderEvolucionClientePdf(id, userId, getIp(req));
      await sendAndArchive(res, output, { type: 'evolucion-cliente', userId, projectId: null });
    } catch (err) { next(err); }
  }

  async ejecutivoVisualPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const output = await reportService.renderEjecutivoVisualPdf(id, userId, getIp(req));
      await sendAndArchive(res, output, { type: 'ejecutivo-visual', userId, projectId: id });
    } catch (err) { next(err); }
  }

  async coberturaAvancePdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const output = await reportService.renderCoberturaAvancePdf(id, userId, getIp(req));
      await sendAndArchive(res, output, { type: 'cobertura-avance', userId, projectId: id });
    } catch (err) { next(err); }
  }

  async cgrExecutivePdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const output = await reportService.renderCGRExecutivePdf(id, userId, getIp(req));
      await sendAndArchive(res, output, { type: 'cgr-executive', userId, projectId: id });
    } catch (err) {
      next(err);
    }
  }

  async cgrAnalyticalPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const output = await reportService.renderCGRAnalyticalPdf(id, userId, getIp(req));
      await sendAndArchive(res, output, { type: 'cgr-analytical', userId, projectId: id });
    } catch (err) {
      next(err);
    }
  }

  async planillaDisenio(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const output = await reportService.renderPlanillaDisenio(id, userId, getIp(req));
      await sendAndArchive(res, output, { type: 'planilla-disenio', userId, projectId: id });
    } catch (err) {
      next(err);
    }
  }

  async planillaFuncionamiento(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const output = await reportService.renderPlanillaFuncionamiento(id, userId, getIp(req));
      await sendAndArchive(res, output, { type: 'planilla-funcionamiento', userId, projectId: id });
    } catch (err) {
      next(err);
    }
  }

  async consolidatedPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const body = req.body as { projectIds: string[] };
      const output = await reportService.renderConsolidatedPdf(body.projectIds, userId, getIp(req));
      await sendAndArchive(res, output, { type: 'consolidated', userId, projectId: null });
    } catch (err) {
      next(err);
    }
  }

  // ── Historial de informes emitidos ──
  async history(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
      const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
      const limit = req.query.limit ? Number(req.query.limit) : 25;
      const { userId, role } = getUser(req);
      const result = await reportService.listReportHistory({ projectId, cursor, limit, userId, role });
      res.json(successResponse(result, 'Historial de informes obtenido'));
    } catch (err) {
      next(err);
    }
  }

  async downloadHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      const rec = await reportService.getReportRecord(req.params.id as string, userId, role);
      const stream = createReadStream(rec.filePath);
      stream.on('error', (streamErr: NodeJS.ErrnoException) => {
        stream.destroy();
        if (res.headersSent) {
          res.destroy(streamErr);
          return;
        }
        next(
          streamErr.code === 'ENOENT'
            ? AppError.notFound('El archivo del informe ya no está disponible')
            : streamErr,
        );
      });
      stream.once('open', () => {
        res.setHeader('Content-Type', rec.format === 'xlsx'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${rec.fileName.replace(/[^A-Za-z0-9._ -]/g, '_')}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        stream.pipe(res);
      });
    } catch (err) {
      next(err);
    }
  }
}

export const reportController = new ReportController();
