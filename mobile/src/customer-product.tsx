import { productDescription } from '@lingdian/common';
import { selectionGroupsForSku, selectionLimits, type ProductRecordContract } from '@lingdian/contracts';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { assetUrl, humanError } from './api';
import { useCart } from './cart';
import { Quantity } from './cart-quantity';
import type { CartLine } from './cart-state';
import { useWorkspace } from './context';
import { money } from './format';
import { availableModes, useMenu } from './menu';
import { ProductPhoto } from './product-photo';
import { Badge, Button, Chip, Empty, ErrorLine, layout, Page, ScreenSkeleton, Section } from './ui';

export function Product({ id, storeId, menuStoreId, editLineId }: { id: string; storeId: string; menuStoreId?: string; editLineId?: string }) {
  const { back } = useWorkspace();
  const menu = useMenu({ storeId: menuStoreId });
  const cart = useCart(storeId);
  const product = useMemo(() => {
    if (menu.data?.store.id !== storeId) return;
    for (const category of menu.data.categories) {
      const item = category.products.find((item) => item.id === id);
      if (item) return item;
    }
  }, [menu.data, storeId, id]);
  if (menu.isPending) return <ScreenSkeleton inset variant="detail" />;
  if (!product) return <Empty title="商品已下架或不可用" />;
  if (editLineId && !cart.ready) return cart.loadFailed
    ? <Empty title="暂时无法恢复购物袋" action="重试" onAction={cart.load} />
    : <ScreenSkeleton inset label="正在恢复购物袋…" variant="menu" />;
  const editing = editLineId ? cart.lines.find((line) => line.id === editLineId && line.storeId === storeId
    && (line.productId ? line.productId === id : product.skus.some((sku) => sku.id === line.skuId))) : undefined;
  if (editLineId && !editing) return <Empty title="购物袋中的商品已变化" action="返回结算" onAction={back} />;
  return <ProductForm product={product} editing={editing}
    open={menu.data?.store.status.toUpperCase() === 'OPEN' && availableModes(menu.data.store).length > 0} />;
}

function ProductForm({ product, open, editing }: { product: ProductRecordContract; open: boolean; editing?: CartLine }) {
  const cart = useCart(product.store_id);
  const { back, show } = useWorkspace();
  const variants = product.skus.filter((sku) => sku.is_active);
  const [skuId, setSkuId] = useState(() => variants.find((sku) => sku.id === editing?.skuId)?.id
    ?? variants.find((sku) => sku.is_default)?.id ?? variants[0]?.id ?? '');
  const [newQuantity, setQuantity] = useState(1);
  const quantity = editing?.quantity ?? newQuantity;
  const [selected, setSelected] = useState<Record<string, string[]>>(() => {
    const choices: Record<string, string[]> = {};
    for (const selection of editing?.selections ?? []) (choices[selection.selectionGroupId] ??= []).push(selection.selectionOptionId);
    return choices;
  });
  const [error, setError] = useState<string>();
  const sku = variants.find((variant) => variant.id === skuId) ?? (editing ? undefined : variants[0]);
  const groups = selectionGroupsForSku(product, sku?.id);
  const labels: string[] = [];
  const selections: CartLine['selections'] = [];
  let cents = Math.round((sku?.price ?? product.price) * 100);
  let validation: string | undefined;
  const groupChoices = groups.map((group) => {
    const choices = group.options.filter((option) => option.is_active);
    const { min, max } = selectionLimits(group);
    const defaults = editing ? [] : choices.filter((option) => option.is_default).slice(0, max);
    const active = (selected[group.id] ?? defaults.map((option) => option.id)).filter((optionId) => choices.some((option) => option.id === optionId));
    if (active.length < min) validation ??= `${group.name}至少选择 ${min} 项。`;
    if (active.length > max) validation ??= `${group.name}最多选择 ${max} 项。`;
    for (const option of choices.filter((choice) => active.includes(choice.id))) {
      cents += Math.round(option.price_delta * 100);
      labels.push(option.name);
      selections.push({ selectionGroupId: group.id, selectionOptionId: option.id });
    }
    return { group, choices, active, min, max };
  });
  const description = productDescription(product.description);
  const hasUnavailableChoices = groupChoices.some(({ choices, min }) => choices.length < min);
  const canOrder = open && !!sku && product.status === 'ACTIVE' && !hasUnavailableChoices;
  return <Page footer={canOrder && <View style={[layout.split, styles.wrap]}>
    {editing ? <Text style={layout.strong}>{quantity} 件</Text> : <Quantity quantity={quantity} min={1} onChange={setQuantity} />}
    <Button label={`${money(cents * quantity / 100)} ${editing ? '保存规格' : '加入购物袋'}`} disabled={!cart.ready} onPress={() => {
      if (validation) return setError(validation);
      if (!sku || !Number.isSafeInteger(cents) || cents < 0 || cents > 9_999_999_999) return setError('当前规格暂时无法购买。');
      try {
        const selection = {
          storeId: product.store_id, productId: product.id, skuId: sku.id, variantName: sku.sku_name,
          productName: product.name, image: assetUrl(product.image_url), cents, selections, options: labels,
        };
        if (editing) cart.replace(editing.id, selection);
        else cart.add({ ...selection, quantity });
        show(editing ? '已更新规格' : '已加入购物袋');
        back();
      } catch (error) { setError(humanError(error)); }
    }} />
  </View>}>
    {!editing && <ProductPhoto uri={assetUrl(product.image_url)} style={styles.productHero} />}
    <View style={layout.split}><Text style={[layout.heading, layout.flex]}>{product.name}</Text><Text style={layout.price}>{money(cents / 100)}</Text></View>
    {!!description && <Text style={layout.body}>{description}</Text>}
    {!canOrder && <Badge label={!open ? '门店暂停接单' : hasUnavailableChoices ? '必选项暂不可用' : '暂不可购买'} tone="amber" />}
    {(variants.length > 1 || (editing && variants.length > 0)) && <Section title="选择规格"><View style={styles.wrap}>{variants.map((variant) => <Chip
      key={variant.id} label={`${variant.sku_name} ${money(variant.price)}`} selected={variant.id === sku?.id}
      onPress={() => { setSkuId(variant.id); if (!editing) setSelected({}); setError(undefined); }} />)}</View></Section>}
    {groupChoices.map(({ group, choices, active, min, max }) => <Section key={group.id} title={group.name}
      accessory={<Text style={layout.muted}>{min > 0 ? `至少选 ${min} 项 · ` : ''}最多选 {max} 项</Text>}>
      <View style={styles.wrap}>{choices.map((item) => <Chip key={item.id}
        label={item.price_delta ? `${item.name} ${item.price_delta > 0 ? '+' : '−'}${money(Math.abs(item.price_delta))}` : item.name}
        selected={active.includes(item.id)} onPress={() => {
          setError(undefined);
          if (active.includes(item.id)) {
            setSelected({ ...selected, [group.id]: active.filter((optionId) => optionId !== item.id) });
          } else if (max === 1) {
            setSelected({ ...selected, [group.id]: [item.id] });
          } else if (active.length < max) {
            setSelected({ ...selected, [group.id]: [...active, item.id] });
          } else setError(`${group.name}最多选择 ${max} 项。`);
        }} />)}</View>
    </Section>)}
    <ErrorLine message={error ?? (cart.loadFailed ? '暂时无法恢复购物袋。' : undefined)} />
    {cart.loadFailed && <Button label="重新加载购物袋" variant="secondary" onPress={cart.load} />}
  </Page>;
}

const styles = StyleSheet.create({
  productHero: { width: '100%', height: 233, borderRadius: 18 },
  wrap: { flexDirection: 'row', gap: 7, flexWrap: 'wrap' },
});
