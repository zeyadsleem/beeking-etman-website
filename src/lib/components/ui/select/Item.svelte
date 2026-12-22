<script lang="ts">
  import { SelectItem } from "@ui-sdk/svelte/select";
  let { value, label, children, ...rest }: { value: string; label?: string; children?: import("svelte").Snippet } & Record<string, unknown> = $props();
</script>
<SelectItem {value} {label} {...rest}>
  {#if children}{@render children()}{:else}{label ?? value}{/if}
</SelectItem>
