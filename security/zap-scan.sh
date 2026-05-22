#!/usr/bin/env bash
# OWASP ZAP automated security scan — Delta Consult COSO II
#
# Uso:
#   ./security/zap-scan.sh           # baseline scan (passive, rápido)
#   ./security/zap-scan.sh full      # full scan (active, ~30min)
#
# Pre-requisitos:
#   - Docker
#   - Stack corriendo en localhost
#   - Si scan autenticado: token JWT en env ZAP_AUTH_TOKEN

set -euo pipefail

TARGET_URL="${TARGET_URL:-http://host.docker.internal:3000}"
SCAN_TYPE="${1:-baseline}"
REPORT_DIR="$(dirname "$0")/reports"
mkdir -p "$REPORT_DIR"

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
REPORT_HTML="$REPORT_DIR/zap-$SCAN_TYPE-$TIMESTAMP.html"
REPORT_JSON="$REPORT_DIR/zap-$SCAN_TYPE-$TIMESTAMP.json"

echo "═══════════════════════════════════════════════════════════"
echo "  OWASP ZAP $SCAN_TYPE scan"
echo "  Target: $TARGET_URL"
echo "  Report: $REPORT_HTML"
echo "═══════════════════════════════════════════════════════════"

# Headers de autenticación si se proveen
ZAP_HEADERS=""
if [ -n "${ZAP_AUTH_TOKEN:-}" ]; then
  ZAP_HEADERS="-z \"replacer.full_list(0).description=auth\;replacer.full_list(0).enabled=true\;replacer.full_list(0).matchtype=REQ_HEADER\;replacer.full_list(0).matchstr=Authorization\;replacer.full_list(0).regex=false\;replacer.full_list(0).replacement=Bearer $ZAP_AUTH_TOKEN\""
fi

case "$SCAN_TYPE" in
  baseline)
    # Scan pasivo: solo observa tráfico, sin atacar. ~5min.
    docker run --rm \
      --network=host \
      -v "$REPORT_DIR":/zap/wrk/:rw \
      -t ghcr.io/zaproxy/zaproxy:stable \
      zap-baseline.py \
      -t "$TARGET_URL" \
      -r "zap-baseline-$TIMESTAMP.html" \
      -J "zap-baseline-$TIMESTAMP.json" \
      -I  # no fail on warnings (manual review)
    ;;

  full)
    # Active scan: pruebas reales contra endpoints. ~30min-1h.
    # ⚠ NUNCA contra producción.
    docker run --rm \
      --network=host \
      -v "$REPORT_DIR":/zap/wrk/:rw \
      -t ghcr.io/zaproxy/zaproxy:stable \
      zap-full-scan.py \
      -t "$TARGET_URL" \
      -r "zap-full-$TIMESTAMP.html" \
      -J "zap-full-$TIMESTAMP.json" \
      -I
    ;;

  api)
    # API scan con OpenAPI spec (si existe). Pendiente generar spec.
    # docker run --rm -t ghcr.io/zaproxy/zaproxy:stable \
    #   zap-api-scan.py -t "$TARGET_URL/openapi.json" -f openapi
    echo "API scan requiere OpenAPI spec generado. Pendiente."
    exit 1
    ;;

  *)
    echo "❌ Tipo desconocido: $SCAN_TYPE"
    echo "Usage: $0 [baseline|full|api]"
    exit 1
    ;;
esac

echo ""
echo "✅ Scan terminado. Revisa: $REPORT_HTML"
echo ""
echo "Findings críticos esperados (revisar manualmente):"
echo "  - X-Frame-Options ya configurado vía Helmet ✓"
echo "  - CSP solo en prod ✓"
echo "  - Cookies HttpOnly: pendiente verificar"
echo ""
echo "Si hay findings nuevos:"
echo "  1. Triage por severidad (Critical/High/Medium/Low)"
echo "  2. Documentar aceptados con justificación en docs/SECURITY_FINDINGS.md"
echo "  3. Fix los Critical/High antes de release"
