# Copy/UX audit — excess text, badges, stats (2026-12-20)

Scope: storefront (home, hero, about, footer, products/department heroes).
Cart badge rule kept: distinct product types/lines, not total quantity
(`cartCount()` → `distinctCartCount`, unchanged).

## Implemented (low-risk copy cuts)

- Hero: removed the `{count}+ صنف وعسل` stat line (and the `productCount`
  prop) — the catalog speaks for itself; removed the third trust item
  ("sizes to suit your needs") which duplicated product pages + FAQ.
  Kept: since-1940 chip, shipping + premium-packaging trust items.
- Hero subtitle shortened AR/EN to one clause.
- Home equipment paragraph cut to one line AR/EN; FAQ answers shortened,
  FAQ intro sentence removed; editorial-strip figcaptions removed
  (images keep descriptive alt text).
- About: removed the stat strip — it showed labels with no numbers
  ("since 1940" / "happy customer" / "governorates we deliver to"),
  repeating the hero title and shipping claim. Hero subtitle and CTA
  body shortened AR/EN.
- Footer: removed the redundant "About" column (paragraph + link to
  /about, already in footer nav and contact column); grid 4→3 columns.
- Products + department PageHero: removed brand-name eyebrow
  (brand already in header/logo above it).

## Removal candidates — NOT implemented (need design/owner call)

- Home editorial strip (3 photos + captions): overlaps honey-story
  section and category imagery; removing it shortens the page a lot but
  changes the luxury rhythm. Captions already cut.
- Home honey-story banner: eyebrow + headline + "our story" link
  duplicates About; could merge into editorial strip, keep one.
- About page: vision + timeline + ecosystem + values = four text
  sections saying similar things; ecosystem cards duplicate the two
  store departments. Recommend keeping timeline + values, cutting
  ecosystem or vision in a design round.
- Category grid heading "From the hive. For the hive." + honey section
  heading + equipment heading: three poetic headings before products;
  consider plain department labels only.
- ProductCard low-stock/out-of-stock badges: keep — functional, not
  decorative. Department count badges on /products tabs: keep — they
  communicate catalog size where users filter.
- Unused i18n keys left in messages.ts (home.why*, home.rail*,
  story.ch.*, hero.titleA/B, dept descriptions): dead copy, safe to
  delete in the Kit 3 codemod round; not touched now to keep diff small.
