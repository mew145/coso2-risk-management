import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

/**
 * Términos de Servicio — Delta Consult.
 * NOTA: Texto base. Antes de producción, validar con abogado.
 */
export default function TermsOfService() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-12">
      <Link
        to="/login"
        className="mb-6 inline-flex items-center gap-1.5 text-[13px] text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]"
      >
        <ArrowLeft className="size-4" />
        Volver
      </Link>

      <article className="prose prose-sm dark:prose-invert max-w-none">
        <h1 className="text-[24px] font-semibold text-[var(--ds-fg)]">Términos de Servicio</h1>
        <p className="text-[12px] text-[var(--ds-fg-muted)]">
          Última actualización: 2026-05-20 · Delta Consult Ltda. (Bolivia)
        </p>

        <Section title="1. Aceptación de los términos">
          <p>
            Al acceder y utilizar el Sistema de Auditoría COSO II (en adelante "el Sistema") de
            Delta Consult Ltda., usted acepta cumplir estos términos. Si no está de acuerdo, debe
            abstenerse de utilizar el Sistema.
          </p>
        </Section>

        <Section title="2. Uso autorizado">
          <p>
            El Sistema es de uso exclusivo de auditores, consultores y personal autorizado de Delta
            Consult Ltda. El acceso se otorga mediante invitación del administrador. No se permite
            el auto-registro.
          </p>
          <p>El usuario se compromete a:</p>
          <ul className="ml-5 list-disc">
            <li>Mantener confidencial su contraseña y códigos 2FA.</li>
            <li>No compartir su cuenta con terceros.</li>
            <li>Notificar inmediatamente cualquier uso no autorizado.</li>
            <li>Utilizar el Sistema únicamente para fines profesionales legítimos.</li>
            <li>No intentar acceder a información de proyectos no asignados.</li>
            <li>No intentar comprometer la seguridad del Sistema.</li>
          </ul>
        </Section>

        <Section title="3. Confidencialidad">
          <p>
            La información manejada en el Sistema (cuestionarios, evidencias, diagnósticos, riesgos,
            KRIs) es <strong>confidencial</strong> y propiedad del cliente auditado. El usuario se
            obliga a:
          </p>
          <ul className="ml-5 list-disc">
            <li>No revelar información de proyectos a personas no autorizadas.</li>
            <li>No extraer información del Sistema fuera de procedimientos formales.</li>
            <li>Cumplir las normas de secreto profesional aplicables a auditores.</li>
          </ul>
        </Section>

        <Section title="4. Propiedad intelectual">
          <p>
            El Sistema, su código fuente, diseño, marca, contenido institucional y metodologías son
            propiedad exclusiva de Delta Consult Ltda. La información de los proyectos pertenece al
            cliente auditado correspondiente.
          </p>
        </Section>

        <Section title="5. Limitación de responsabilidad">
          <p>
            El Sistema se proporciona "como está". Delta Consult Ltda. se esfuerza por mantener
            disponibilidad y seguridad, pero no garantiza:
          </p>
          <ul className="ml-5 list-disc">
            <li>Disponibilidad 100% ininterrumpida.</li>
            <li>Ausencia total de errores en el motor experto difuso.</li>
            <li>Que los diagnósticos generados sustituyan el juicio profesional del auditor.</li>
          </ul>
          <p>
            Los reportes y diagnósticos del motor experto son <strong>herramientas de apoyo</strong>
            , no decisiones finales de auditoría. El auditor responsable del proyecto es quien
            valida y firma los hallazgos.
          </p>
        </Section>

        <Section title="6. Suspensión y terminación">
          <p>Delta Consult Ltda. puede suspender o cancelar cuentas que:</p>
          <ul className="ml-5 list-disc">
            <li>Violen estos términos.</li>
            <li>
              Intenten accesos no autorizados (5 fallos consecutivos = bloqueo temporal 15 min).
            </li>
            <li>Cesen su relación laboral o contractual con Delta Consult.</li>
          </ul>
        </Section>

        <Section title="7. Auditoría y trazabilidad">
          <p>
            Toda acción en el Sistema se registra en el log de auditoría (CREATE, UPDATE, DELETE,
            LOGIN, LOGOUT, EXPORT). Estos registros se conservan por <strong>7 años</strong> y son
            inalterables. El usuario es responsable de las acciones realizadas con su cuenta.
          </p>
        </Section>

        <Section title="8. Modificaciones">
          <p>
            Delta Consult Ltda. puede modificar estos términos. Cambios sustanciales se notificarán
            por correo electrónico con 15 días de anticipación. El uso continuado del Sistema
            implica aceptación de las modificaciones.
          </p>
        </Section>

        <Section title="9. Ley aplicable">
          <p>
            Estos términos se rigen por las leyes de Bolivia. Cualquier controversia se someterá a
            la jurisdicción de los tribunales de Bolivia.
          </p>
        </Section>

        <Section title="10. Contacto">
          <p>
            Para consultas sobre estos términos:
            <br />
            Correo:{' '}
            <a href="mailto:legal@deltaconsult.bo" className="underline">
              legal@deltaconsult.bo
            </a>
          </p>
        </Section>

        <div
          className="mt-8 rounded-lg border p-4 text-[12px] text-[var(--ds-fg-muted)]"
          style={{ borderColor: 'var(--ds-border)' }}
        >
          Al utilizar el Sistema, usted reconoce haber leído, comprendido y aceptado estos Términos
          de Servicio y la{' '}
          <Link to="/legal/privacy" className="underline text-[var(--ds-primary)]">
            Política de Privacidad
          </Link>
          .
        </div>
      </article>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="text-[16px] font-semibold text-[var(--ds-fg)]">{title}</h2>
      <div className="mt-2 text-[13px] leading-relaxed text-[var(--ds-fg-muted)]">{children}</div>
    </section>
  );
}
