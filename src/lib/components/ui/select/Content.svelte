<script lang="ts">
  import { SelectContent } from "@ui-sdk/svelte/select";
  let { children, class: cls = "", sideOffset: _s, align: _a, ...rest }: { children: import("svelte").Snippet; class?: string; sideOffset?: number; align?: string } & Record<string, unknown> = $props();
  const classes = $derived(cls.replace("var(--bits-select-anchor-width)", "var(--anchor-width)"));
</script>
<SelectContent class={classes} {...rest}>{@render children()}</SelectContent>
