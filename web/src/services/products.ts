import { requestData } from '@/lib/api'
import { apiUrl } from '@/config/api'
import type {
  ProductConfigContract,
  ProductPageContract,
  ProductRecordContract,
  ProductSkuOptionContract,
  ProductStatsContract,
  ProductType,
} from '@lingdian/contracts'

export type ProductListQuery = {
  page: number
  pageSize: number
  keyword: string
  type: ProductType | ''
}

export function buildProductQuery(query: ProductListQuery): string {
  const params = new URLSearchParams({ page: String(query.page), pageSize: String(query.pageSize) })
  if (query.keyword.trim()) params.set('keyword', query.keyword.trim())
  if (query.type) params.set('type', query.type)
  return params.toString()
}

export function listMerchantProducts(query: ProductListQuery): Promise<ProductPageContract> {
  return requestData(apiUrl(`/merchant/products?${buildProductQuery(query)}`))
}

export function getMerchantProductStats(): Promise<ProductStatsContract> {
  return requestData(apiUrl('/merchant/products/stats'))
}

export function listMerchantSkuOptions(): Promise<ProductSkuOptionContract[]> {
  return requestData(apiUrl('/merchant/products/sku-options'))
}

export function getMerchantProduct(productId: string): Promise<ProductRecordContract> {
  return requestData(apiUrl(`/merchant/products/${encodeURIComponent(productId)}`))
}

export function saveMerchantProductConfig(productId: string, payload: ProductConfigContract): Promise<ProductRecordContract> {
  return requestData(apiUrl(`/merchant/products/${encodeURIComponent(productId)}/config`), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export function updateMerchantSkuPrice(skuId: string, price: number, expectedVersion: number): Promise<unknown> {
  return requestData(apiUrl('/merchant/sku/update-price'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sku_id: skuId, price, expected_version: expectedVersion }),
  })
}

export function updateMerchantSkuStock(skuId: string, stockCount: number, expectedVersion: number): Promise<unknown> {
  return requestData(apiUrl('/merchant/sku/update-stock'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sku_id: skuId, stock_count: stockCount, expected_version: expectedVersion }),
  })
}

const catalogBase = (storeId: string) => `/merchant/stores/${encodeURIComponent(storeId)}`
function catalogWrite<T>(url: string, body: unknown, method = 'POST'): Promise<T> {
  return requestData(apiUrl(url), {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}
export function merchantCategories(
  storeId: string,
  keyword = '',
  categoryId = '',
  page = 1,
  pageSize = 50,
): Promise<import('@lingdian/contracts').MerchantCategoryPage> {
  return requestData(
    apiUrl(
      `${catalogBase(storeId)}/categories?${new URLSearchParams({ page: String(page), pageSize: String(pageSize), keyword, ...(categoryId ? { categoryId } : {}) })}`,
    ),
  )
}
export function createMerchantCategory(
  storeId: string,
  name: string,
): Promise<import('@lingdian/contracts').CategoryContract> {
  return catalogWrite(`${catalogBase(storeId)}/categories`, { name })
}
export function createMerchantProduct(
  storeId: string,
  body: import('@lingdian/contracts').CreateMerchantProduct,
): Promise<ProductRecordContract> {
  return catalogWrite(`${catalogBase(storeId)}/products`, body)
}
export function updateMerchantProductDetails(
  storeId: string,
  id: string,
  body: import('@lingdian/contracts').UpdateMerchantProductDetails,
): Promise<ProductRecordContract> {
  return catalogWrite(`${catalogBase(storeId)}/products/${encodeURIComponent(id)}/details`, body, 'PATCH')
}
export function updateMerchantProductStatus(
  storeId: string,
  id: string,
  body: import('@lingdian/contracts').UpdateMerchantProductStatus,
): Promise<ProductRecordContract> {
  return catalogWrite(`${catalogBase(storeId)}/products/${encodeURIComponent(id)}/status`, body, 'PATCH')
}

export function updateMerchantCategory(storeId: string, id: string, body: import('@lingdian/contracts').UpdateMerchantCategory): Promise<import('@lingdian/contracts').MerchantCategoryRecord> {
  return catalogWrite(`${catalogBase(storeId)}/categories/${encodeURIComponent(id)}`, body, 'PATCH')
}
