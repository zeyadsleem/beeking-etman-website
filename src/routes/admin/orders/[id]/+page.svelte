<script lang="ts">
  import { scrollable } from "#lib/actions/scrollable.ts";
  import { enhance } from "$app/forms";
  import { Dialog } from "#lib/components/ui/index.ts";
  import { formatEGP } from "#lib/currency.ts";
  import AdminOrderStatusBadge from "#lib/components/AdminOrderStatusBadge.svelte";
  import AdminPaymentStatusBadge from "#lib/components/AdminPaymentStatusBadge.svelte";
  import Button from "#lib/components/Button.svelte";
  import SectionTitle from "#lib/components/SectionTitle.svelte";
  import { formatDate, t } from "#lib/i18n/messages.ts";
  import {
    ADMIN_PAYMENT_METHOD_LABEL_KEY,
    HOLD_EXTENSION_HOURS,
    paymentEventTypeLabelKey,
  } from "#lib/settlement/types.ts";
  import type { ActionData, PageData } from "./$types";

  let { data, form }: {
    data: Pick<
      PageData,
      | "order"
      | "items"
      | "events"
      | "settlement"
      | "reviewerLabel"
      | "transitions"
      | "customerWhatsappUrl"
      | "lang"
    >;
    form: ActionData;
  } =
    $props();
  const lang = $derived(data.lang);

  // Cancellation is terminal and restocks inventory, so it never fires from a
  // bare submit — the trigger only opens the confirmation dialog below.
  let cancelConfirmOpen = $state(false);
  let cancelError = $state<string | null>(null);

  // Mirrors the .btn-primary shape but with the clay danger tone — cancelling
  // is the one destructive transition in the lifecycle.
  const CANCEL_BUTTON_CLASS =
    "inline-flex items-center justify-center gap-2 rounded-full bg-clay-600 px-6 py-3 text-sm font-semibold text-white shadow-warm-sm transition-all duration-300 hover:-translate-y-0.5 hover:bg-clay-700 disabled:cursor-not-allowed disabled:opacity-40";
</script>

<svelte:head>
  <title>{t(lang, "admin.order.details")} — {t(lang, "brand.name")}</title>
</svelte:head>

<section class="mx-auto max-w-4xl">
  <div>
    <Button variant="ghost" href="/admin/orders" class="text-sm">
      {t(lang, "admin.order.backToList")}
    </Button>
  </div>

  <SectionTitle as="h1" className="text-4xl">{t(lang, "admin.order.details")}</SectionTitle>

  {#if form?.success}
    <p class="mt-4 text-sm font-semibold text-honey-700">{form.success}</p>
  {/if}
  {#if form?.message}
    <p role="alert" class="mt-2 text-sm font-semibold text-red-700">{form.message}</p>
  {/if}

  <div
    class="mt-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-3 rounded-2xl border border-cocoa-100 bg-parchment p-6 shadow-warm-sm"
    data-testid="admin-order-detail"
  >
    <div>
      <p class="card-title text-lg text-honey-700">{data.order.number}</p>
      <p class="mt-0.5 text-sm text-cocoa-500">{formatDate(lang, data.order.createdAt)}</p>
    </div>
    <AdminOrderStatusBadge status={data.order.status} {lang} />
    <div class="text-end">
      <span class="block text-xs font-semibold text-cocoa-400">{t(lang, "admin.orders.total")}</span>
      <span class="font-extrabold text-cocoa-900">{formatEGP(data.order.total, lang)}</span>
    </div>
    <div class="flex flex-wrap items-center gap-3">
      <Button variant="ghost" href={`/admin/orders/${data.order.id}/invoice`} class="text-sm">
        {t(lang, "admin.order.downloadInvoice")}
      </Button>
      {#if data.customerWhatsappUrl}
        <Button
          variant="ghost"
          href={data.customerWhatsappUrl}
          class="text-sm"
          data-testid="customer-whatsapp"
        >
          {t(lang, "admin.order.whatsapp")}
        </Button>
      {/if}
    </div>
  </div>

  <section
    class="mt-4 rounded-2xl border border-cocoa-100 bg-parchment p-6 text-sm text-cocoa-600 shadow-warm-sm"
    data-testid="settlement-panel"
  >
    <h2 class="headline text-xl text-cocoa-900">{t(lang, "admin.order.settlement.title")}</h2>
    <p class="mt-3">
      {#if data.order.paymentMethod}
        <span class="font-bold text-cocoa-900">{t(lang, ADMIN_PAYMENT_METHOD_LABEL_KEY[data.order.paymentMethod])}</span>
      {/if}
      {#if data.order.paymentStatus}
        <span class="ms-2 inline-flex align-middle">
          <AdminPaymentStatusBadge status={data.order.paymentStatus} {lang} />
        </span>
      {/if}
    </p>
    <p class="mt-1">
      <span class="font-bold text-cocoa-900">{t(lang, "admin.orders.total")}:</span>
      {formatEGP(data.order.total, lang)}
    </p>
    {#if data.order.paymentReference}
      <p class="mt-1">
        <span class="font-bold text-cocoa-900">{t(lang, "admin.order.settlement.reference")}:</span>
        {data.order.paymentReference}
      </p>
    {/if}
    {#if data.order.holdExpiresAt}
      <p class="mt-1">
        <span class="font-bold text-cocoa-900">{t(lang, "admin.order.settlement.holdDeadline")}:</span>
        {formatDate(lang, data.order.holdExpiresAt)}
      </p>
    {/if}
    {#if data.order.paidAt}
      <p class="mt-1">
        <span class="font-bold text-cocoa-900">{t(lang, "admin.order.settlement.paidAt")}:</span>
        {formatDate(lang, data.order.paidAt)}
      </p>
    {/if}
    {#if data.reviewerLabel}
      <p class="mt-1">
        <span class="font-bold text-cocoa-900">{t(lang, "admin.order.settlement.reviewedBy")}:</span>
        {data.reviewerLabel}
      </p>
    {/if}

    {#if data.events.length > 0}
      <h3 class="mt-4 font-bold text-cocoa-900">{t(lang, "admin.order.settlement.timeline")}</h3>
      <ul class="mt-2 space-y-1">
        {#each data.events as entry (entry.id)}
          <li>
            <span class="font-semibold">{t(lang, paymentEventTypeLabelKey(entry.type))}</span>
            <span class="text-xs text-cocoa-400"> — {formatDate(lang, entry.createdAt)}</span>
            {#if entry.reference}<span class="text-xs"> ({entry.reference})</span>{/if}
            {#if entry.note}<span class="text-xs text-cocoa-500"> — {entry.note}</span>{/if}
          </li>
        {/each}
      </ul>
    {/if}

    {#if data.settlement.canVerify || data.settlement.canReject || data.settlement.canRefund || data.settlement.canExtendHold}
      <div class="mt-4 flex flex-wrap items-start gap-4">
        {#if data.settlement.canVerify}
          <form method="POST" action="?/mark_paid" class="flex flex-wrap items-end gap-2">
            <input type="hidden" name="expectedClaimedAt" value={data.order.paymentClaimedAt ?? ""} />
            <input type="hidden" name="expectedReference" value={data.order.paymentReference ?? ""} />
            <label class="field-label">
              {t(lang, "admin.order.fieldReferenceOptional")}
              <input name="reference" class="field" maxlength="200" autocomplete="off" />
            </label>
            <label class="field-label">
              {t(lang, "admin.order.fieldNoteOptional")}
              <input name="note" class="field" maxlength="200" autocomplete="off" />
            </label>
            <Button type="submit" variant="primary">{t(lang, "admin.order.verify")}</Button>
          </form>
        {/if}
        {#if data.settlement.canReject}
          <form method="POST" action="?/reject_claim" class="flex flex-wrap items-end gap-2">
            <input type="hidden" name="expectedClaimedAt" value={data.order.paymentClaimedAt ?? ""} />
            <input type="hidden" name="expectedReference" value={data.order.paymentReference ?? ""} />
            <label class="field-label">
              {t(lang, "admin.order.fieldNote")}
              <input name="note" class="field" maxlength="200" required autocomplete="off" />
            </label>
            <Button type="submit" variant="outline">{t(lang, "admin.order.rejectClaim")}</Button>
          </form>
        {/if}
        {#if data.settlement.canRefund}
          <form method="POST" action="?/refund" class="flex flex-wrap items-end gap-2">
            <input type="hidden" name="expectedPaidAt" value={data.order.paidAt ?? ""} />
            <label class="field-label">
              {t(lang, "admin.order.fieldReason")}
              <input name="note" class="field" maxlength="200" required autocomplete="off" />
            </label>
            <label class="field-label">
              {t(lang, "admin.order.fieldRefundReference")}
              <input name="reference" class="field" maxlength="200" required autocomplete="off" />
            </label>
            <Button type="submit" variant="outline">{t(lang, "admin.order.refund")}</Button>
          </form>
        {/if}
        {#if data.settlement.canExtendHold}
          <form method="POST" action="?/extend_hold">
            <input type="hidden" name="expectedHoldExpiresAt" value={data.order.holdExpiresAt ?? ""} />
            <Button type="submit" variant="ghost">
              {t(lang, "admin.order.extendHold", { hours: HOLD_EXTENSION_HOURS })}
            </Button>
          </form>
        {/if}
      </div>
    {/if}
  </section>

  {#if data.transitions.length > 0}
    <div class="mt-4 flex flex-wrap items-center gap-3">
      {#each data.transitions as next (next)}
        <form method="POST" action="?/update">
          <input type="hidden" name="status" value={next} />
          <input type="hidden" name="expectedStatus" value={data.order.status} />
          {#if next === "cancelled"}
            <button type="button" class={CANCEL_BUTTON_CLASS} onclick={() => { cancelConfirmOpen = true; cancelError = null; }}>
              {t(lang, "admin.order.cancel")}
            </button>
          {:else if next === "confirmed"}
            <Button type="submit" variant="primary">{t(lang, "admin.order.markConfirmed")}</Button>
          {:else if next === "processing"}
            <Button type="submit" variant="primary">{t(lang, "admin.order.markProcessing")}</Button>
          {:else if next === "shipped"}
            <Button type="submit" variant="primary">{t(lang, "admin.order.markShipped")}</Button>
          {:else}
            <Button type="submit" variant="primary">{t(lang, "admin.order.markDelivered")}</Button>
          {/if}
        </form>
      {/each}
    </div>
  {/if}

  <section
    class="mt-6 space-y-2 rounded-2xl border border-cocoa-100 bg-parchment p-6 text-sm text-cocoa-600 shadow-warm-sm"
  >
    <p><span class="font-bold text-cocoa-900">{t(lang, "addresses.name")}: </span>{data.order.name}</p>
    <p>
      <span class="font-bold text-cocoa-900">{t(lang, "account.email")}: </span>{data.order.email}
    </p>
    <p>
      <span class="font-bold text-cocoa-900">{t(lang, "addresses.phone")}: </span>{data.order.phone}
    </p>
    <p>
      <span class="font-bold text-cocoa-900">{t(lang, "addresses.address")}: </span
      >{data.order.address}، {data.order.city}
    </p>
  </section>

  <section use:scrollable aria-label={t(lang, "admin.order.details")} class="mt-6 overflow-x-auto rounded-2xl border border-cocoa-100 bg-parchment shadow-warm-sm">
    <table class="w-full text-sm">
      <thead>
        <tr class="border-b border-cocoa-100 text-xs font-semibold text-cocoa-500">
          <th scope="col" class="px-6 py-3 text-start">{t(lang, "success.products")}</th>
          <th scope="col" class="px-6 py-3 text-start">{t(lang, "admin.order.quantity")}</th>
          <th scope="col" class="px-6 py-3 text-start">{t(lang, "admin.order.unitPrice")}</th>
          <th scope="col" class="px-6 py-3 text-end">{t(lang, "admin.orders.total")}</th>
        </tr>
      </thead>
      <tbody>
        {#each data.items as item (item.id)}
          <tr class="border-b border-cocoa-50 last:border-b-0">
            <td class="px-6 py-3">
              <p class="font-medium text-cocoa-800">{item.productName}</p>
              {#if item.variantName}
                <p class="text-xs text-cocoa-500">{item.variantName}</p>
              {/if}
            </td>
            <td class="px-6 py-3 text-cocoa-600">{item.quantity}</td>
            <td class="px-6 py-3 text-cocoa-600">{formatEGP(item.unitPrice, lang)}</td>
            <td class="px-6 py-3 text-end font-semibold text-cocoa-900">
              {formatEGP(item.unitPrice * item.quantity, lang)}
            </td>
          </tr>
        {/each}
      </tbody>
      <tfoot>
        <tr class="border-t border-cocoa-200">
          <td colspan="3" class="px-6 py-4 text-end font-extrabold text-cocoa-900">
            {t(lang, "admin.orders.total")}
          </td>
          <td class="px-6 py-4 text-end font-extrabold text-cocoa-900">
            {formatEGP(data.order.total, lang)}
          </td>
        </tr>
      </tfoot>
    </table>
  </section>
</section>

<Dialog.Root bind:open={cancelConfirmOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="fixed inset-0 z-40 bg-cocoa-950/40 backdrop-blur-sm" />
    <Dialog.Content
      class="fixed inset-x-4 top-1/2 z-50 mx-auto max-h-[90dvh] w-auto max-w-sm -translate-y-1/2 overflow-y-auto rounded-2xl border border-cocoa-100 bg-parchment p-6 shadow-warm-lg focus:outline-none"
      data-testid="cancel-confirm-dialog"
    >
      <Dialog.Title class="headline text-xl text-cocoa-900">
        {t(lang, "admin.order.cancel")}
      </Dialog.Title>
      <Dialog.Description class="sr-only">{data.order.number}</Dialog.Description>
      <p class="mt-3 text-sm text-cocoa-700">{t(lang, "admin.order.confirmCancel")}</p>
      {#if cancelError}
        <p role="alert" class="mt-2 text-sm font-semibold text-red-700">{cancelError}</p>
      {/if}
      <form
        method="POST"
        action="?/update"
        use:enhance={() => {
          return async ({ result, update }) => {
            if (result.type === "success") {
              cancelConfirmOpen = false;
              cancelError = null;
            } else if (result.type === "failure") {
              cancelError = (result.data as { message?: string })?.message ?? null;
            }
            await update();
          };
        }}
        class="mt-5 flex items-center justify-end gap-2"
      >
        <input type="hidden" name="status" value="cancelled" />
          <input type="hidden" name="expectedStatus" value={data.order.status} />
        <Dialog.Close class="btn-outline">{t(lang, "addresses.cancel")}</Dialog.Close>
        <Button type="submit" variant="primary">{t(lang, "admin.order.cancel")}</Button>
      </form>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
