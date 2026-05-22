# DATA RETENTION POLICY — Delta Consult COSO II

> Política de retención de datos. Cumple Ley 1581 (Bolivia, protección datos personales)
> + requisitos COSO II Internal Audit (retención mínima de logs auditoría).

## Resumen ejecutivo

| Tipo de dato | Retención | Storage | Justificación |
|--------------|-----------|---------|---------------|
| Audit logs (AuditLog) | **7 años** | DB activa 2 años + cold storage 5 años | Compliance auditoría legal Bolivia |
| Sessions activas | 7 días post-expiración → delete | DB | Sin valor analítico |
| Notifications | 90 días | DB | Notificaciones antiguas no relevantes |
| Password reset tokens | 7 días post-uso/expiración → delete | DB | One-time use, no valor histórico |
| Invitation tokens | 30 días post-uso → delete | DB | Track de invitaciones recientes |
| Backups DB automáticos | 30 días local + 7 años S3 | Volume + S3 lifecycle | RPO + compliance |
| Datos personales (User) | Hasta solicitud eliminación | DB | Lo retiene mientras cuenta activa |
| Soft-deleted entities | Permanente (no purgar) | DB | Auditoría requiere historia completa |
| Files/evidencias | Permanente mientras proyecto activo | Volume `uploads/` | Evidencia COSO no se borra |

## Detalle por entidad

### Audit logs (`audit_logs`)
- **Activos en DB**: 2 años. Queries frecuentes esperan latencia <100ms.
- **Cold storage**: 2-7 años en S3 Glacier (JSON exports mensuales).
- **Borrado**: nunca. Tras 7 años marca legal Bolivia, archivo permanente off-site.
- **Limpieza periódica**: job mensual `audit-cleanup.job.ts`:
  - Identifica logs >2 años
  - Exporta a S3 (formato `audit-YYYY-MM.json.gz`)
  - Borra de DB tras verificar export OK
  - Crea AuditLog de la operación (meta-auditoría)

### Sessions (`sessions`)
- Sessions vivas: definidas por `expiresAt`.
- Job diario borra sessions con `expiresAt < now() - 7 days`.
- Audit log del logout queda en `audit_logs` para forensics.

### Notifications (`notifications`)
- Borrado automático tras 90 días.
- Job diario: `DELETE FROM notifications WHERE createdAt < now() - interval '90 days'`.
- User puede eliminar notifs manualmente vía UI antes (sin retención mínima).

### Password reset tokens
- Job diario: borra tokens con `usedAt IS NOT NULL` o `expiresAt < now() - 7 days`.

### Invitation tokens
- Job diario: borra tokens con `usedAt IS NOT NULL AND usedAt < now() - 30 days`.
- Tokens expirados pero no usados: borrar tras 30 días (sin valor).

### Backups DB
- Locales (`/app/backups`): 30 días, gestionado por `backup.job.ts` (`pruneOldBackups`).
- S3 Standard-IA: 12 semanas.
- S3 Glacier: 12 meses.
- S3 Deep Archive: 7 años (compliance Bolivia).
- Tras 7 años: revisión legal antes de eliminar.

### Datos personales del usuario
- Cuenta activa: indefinido.
- Cuenta desactivada (`isActive=false`): retenidos 1 año para reactivación.
- Solicitud explícita de eliminación (derecho al olvido GDPR / Ley 1581):
  - Endpoint `DELETE /users/me` (no implementado aún) inicia proceso:
    - Pseudonimización: `fullName='[Usuario eliminado]'`, `email='deleted-<userId>@anonymous.local'`
    - `passwordHash`, `avatarUrl`, `totpSecret` → null
    - Sessions: hard delete
    - Notifications: hard delete
    - AuditLogs: RETIENEN — anonimización del FK `userId` no procede porque audit es legal
    - Project assignments: mantener (auditoría)
  - AuditLog de la operación con `userId` original + `action='DELETE'` + `entityType='User'`.
- **NOTA legal**: imposibilitar borrar audit logs incluso ante solicitud del titular,
  por requisito de auditoría legal Bolivia. Documentar en privacy policy.

### Soft-deleted entities (Clients, Projects, Risks, KRIs, Instances)
- `deletedAt IS NOT NULL`: mantener PERMANENTE en DB.
- Razón: auditoría COSO requiere reconstruir estado histórico ante revisión legal.
- Mostrar en UI: solo entidades con `deletedAt = null`.

### Files/uploads
- Mientras `FileRecord.deletedAt IS NULL`: archivo en disco + registro DB.
- `softDelete`: archivo se elimina del disco (`fs.unlinkSync`), pero el registro queda en DB
  con `deletedAt` para trazabilidad (quién subió, cuándo).
- **Importante**: evidencias de auditoría aprobada NUNCA deben borrarse físicamente
  hasta cierre del proyecto + 7 años.

## Implementación operativa

### Jobs scheduled (existentes/pendientes)
- `backup.job.ts` ✅ → backup diario + prune >30d
- `audit-cleanup.job.ts` ⬜ → mensual, archive a S3 + delete activos >2y
- `notification-cleanup.job.ts` ⬜ → diario, delete notifs >90d
- `session-cleanup.job.ts` ⬜ → diario, delete sessions expired >7d
- `token-cleanup.job.ts` ⬜ → diario, delete reset+invite tokens usados/expirados

### Endpoints relacionados
- `GET /users/me/export` ✅ → GDPR right to access (Fase 14.3)
- `DELETE /users/me` ⬜ → GDPR right to erasure (Fase 14+ pendiente)

## Auditoría de la política

- Revisión anual obligatoria con Compliance Officer.
- Cambios requieren aprobación + AuditLog con justificación.
- Last reviewed: 2026-05-20.

## Referencias legales

- Ley 1581/2012 (Colombia) — equivalente Bolivia: ley general de protección de datos en discusión.
- Código de Comercio Bolivia art. 36: retención mínima libros contables 5 años.
- COSO II / IIA International Standards: retención logs auditoría según política firma.
- GDPR EU (referencia internacional): art. 5(1)(e) limitación retención, art. 15 derecho acceso, art. 17 derecho olvido.
