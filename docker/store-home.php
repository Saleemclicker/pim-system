<?php
// Builds the storefront homepage. Run: npm run woo:home  (idempotent, safe to re-run).
// Creates/updates a "Home" page, makes it the static front page, and installs store-home.css
// as the site's Additional CSS.

$check = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
$icons = array(
  'star'   => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/></svg>',
  'truck'  => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 3h15v13H1zM16 8h4l3 3v5h-7z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>',
  'return' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  'lock'   => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  'chat'   => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  'bag'    => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
);
$art = array(
  'a' => '<svg class="pm-cat-art" viewBox="0 0 100 100" fill="currentColor"><path d="M30 10 10 25l10 15 10-6v56h40V34l10 6 10-15L70 10c-4 8-10 12-20 12S34 18 30 10z"/></svg>',
  'b' => '<svg class="pm-cat-art" viewBox="0 0 100 100" fill="currentColor"><path d="M20 30h50v38a14 14 0 0 1-14 14H34a14 14 0 0 1-14-14zM70 38h8a10 10 0 0 1 0 28h-8v-8h8a2 2 0 0 0 0-12h-8z"/></svg>',
  'c' => '<svg class="pm-cat-art" viewBox="0 0 100 100" fill="currentColor"><path d="M30 38h40l8 52H22zM38 38v-6a12 12 0 0 1 24 0v6h-6v-6a6 6 0 0 0-12 0v6z"/></svg>',
);

$home = esc_url(home_url('/'));
$html = <<<HTML
<div class="pm-home">

<section class="pm-hero">
  <div>
    <span class="pm-eyebrow">New season &middot; Just landed</span>
    <h1>Upgrade your <em>everyday</em> essentials</h1>
    <p>Quality basics, cosy hoodies and kitchen favourites, curated in one place and kept up to date straight from our product catalog.</p>
    <div class="pm-hero-actions">
      <a class="pm-btn pm-btn--green" href="{$home}shop/">Shop now &rarr;</a>
      <a class="pm-link" href="#categories">Browse categories</a>
    </div>
  </div>
  <div class="pm-hero-art" aria-hidden="true">
    <div class="pm-orb"></div>
    <div class="pm-card-glass"><div class="pm-ico">{$icons['star']}</div><div><b>Customer favourites</b><span>Our top-rated picks</span></div></div>
    <div class="pm-card-glass"><div class="pm-ico">{$icons['truck']}</div><div><b>Free shipping</b><span>On orders over \$50</span></div></div>
    <div class="pm-card-glass"><div class="pm-ico">{$icons['return']}</div><div><b>30-day returns</b><span>No questions asked</span></div></div>
  </div>
</section>

<section class="pm-trust">
  <div><span class="pm-ico">{$icons['truck']}</span><p style="margin:0"><b>Fast delivery</b><span>Ships in 1-2 days</span></p></div>
  <div><span class="pm-ico">{$icons['return']}</span><p style="margin:0"><b>Easy returns</b><span>30-day window</span></p></div>
  <div><span class="pm-ico">{$icons['lock']}</span><p style="margin:0"><b>Secure checkout</b><span>Protected payments</span></p></div>
  <div><span class="pm-ico">{$icons['chat']}</span><p style="margin:0"><b>Friendly support</b><span>We reply fast</span></p></div>
</section>

<section id="categories">
  <div class="pm-head"><h2>Shop by category</h2><a href="{$home}shop/">View all &rarr;</a></div>
  <div class="pm-cats">
    <a class="pm-cat pm-cat--a" href="{$home}product-category/demo-apparel/">{$art['a']}<h3>Apparel</h3><span>Tees, hoodies &amp; more</span></a>
    <a class="pm-cat pm-cat--b" href="{$home}product-category/demo-home-kitchen/">{$art['b']}<h3>Home &amp; Kitchen</h3><span>Everyday objects, made well</span></a>
    <a class="pm-cat pm-cat--c" href="{$home}shop/">{$art['c']}<h3>Bags &amp; Bundles</h3><span>Totes and gift sets</span></a>
  </div>
</section>

<section class="pm-products">
  <div class="pm-head"><h2>Featured products</h2><a href="{$home}shop/">See everything &rarr;</a></div>
  [products limit="8" columns="4" orderby="date" order="DESC" visibility="visible"]
</section>

<section class="pm-promo">
  <div>
    <span class="pm-eyebrow">Limited offer</span>
    <h2>Bundle up and save on your first order</h2>
    <p>Pick the Starter Bundle and get the essentials together at a better price.</p>
  </div>
  <a class="pm-btn" href="{$home}shop/">Shop the bundle &rarr;</a>
</section>

</div>
HTML;

$content = "<!-- wp:html -->\n" . $html . "\n<!-- /wp:html -->";

$existing = get_page_by_path('home');
$args = array('post_title' => 'Home', 'post_name' => 'home', 'post_status' => 'publish', 'post_type' => 'page', 'post_content' => $content);
if ($existing) { $args['ID'] = $existing->ID; $id = wp_update_post($args); } else { $id = wp_insert_post($args); }

update_post_meta($id, '_wp_page_template', 'page-no-title');
update_option('show_on_front', 'page');
update_option('page_on_front', $id);

$css = file_get_contents(__DIR__ . '/store-home.css');
wp_update_custom_css_post($css, array('stylesheet' => get_stylesheet()));

echo "Home page #$id is the front page; CSS installed.\n";
