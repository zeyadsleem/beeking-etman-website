<script lang="ts">
  import { SegmentedControl } from "@ui-sdk/svelte/segmented-control";
  let { value, onValueChange, children, type: _type, ...rest }: {
    value?: string; onValueChange?: (v: string) => void; children: import("svelte").Snippet; type?: string;
  } & Record<string, unknown> = $props();
</script>
<SegmentedControl {value} onValueChange={(v: unknown) => { if (typeof v === "string") onValueChange?.(v); }} {...rest}>
  {@render children()}
</SegmentedControl>
