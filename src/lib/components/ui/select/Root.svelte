<script lang="ts">
  import { Select } from "@ui-sdk/svelte/select";
  let { value, onValueChange, items, children, type: _type, ...rest }: {
    value?: string; onValueChange?: (v: string | null) => void;
    items?: { value: string; label: string }[]; children: import("svelte").Snippet; type?: string;
  } & Record<string, unknown> = $props();
</script>
<Select {items} {value} onValueChange={(v: unknown) => onValueChange?.(typeof v === "string" ? v : null)} {...rest}>
  {@render children()}
</Select>
