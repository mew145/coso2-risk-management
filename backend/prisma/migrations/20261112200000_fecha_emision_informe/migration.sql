-- §7.2.2 G/CE-018 v2: fecha única de emisión de los informes Ejecutivo y Analítico. Aditiva.
ALTER TABLE "audit_projects" ADD COLUMN "fechaEmisionInforme" TIMESTAMP(3);
