<script lang="ts">
  import { DialogContent } from "@ui-sdk/svelte/dialog";
  let {
    children,
    onCloseAutoFocus,
    ...rest
  }: {
    children: import("svelte").Snippet;
    onCloseAutoFocus?: (event: { preventDefault: () => void }) => void;
  } & Record<string, unknown> = $props();

  // Translate the legacy onCloseAutoFocus contract to UI SDK finalFocus:
  // the handler may preventDefault and focus an element itself (e.g. main
  // after a resize-to-desktop close); that element becomes the final focus.
  function finalFocus(): HTMLElement | null {
    if (!onCloseAutoFocus) return null;
    let prevented = false;
    onCloseAutoFocus({
      preventDefault: () => {
        prevented = true;
      },
    });
    return prevented && document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  }
</script>

<DialogContent finalFocus={onCloseAutoFocus ? finalFocus : undefined} {...rest}>
  {@render children()}
</DialogContent>
