<script lang="ts">
  import { SelectTrigger } from "@ui-sdk/svelte/select";
  let { children, ...rest }: { children: import("svelte").Snippet } & Record<string, unknown> = $props();
</script>
<SelectTrigger {...rest}>{@render children()}</SelectTrigger>
