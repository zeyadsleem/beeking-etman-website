<script lang="ts">
  import { Dialog } from "@ui-sdk/svelte/dialog";
  let { open = $bindable(false), children, ...rest }: { open?: boolean; children: import("svelte").Snippet } & Record<string, unknown> = $props();
</script>
<Dialog bind:open {...rest}>{@render children()}</Dialog>
