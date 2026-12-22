<script lang="ts">
  let { ratio = 1, children, class: cls = "", ...rest }: { ratio?: number; children: import("svelte").Snippet; class?: string } & Record<string, unknown> = $props();
</script>
<div class={cls} style="aspect-ratio: {ratio};" {...rest}>{@render children()}</div>
