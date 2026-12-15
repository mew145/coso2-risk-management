import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

/**
 * Política de Privacidad — Delta Consult.
 * NOTA: Texto base. Antes de producción, validar con abogado.
 */
export default function PrivacyPolicy() {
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
        <h1 className="text-[24px] font-semibold text-[var(--ds-fg)]">Política de Privacidad</h1>
        <p className="text-[12px] text-[var(--ds-fg-muted)]">
          Última actualización: 2026-05-20 · Delta Consult Ltda. (Bolivia)
        </p>

        <Section title="1. Responsable del tratamiento">
          <p>
            Delta Consult Ltda., con domicilio en Bolivia, es responsable del tratamiento de los
            datos personales recolectados a través del Sistema de Auditoría COSO II (en adelante,
            "el Sistema").
          </p>
        </Section>

        <Section title="2. Datos recolectados">
          <ul className="ml-5 list-disc">
            <li>Identificación: nombre completo, correo electrónico, rol corporativo.</li>
            <li>
              Autenticación: hash de contraseña, sesiones activas, IPs, tokens 2FA (cifrados).
            </li>
            <li>Avatar / foto de perfil (opcional, subida por el usuario).</li>
            <li>
              Datos OAuth si vinculó cuenta Google/Microsoft/LinkedIn (sólo identificador del
              proveedor).
            </li>
            <li>
              Registros de auditoría: cada acción del usuario en el Sistema
              (CREATE/UPDATE/DELETE/LOGIN).
            </li>
            <li>Notificaciones in-app + email enviados.</li>
          </ul>
        </Section>

        <Section title="3. Finalidad del tratamiento">
          <ul className="ml-5 list-disc">
            <li>Prestar el servicio de auditoría COSO II.</li>
            <li>Autenticar al usuario y proteger su cuenta (2FA, lockout, sesiones).</li>
            <li>Cumplir obligaciones legales de auditoría y trazabilidad.</li>
            <li>Enviar notificaciones operacionales (asignaciones, vencimientos, alertas).</li>
            <li>Generar reportes para clientes auditados.</li>
          </ul>
        </Section>

        <Section title="4. Base legal">
          <p>
            El tratamiento se basa en (i) la ejecución del contrato del cliente con Delta Consult,
            (ii) cumplimiento de obligaciones legales de auditoría (Código de Comercio Bolivia,
            normas NIA-Bolivia), y (iii) consentimiento del titular otorgado al aceptar los términos
            de uso.
          </p>
        </Section>

        <Section title="5. Conservación de datos">
          <p>
            Los datos personales se conservan mientras la cuenta esté activa. Los registros de
            auditoría se conservan por <strong>7 años</strong> contados desde su creación, conforme
            a los requisitos legales de trazabilidad de auditorías financieras en Bolivia (Código de
            Comercio art. 36; NIA-Bolivia).
          </p>
          <p>
            Detalle completo en <code>docs/DATA_RETENTION.md</code> (uso interno).
          </p>
        </Section>

        <Section title="6. Derechos del titular">
          <p>El usuario tiene derecho a:</p>
          <ul className="ml-5 list-disc">
            <li>
              <strong>Acceso</strong>: solicitar copia de todos sus datos personales. Disponible vía{' '}
              <Link to="/profile" className="underline">
                Mi Perfil → Exportar mis datos
              </Link>
              .
            </li>
            <li>
              <strong>Rectificación</strong>: corregir datos inexactos vía la sección Mi Perfil.
            </li>
            <li>
              <strong>Supresión</strong>: solicitar eliminación de su cuenta. Los registros de
              auditoría asociados se anonimizarán pero <strong>no se eliminarán</strong>
              por requerimiento legal de retención de logs.
            </li>
            <li>
              <strong>Oposición</strong>: oponerse al tratamiento por motivos legítimos (escribir a
              privacidad@deltaconsult.bo).
            </li>
            <li>
              <strong>Portabilidad</strong>: recibir sus datos en formato JSON estructurado (mismo
              endpoint de exportación).
            </li>
          </ul>
        </Section>

        <Section title="7. Seguridad">
          <ul className="ml-5 list-disc">
            <li>Contraseñas almacenadas con bcrypt (cost 12).</li>
            <li>Soporte 2FA TOTP con códigos de respaldo.</li>
            <li>Cifrado TLS en tránsito.</li>
            <li>Rate limiting anti brute-force.</li>
            <li>Auditoría completa de mutaciones.</li>
            <li>Backups cifrados con retención de 7 años.</li>
          </ul>
        </Section>

        <Section title="8. Compartir con terceros">
          <p>
            Delta Consult <strong>no vende ni comparte</strong> datos personales con terceros,
            salvo:
          </p>
          <ul className="ml-5 list-disc">
            <li>
              Proveedores OAuth (Google/Microsoft/LinkedIn) cuando el usuario opta voluntariamente.
            </li>
            <li>Proveedor SMTP de correo (para envío de notificaciones).</li>
            <li>Proveedor de almacenamiento de backups (AWS S3 o equivalente).</li>
            <li>Autoridades cuando exista orden judicial o requerimiento legal.</li>
          </ul>
        </Section>

        <Section title="9. Contacto">
          <p>
            Para ejercer derechos o consultas sobre privacidad:
            <br />
            Correo:{' '}
            <a href="mailto:privacidad@deltaconsult.bo" className="underline">
              privacidad@deltaconsult.bo
            </a>
          </p>
        </Section>

        <Section title="10. Cambios en esta política">
          <p>
            Esta política puede actualizarse. Cambios sustanciales se notificarán por correo
            electrónico con 15 días de anticipación.
          </p>
        </Section>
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
