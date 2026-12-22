<script lang="ts">
  import { SelectValue } from "@ui-sdk/svelte/select";
  // Legacy bits-ui snippet contract accepted for compatibility; UI SDK
  // SelectValue renders the selected label from the root `items` data.
  let { children: _children }: { children?: import("svelte").Snippet<[{ selection: { type: string; selected?: { label: string } }; placeholder: string }]> } = $props();
</script>
<span class="flex items-center gap-3">
  <SelectValue />
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true" class="shrink-0">
    <path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
</span>
