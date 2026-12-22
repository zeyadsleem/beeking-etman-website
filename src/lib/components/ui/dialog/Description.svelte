<script lang="ts">
  import { DialogDescription } from "@ui-sdk/svelte/dialog";
  let { children, ...rest }: { children?: import("svelte").Snippet } & Record<string, unknown> = $props();
</script>
<DialogDescription {...rest}>{#if children}{@render children()}{/if}</DialogDescription>
