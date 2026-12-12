import type { ServiceMode, StoreSummary } from "@/types/store";
import type { UserAddress } from "@lingdian/contracts";

export type AddressSelection = Pick<UserAddress, "id" | "updatedAt">;

export function reviewDeliveryAddress(
  selected?: AddressSelection, list?: UserAddress[],
): { address?: UserAddress; issue?: string } {
  if (!selected || !list) return {};
  const address = list.find(({ id }) => id === selected.id);
  if (!address) return { issue: "收货地址已删除，请重新选择" };
  if (address.updatedAt !== selected.updatedAt) return { issue: "收货地址已更新，请重新选择" };
  return { address };
}

export function canCheckout(cart: { itemCount: number }): boolean {
  return cart.itemCount > 0
}

export function canSubmitCheckout(input: {
  itemCount: number;
  serviceMode: ServiceMode;
  addressId?: string;
  store: StoreSummary | null;
}): boolean {
  if (input.itemCount < 1) return false;
  if (input.store?.businessStatus !== "open" || !input.store.supportModes.includes(input.serviceMode)) return false;
  return input.serviceMode !== "delivery" || Boolean(input.addressId);
}
