#!/bin/sh
# One-shot WordPress + WooCommerce bootstrap. Idempotent: safe to re-run.
set -e
cd /var/www/html

echo "Waiting for WordPress files + database..."
i=0
until [ -f wp-config.php ] && php -r 'exit(@mysqli_connect("db","wordpress","wordpress","wordpress") ? 0 : 1);'; do
  i=$((i+1)); [ $i -gt 60 ] && echo "timeout" && exit 1
  sleep 3
done

if ! wp core is-installed 2>/dev/null; then
  wp core install --url="http://localhost:8088" --title="PIM Demo Store" \
    --admin_user=admin --admin_password=admin --admin_email=admin@example.com --skip-email
fi

# Latest WooCommerce needs the latest WordPress core
wp core update
wp core update-db

wp plugin is-installed woocommerce || wp plugin install woocommerce
wp plugin activate woocommerce

wp rewrite structure '/%postname%/' --hard
wp option update woocommerce_currency USD
wp option update woocommerce_coming_soon no
wp option update woocommerce_store_pages_only no
wp option update woocommerce_onboarding_profile '{"skipped":true}' --format=json || true
# Create shop/cart/checkout pages if missing
wp wc tool run install_pages --user=admin >/dev/null 2>&1 || true

# Create a Read/Write REST API key for the PIM (prints it once)
if [ "${CREATE_KEY:-1}" = "1" ]; then
  wp eval '
    $ck = "ck_" . wc_rand_hash();
    $cs = "cs_" . wc_rand_hash();
    global $wpdb;
    $wpdb->insert($wpdb->prefix . "woocommerce_api_keys", array(
      "user_id" => 1, "description" => "PIM (auto)", "permissions" => "read_write",
      "consumer_key" => wc_api_hash($ck), "consumer_secret" => $cs,
      "truncated_key" => substr($ck, -7),
    ));
    echo "WOO_CONSUMER_KEY=$ck\nWOO_CONSUMER_SECRET=$cs\n";
  '
fi
echo "WooCommerce ready at http://localhost:8088  (admin / admin)"
