<script lang="ts">
  import { DialogTrigger } from "@ui-sdk/svelte/dialog";
  let { children, ...rest }: { children?: import("svelte").Snippet } & Record<string, unknown> = $props();
</script>
<DialogTrigger {...rest}>{#if children}{@render children()}{/if}</DialogTrigger>
