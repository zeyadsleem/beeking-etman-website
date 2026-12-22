<script lang="ts">
  import { DialogTitle } from "@ui-sdk/svelte/dialog";
  let { children, ...rest }: { children?: import("svelte").Snippet } & Record<string, unknown> = $props();
</script>
<DialogTitle {...rest}>{#if children}{@render children()}{/if}</DialogTitle>
