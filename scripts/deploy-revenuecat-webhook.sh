#!/usr/bin/env bash
# Deploy RevenueCat webhook to Supabase Edge Functions.
# Run once from project root after: npx supabase login

set -euo pipefail

PROJECT_REF="xikwanxhrndjlpkoljpn"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "==> Deploying revenuecat-webhook to Supabase ($PROJECT_REF)"

if ! npx supabase projects list 2>/dev/null | grep -q "$PROJECT_REF"; then
  echo ""
  echo "Not logged in. Run first:"
  echo "  npx supabase login"
  echo ""
  exit 1
fi

if [[ -z "${REVENUECAT_WEBHOOK_SECRET:-}" ]]; then
  echo ""
  echo "Set a webhook secret first (use the same value in RevenueCat):"
  echo '  export REVENUECAT_WEBHOOK_SECRET="paste-a-long-random-string-here"'
  echo ""
  echo "Then re-run this script."
  exit 1
fi

echo "==> Setting Edge Function secrets..."
npx supabase secrets set \
  REVENUECAT_WEBHOOK_SECRET="$REVENUECAT_WEBHOOK_SECRET" \
  --project-ref "$PROJECT_REF"

echo "==> Deploying function..."
npx supabase functions deploy revenuecat-webhook --project-ref "$PROJECT_REF"

echo ""
echo "Done. Webhook URL:"
echo "  https://${PROJECT_REF}.supabase.co/functions/v1/revenuecat-webhook"
echo ""
echo "In RevenueCat → Integrations → Webhooks:"
echo "  Authorization header: Bearer \$REVENUECAT_WEBHOOK_SECRET"
echo ""
echo "Note: Opening the URL in a browser (GET) will fail — RevenueCat sends POST only."
