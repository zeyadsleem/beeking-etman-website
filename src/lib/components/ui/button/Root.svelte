<script lang="ts">
  // Plain actions use a native button/link (UI SDK docs: native is enough
  // for a plain click handler; its Button adds pending-state behavior we
  // do not need here and it broke browser-mode component tests).
  let { href, type, disabled, children, ...rest }: {
    href?: string; type?: "button" | "submit" | "reset"; disabled?: boolean;
    children: import("svelte").Snippet;
  } & Record<string, unknown> = $props();
</script>
{#if href}
  <a {href} {...rest}>{@render children()}</a>
{:else}
  <button {type} {disabled} {...rest}>{@render children()}</button>
{/if}
