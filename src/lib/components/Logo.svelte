<script lang="ts">
  let { alt, class: klass = "", onDark = false }: { alt: string; class?: string; onDark?: boolean } = $props();
</script>

<img
  src="/images/logo.png"
  {alt}
  draggable="false"
  class={`select-none object-contain brand-logo ${onDark ? "brand-logo-on-dark" : ""} ${klass}`}
/>

<style>
  /* The transparent raster stays the single source for header, footer and admin.
     No recolor filter: the mark renders in its own sampled gold (#d0990b),
     which is also the theme's --color-brand, on light and dark grounds alike. */
</style>
