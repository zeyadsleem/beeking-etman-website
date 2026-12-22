<script lang="ts">
  import { DialogBackdrop } from "@ui-sdk/svelte/dialog";
  let { children, ...rest }: { children?: import("svelte").Snippet } & Record<string, unknown> = $props();
</script>
<DialogBackdrop {...rest}>{#if children}{@render children()}{/if}</DialogBackdrop>
