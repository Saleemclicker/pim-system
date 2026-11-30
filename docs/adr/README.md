# Architecture decision records

Each record states the context, the decision and its consequences. To change a decision, add a new numbered record that supersedes the old one rather than rewriting it.

| # | Title | Summary |
|---|---|---|
| [0001](0001-pim-is-source-of-truth.md) | The PIM is the source of truth | One-time, re-runnable import, then push-only; WooCommerce edits are overwritten. |
| [0002](0002-global-attributes-only.md) | Only global attributes are managed | WooCommerce `pa_*` taxonomies with terms; local product attributes are skipped on import. |
| [0003](0003-synchronous-auto-sync.md) | Auto-sync runs synchronously on save | Push inside the save request, no queue; a failed push marks `error` and offers Retry. |
| [0004](0004-public-image-urls.md) | Images are public URLs | WooCommerce downloads them; media ids are cached to avoid re-upload. |
| [0005](0005-sku-business-key.md) | SKU is the business key | Unique SKU plus stored `wooId`, with a SKU lookup to avoid duplicates. |
| [0006](0006-trash-on-delete.md) | Trash on delete | Deleting a product moves it to the WooCommerce trash. |
| [0007](0007-completeness-gate.md) | Completeness gate | Published products must be 100% complete to be pushed. |
| [0008](0008-single-admin-jwt-session.md) | Single admin, JWT session | One password, HS256 JWT in an HttpOnly cookie, checked in middleware. |
| [0009](0009-sqlite-and-decimal-strings.md) | SQLite and decimal strings | One database file; prices kept as strings. |
| [0010](0010-oauth1-request-signing.md) | OAuth 1.0a signing | HMAC-SHA256 signed requests so plain HTTP stores work. |
| [0011](0011-isolated-test-databases.md) | Isolated test databases | `test.db` and `e2e.db`, unique prefixes, no resets. |
| [0012](0012-variation-attribute-consistency.md) | Variation and attribute consistency | Flag mismatches, block publishing, reconcile with Generate variations; never auto-delete. |
| [0013](0013-custom-fields-as-meta.md) | Custom fields as `pim_*` meta | Pushed as meta; blanked in WooCommerce when cleared or deleted. |
