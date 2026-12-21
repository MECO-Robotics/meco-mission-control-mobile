import { randomUUID } from "expo-crypto";
import { useEffect, useMemo, useState } from "react";
import { Text } from "../../i18n";
import { purchaseRetry, type PurchaseDelivery } from "../../services/stockMovementRetry";
import type { Material, PurchaseItem, PurchaseReceipt } from "../../types/domain";
import { ActionButton } from "../../ui/ActionButton";
import { EditorModal, ModalField } from "../../ui/ui";
import type { AppScreenProps } from "../types";
import { purchaseQuantities, receiptPreview } from "./purchaseQuantities";

type Props = Pick<AppScreenProps, "mutate"> & {
  item: PurchaseItem;
  material?: Material;
  owner: string;
  compact?: boolean;
};

export function ReceivePurchase(props: Props) {
  const { item, owner } = props;
  const [editing, setEditing] = useState(false);
  const { remaining } = purchaseQuantities(item);
  if (!remaining || item.sourceReference || item.approvalStatus !== "approved" ||
      !["ordered", "shipped", "delivered"].includes(item.orderStatus)) return null;
  const label = `Receive · ${item.title} · ${item.purchaseOrderNumber || item.trackingNumber || item.id} · ${remaining} remaining`;
  return <>
    <ActionButton accessibilityRole="button" accessibilityLabel={label} variant="quick" responsiveStyles={{}} onPress={() => setEditing(true)}>
      {props.compact ? `Receive ${remaining}` : label}
    </ActionButton>
    {editing && <ReceiptEditor key={JSON.stringify([owner, item.id])} {...props} remaining={remaining} close={() => setEditing(false)} />}
  </>;
}

function ReceiptEditor({ item, owner, mutate, material, remaining, close }: Props & { remaining: number; close: () => void }) {
  const journal = useMemo(() => purchaseRetry(owner, item.id), [owner, item.id]);
  const [previous, setPrevious] = useState<PurchaseDelivery | null>();
  const [quantity, setQuantity] = useState(String(Math.min(1000, remaining)));
  const [packSize, setPackSize] = useState<string | null>(null);
  const { stock, quantity: amount, valid, after, outstanding, discrete } = receiptPreview(item, material, quantity, packSize);
  const fixedLocation = stock?.onHandQuantity ? stock.location.trim() : "";
  const [place, setPlace] = useState(stock?.location ?? "");
  const location = fixedLocation || place.trim();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void journal.read().then(async saved => {
      if (saved && item.receipts?.some(receipt => receipt.operationId === saved.operationId)) {
        await journal.remove(saved.operationId);
        if (active) setPrevious(null);
        return;
      }
      if (active) setPrevious(saved);
    }).catch(() => { if (active) setError("Cannot read saved receipts. Check history and reopen."); });
    return () => { active = false; };
  }, [journal, item.receipts]);

  async function save() {
    if (previous === undefined) return;
    if (!previous && (!location || location.length > 200 || !valid)) {
      setError("Check the quantity and location against this shipment.");
      return;
    }
    setError("");
    const draft = previous ?? { operationId: randomUUID(), quantity: amount, location };
    if (previous && (await journal.read())?.operationId !== previous.operationId) return close();
    const delivery = await journal.reserve(draft);
    setPrevious(delivery);
    if (delivery.operationId !== draft.operationId) return;
    let complete = false;
    const ok = await mutate<{ receipt: PurchaseReceipt; item: PurchaseItem }>(
      `/api/purchases/${encodeURIComponent(item.id)}/receipts`,
      { method: "POST", body: JSON.stringify(delivery) }, response => {
        if (response?.receipt?.operationId !== delivery.operationId || response.item?.id !== item.id) {
          throw new Error("Receipt was not confirmed.");
        }
        complete = purchaseQuantities(response.item).remaining === 0;
      });
    if (!ok) return setError("Delivery unconfirmed. Check receipt history before retrying.");
    // A closed order rejects further deliveries. Retain partial receipts until the refreshed order includes them.
    if (complete) await journal.remove(delivery.operationId);
    close();
  }

  return <EditorModal visible title={`Receive · ${item.title}`} onCancel={close} onSave={save}
    saveLabel={previous ? "Retry same receipt" : "Confirm delivery"}>
    {error && <Text accessibilityRole="alert">{error}</Text>}
    {previous ? <>
      <Text>{`Pending receipt · ${previous.quantity} at ${previous.location}`}</Text>
      <ActionButton variant="quick" responsiveStyles={{}} onPress={async () => {
        try { await journal.remove(previous.operationId); close(); }
        catch { setError("Could not remove the saved receipt."); }
      }}>I checked history · Discard retry</ActionButton>
    </> : previous === null ? <>
      {stock && <>
        <Text>{stock.name} · {remaining} {stock.unit} remaining on order</Text>
        <ActionButton variant="quick" responsiveStyles={{}} onPress={() => {
          setQuantity("");
          setPackSize(packSize === null ? "" : null);
          setError("");
        }}>{packSize === null ? "Count full packs" : "Enter units instead"}</ActionButton>
      </>}
      <ModalField label={packSize === null ? (discrete ? "Whole units received" : "Quantity received") : "Packs received"} placeholder="Actual delivery"
        keyboardType={packSize === null && !discrete ? "decimal-pad" : "number-pad"} value={quantity} onChangeText={setQuantity} />
      {packSize !== null && <ModalField label="Units per pack" placeholder="Check package label"
        keyboardType="number-pad" value={packSize} onChangeText={setPackSize} />}
      {stock && valid && <>
        <Text accessibilityLiveRegion="polite">Receive {amount} {stock.unit} · {outstanding} remaining after receipt</Text>
        <Text>{after === null ? "On-hand count unknown" : `On hand ${stock.onHandQuantity} → ${after} ${stock.unit}`}</Text>
      </>}
      {fixedLocation ? <Text>Storage location · {fixedLocation}</Text> :
        <ModalField label="Storage location" placeholder="Shelf or bin" value={place} onChangeText={setPlace} />}
    </> : !error && <Text>Checking previous delivery…</Text>}
  </EditorModal>;
}
