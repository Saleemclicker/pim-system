# 0004. Images are public URLs, sideloaded by WooCommerce

- **Status**: Accepted
- **Date**: 2026-11-30

## Context
Handling uploads means file storage, size limits and serving, none of which the PIM otherwise needs. The WooCommerce REST API accepts an image `src` URL and downloads ("sideloads") the file into its media library. Re-sending the same URL on every push would download the image again.

## Decision
A product image is a URL plus alt text (`ProductImage`). The mapper sends `{ src, alt }` for images that have no `wooId` yet, and `{ id, alt }` once WooCommerce has returned a media id (`packages/woo/src/mappers.ts`). After each push, `syncProduct` stores the returned media id on the image (`packages/woo/src/sync.ts`). Variation images work the same way through `imageWooId`.

## Consequences
- No file handling in the PIM.
- The URL must be reachable by the WooCommerce server (not a localhost or private address from its point of view).
- The "image" completeness check passes with any non-empty URL; it does not check that the URL resolves.
- Later pushes do not download images again. Replacing an image means changing its URL.
