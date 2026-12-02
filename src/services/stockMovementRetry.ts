import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import * as SecureStore from "expo-secure-store";

export type StockMovement = {
  operationId: string;
  movementType: "receipt" | "consumption" | "adjustment";
  quantity: number;
  adjustmentDirection?: "increase" | "decrease";
  reason: string;
  taskId?: string;
  projectId?: string;
};

// Keep read/compare/write ordered if a catalog refresh replaces an in-flight editor.
let sequence = Promise.resolve();
function ordered<T>(action: () => Promise<T>) {
  const result = sequence.then(action);
  sequence = result.then(() => undefined, () => undefined);
  return result;
}

export function stockMovementRetry(owner: string, materialId: string) {
  const key = digestStringAsync(CryptoDigestAlgorithm.SHA256, JSON.stringify([owner, materialId]))
    .then((digest) => "meco.stock-retry.v1." + digest);
  const read = async (): Promise<StockMovement | null> => {
    const raw = await SecureStore.getItemAsync(await key);
    if (raw === null) return null;
    const movement = JSON.parse(raw) as StockMovement;
    if (!movement?.operationId || !Number.isFinite(movement.quantity) || typeof movement.reason !== "string") {
      throw new Error("The saved stock movement could not be read.");
    }
    return movement;
  };
  return {
    read: () => ordered(read),
    reserve: (movement: StockMovement) => ordered(async () => {
      const existing = await read();
      if (existing) return existing;
      await SecureStore.setItemAsync(await key, JSON.stringify(movement), { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
      return movement;
    }),
    remove: (operationId: string) => ordered(async () => {
      if ((await read())?.operationId === operationId) await SecureStore.deleteItemAsync(await key);
    }),
  };
}
