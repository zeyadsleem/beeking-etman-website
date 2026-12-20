<script lang="ts">
  import { formatEGP } from "#lib/currency.ts";
  import type { Lang } from "#lib/i18n/messages.ts";

  let { amount, lang = "ar", className = "" }: { amount: number; lang?: Lang; className?: string } = $props();
</script>

<span class="bidi-isolate {className}">{formatEGP(amount, lang)}</span>
