import type { ProductRecordContract, PublicMenuStore } from '@lingdian/contracts';
import { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { assetUrl, humanError } from './api';
import { useCart } from './cart';
import { CartCheckoutBar } from './cart-checkout-bar';
import { menuPurchase } from './cart-review';
import type { CartLineInput } from './cart-state';
import { useWorkspace } from './context';
import { money } from './format';
import { availableModes, useMenu } from './menu';
import { PagedList } from './operations';
import { productDescription } from '@lingdian/common';
import { ProductPhoto } from './product-photo';
import { Badge, Button, Chip, ChipRow, colors, Empty, ErrorLine, Field, layout, ListRow, ScreenSkeleton, Page } from './ui';

const MenuCard = memo(function MenuCard({ item, open, ready, quantity, onOpen, onAdd }: {
  item: ProductRecordContract; open: boolean; ready: boolean; quantity: number;
  onOpen: (id: string) => void; onAdd: (line: CartLineInput) => void;
}) {
  const description = productDescription(item.description);
  const image = assetUrl(item.image_url);
  const { price, available, quickAdd } = menuPurchase(item, image);
  const action = !available ? '售罄' : !open ? '暂停接单' : quickAdd ? '查看详情' : '选规格';
  const body = <>
    <ProductPhoto uri={image} style={styles.thumbnail} />
    <View style={[layout.flex, layout.compact]}>
      <Text style={styles.productTitle} numberOfLines={2}>{item.name}</Text>
      {!!description && <Text style={layout.muted} numberOfLines={1}>{description}</Text>}
      <View style={[layout.split, styles.wrap]}>
        <Text style={layout.price}>{money(price)}</Text>
        {quantity > 0 && <Text style={layout.muted}>已选 {quantity} 份</Text>}
      </View>
    </View>
  </>;
  const label = [item.name, money(price), action, quantity && `已选 ${quantity} 份`].filter(Boolean).join('，');
  if (!open || !quickAdd) return <Pressable accessibilityRole="button" accessibilityLabel={label}
    style={({ pressed }) => [styles.product, pressed && styles.pressed]} onPress={() => onOpen(item.id)}>
    {body}
    <View><Badge label={action} tone={available && open ? 'purple' : 'amber'} /></View>
  </Pressable>;
  return <View style={styles.product}>
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => onOpen(item.id)}
      style={({ pressed }) => [layout.horizontal, layout.flex, pressed && styles.pressed]}>
      {body}
    </Pressable>
    <Button label="加入" icon="add" disabled={!ready} style={styles.add} onPress={() => onAdd(quickAdd)}
      accessibilityLabel={`加入购物袋，${item.name}，${money(price)}`} />
  </View>;
});

export function Menu() {
  const { go, customerStoreId, show } = useWorkspace();
  const menu = useMenu({ storeId: customerStoreId });
  const storeId = menu.data?.store.id;
  const { add, lines, ready, load, loadFailed } = useCart(storeId);
  const addProduct = useCallback((line: CartLineInput) => {
    try { add(line); } catch (error) { show(humanError(error)); }
  }, [add, show]);
  const quantities = useMemo(() => {
    const counts = new Map<string, number>();
    for (const line of lines) {
      if (line.productId) counts.set(line.productId, (counts.get(line.productId) ?? 0) + line.quantity);
    }
    return counts;
  }, [lines]);
  const chooseStore = () => go({ type: 'customer-stores', currentStoreId: storeId ?? customerStoreId });
  const openProduct = useCallback((id: string) => {
    if (storeId) go({ type: 'product', id, storeId, menuStoreId: customerStoreId });
  }, [customerStoreId, go, storeId]);
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const selectedCategory = menu.data?.categories.find((item) => item.id === category);
  const products = useMemo(() => selectedCategory?.products ?? menu.data?.categories.flatMap((item) => item.products) ?? [],
    [selectedCategory, menu.data]);
  const keyword = search.trim().toLowerCase();
  const list = useMemo(() => keyword
    ? products.filter((item) => `${item.name} ${productDescription(item.description)}`.toLowerCase().includes(keyword))
    : products, [keyword, products]);

  if (menu.isPending) return <ScreenSkeleton inset label="正在获取菜单…" variant="menu" />;
  if (!menu.data) return <Page>
    <Empty title="菜单暂时无法加载" detail={humanError(menu.error)} action="重试" onAction={() => void menu.refetch()} />
    {customerStoreId && <Button label="选择门店" variant="secondary" onPress={chooseStore} />}
  </Page>;
  const { store } = menu.data;
  const orderModes = availableModes(store);
  const open = store.status.toUpperCase() === 'OPEN';
  const takingOrders = open && orderModes.length > 0;
  const status = !open ? '休息中' : takingOrders ? '营业中' : '暂停接单';
  return <View style={layout.flex}>
    <FlatList data={list} keyExtractor={(item) => item.id}
      initialNumToRender={8} windowSize={7} contentContainerStyle={layout.list}
      refreshing={menu.isRefetching} onRefresh={() => void menu.refetch()}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={<View style={layout.stack}>
        <View style={styles.hero}>
          <View style={styles.heroRing} />
          <View style={layout.split}>
            <Text style={[styles.heroTitle, layout.flex]} accessibilityRole="header">{store.name}</Text>
            <View><Badge label={status} tone={takingOrders ? 'green' : 'amber'} /></View>
          </View>
          {(store.businessHours || orderModes.length > 0 || menu.data.storeSelectionEnabled) && <View style={layout.split}>
            <View style={layout.flex}>
              {!!store.businessHours && <Text style={styles.heroSubtitle}>营业时间 {store.businessHours}</Text>}
              {orderModes.length > 0 && <Text style={styles.heroSubtitle}>{orderModes.map((item) => item.label).join(' · ')}</Text>}
            </View>
            {menu.data.storeSelectionEnabled && <Button label="选择门店" variant="secondary" onPress={chooseStore} />}
          </View>}
        </View>
        <Field label="搜索菜单" placeholder="输入商品名称" value={search} onChangeText={setSearch} maxLength={80} />
        <ChipRow>
          <Chip label="全部" selected={!selectedCategory} onPress={() => setCategory('')} />
          {menu.data.categories.map((item) => <Chip key={item.id} label={item.name} selected={item.id === category} onPress={() => setCategory(item.id)} />)}
        </ChipRow>
        {(!!selectedCategory || !!keyword) && list.length > 0 && <Text style={layout.muted}>{list.length} 件商品</Text>}
        {loadFailed && <Button label="重新加载购物袋" variant="secondary" onPress={load} />}
        <ErrorLine message={menu.isRefetchError ? '刷新失败，当前显示上次加载的菜单。' : undefined} />
      </View>}
      renderItem={({ item }) => <MenuCard item={item} open={takingOrders} ready={ready}
        quantity={quantities.get(item.id) ?? 0} onOpen={openProduct} onAdd={addProduct} />}
      ListEmptyComponent={<Empty title="没有找到商品" icon="search-outline" />}
    />
    <CartCheckoutBar key={store.id} storeId={store.id} menuStoreId={customerStoreId} />
  </View>;
}

export function CustomerStores({ currentStoreId }: { currentStoreId?: string }) {
  const { customerStoreId, selectCustomerStore, back } = useWorkspace();
  return <PagedList<PublicMenuStore> path="/stores" searchable publicRead recordKey={(store) => store.id}
    controls={customerStoreId && <Button label="返回默认门店" variant="plain" onPress={() => selectCustomerStore()} />}
    render={(store) => {
      const current = store.id === currentStoreId;
      const open = store.status.toUpperCase() === 'OPEN';
      const status = open ? '营业中' : '休息中';
      const detail = [current ? '当前门店' : undefined, store.businessHours].filter(Boolean).join(' · ');
      return <ListRow title={store.name} detail={detail} icon="storefront-outline"
        accessibilityLabel={[store.name, detail, status].filter(Boolean).join('，')}
        trailing={<Badge label={status} tone={open ? 'green' : 'amber'} />}
        onPress={() => current ? back() : selectCustomerStore(store.id)} />;
    }} />;
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.dark, borderRadius: 16, padding: 16, gap: 6, overflow: 'hidden' },
  heroRing: { position: 'absolute', right: -50, top: -90, width: 200, height: 200, borderRadius: 100, borderWidth: 1, borderColor: '#644B86', backgroundColor: '#3E275E' },
  heroTitle: { fontSize: 23, fontWeight: '800', color: colors.white },
  heroSubtitle: { fontSize: 13, lineHeight: 20, color: '#F0E4FF' },
  product: { padding: 10, gap: 12, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderRadius: 15, borderWidth: 1, borderColor: colors.line },
  productTitle: { fontSize: 16, color: colors.ink, fontWeight: '700' },
  thumbnail: { width: 76, height: 76, borderRadius: 10 },
  pressed: { opacity: 0.76 },
  add: { paddingHorizontal: 10, gap: 4 },
  wrap: { flexDirection: 'row', gap: 7, flexWrap: 'wrap' },
});
