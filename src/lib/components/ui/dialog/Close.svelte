<script lang="ts">
  import { DialogClose } from "@ui-sdk/svelte/dialog";
  let { children, ...rest }: { children?: import("svelte").Snippet } & Record<string, unknown> = $props();
</script>
<DialogClose {...rest}>{#if children}{@render children()}{/if}</DialogClose>
