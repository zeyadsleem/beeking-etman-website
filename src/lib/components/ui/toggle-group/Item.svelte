<script lang="ts">
  import { SegmentedControlItem } from "@ui-sdk/svelte/segmented-control";
  let { value, children, class: cls = "", ...rest }: { value: string; children: import("svelte").Snippet; class?: string } & Record<string, unknown> = $props();
  // bits-ui used data-[state=on]; UI SDK uses data-checked.
  const classes = $derived(cls.replaceAll("data-[state=on]:", "data-checked:"));
</script>
<SegmentedControlItem {value} class={classes} {...rest}>{@render children()}</SegmentedControlItem>
