<script lang="ts">
  import { Separator } from "@ui-sdk/svelte/separator";
  let { orientation = "horizontal", decorative: _d, ...rest }: { orientation?: "horizontal" | "vertical"; decorative?: boolean } & Record<string, unknown> = $props();
</script>
<Separator {orientation} {...rest} />
