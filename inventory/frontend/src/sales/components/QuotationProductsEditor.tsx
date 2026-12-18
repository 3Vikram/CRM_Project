import { useEffect, useMemo, useRef, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { groupQuotationProducts } from '@/sales/lib/quotationProductGroups'

export type QuotationOptionGroup = 'primary' | 'alternative'

export interface QuotationProductDraft {
  id: string
  inventoryProductId?: string
  productName: string
  productDescription: string
  hsnSac: string
  quantity: string
  expectedVendorPrice: string
  unitPrice: string
  tax: string
  orOption: 'Yes' | 'No'
  sbu?: string
  uom?: string
  isManual?: boolean
  lineItems?: { fileName?: string; filePath?: string } | string
}

export type EditableQuotationProductField = 'productName' | 'productDescription' | 'hsnSac' | 'quantity'
  | 'expectedVendorPrice' | 'unitPrice' | 'tax' | 'orOption' | 'sbu' | 'uom'

export const createEmptyQuotationProduct = (): QuotationProductDraft => ({
  id: `product-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  inventoryProductId: '',
  productName: '',
  productDescription: '',
  hsnSac: '',
  quantity: '',
  expectedVendorPrice: '',
  unitPrice: '',
  tax: '',
  orOption: 'No',
})

export interface InventoryProductOption {
  id?: string
  _id?: string
  productName: string
  description?: string
  productModel?: string
  vendorName?: string
  price?: number
  hsnSac?: string
  gst?: string
  isActive?: boolean
}

interface QuotationProductsEditorProps {
  products: QuotationProductDraft[]
  errors: Record<string, string>
  inventoryProducts: InventoryProductOption[]
  isLoadingProducts: boolean
  productLoadError?: string
  onLoadProducts?: () => void
  onRetryProducts?: () => void
  allowManualProducts?: boolean
  showSbuUom?: boolean
  onChange: (id: string, field: EditableQuotationProductField, value: string) => void
  onSelectInventoryProduct: (id: string, product: InventoryProductOption) => void
  onSelectManualProduct: (id: string, name: string) => void
  onAddProduct: (id: string) => string
  onRemoveProduct: (id: string) => void
}

const taxOptions = [
  '--Select--',
  'CGST + SGST 5%',
  'IGST 5%',
  'CGST + SGST 12%',
  'IGST 12%',
  'CGST + SGST 18%',
  'IGST 18%',
  'CGST + SGST 28%',
  'IGST 28%',
  'EGT 0%',
]

export default function QuotationProductsEditor({
  products,
  errors,
  inventoryProducts,
  isLoadingProducts,
  productLoadError = '',
  onLoadProducts,
  onRetryProducts,
  allowManualProducts = false,
  showSbuUom = false,
  onChange,
  onSelectInventoryProduct,
  onSelectManualProduct,
  onAddProduct,
  onRemoveProduct,
}: QuotationProductsEditorProps) {
  const [openProductId, setOpenProductId] = useState<string | null>(null)
  const [productSearch, setProductSearch] = useState('')
  const [openTaxId, setOpenTaxId] = useState<string | null>(null)
  const [taxSearch, setTaxSearch] = useState('')
  const productDropdownRefs = useRef(new Map<string, HTMLDivElement>())
  const taxDropdownRefs = useRef(new Map<string, HTMLDivElement>())
  const autoCreatedProductIds = useRef(new Set<string>())

  useEffect(() => {
    const currentProductIds = new Set(products.map((product) => product.id))
    for (const productId of autoCreatedProductIds.current) {
      if (!currentProductIds.has(productId)) autoCreatedProductIds.current.delete(productId)
    }
  }, [products])

  const handleOrOptionChange = (productId: string, value: 'Yes' | 'No') => {
    const productIndex = products.findIndex((product) => product.id === productId)
    const currentProduct = products[productIndex]
    const nextProduct = products[productIndex + 1]

    onChange(productId, 'orOption', value)

    if (value === 'Yes') {
      if (currentProduct?.orOption !== 'Yes') {
        autoCreatedProductIds.current.add(onAddProduct(productId))
      }
      return
    }

    const nextProductIsEmpty = nextProduct
      && !nextProduct.inventoryProductId
      && !nextProduct.productName.trim()
      && !nextProduct.productDescription.trim()
      && !nextProduct.hsnSac.trim()
      && !nextProduct.quantity.trim()
      && !nextProduct.expectedVendorPrice.trim()
      && !nextProduct.unitPrice.trim()
      && !nextProduct.tax.trim()
      && !nextProduct.sbu?.trim()
      && !nextProduct.uom?.trim()
      && !nextProduct.lineItems
      && nextProduct.orOption === 'No'

    if (nextProductIsEmpty && autoCreatedProductIds.current.has(nextProduct.id)) {
      autoCreatedProductIds.current.delete(nextProduct.id)
      onRemoveProduct(nextProduct.id)
    }
  }

  const handleRemoveProduct = (productId: string) => {
    autoCreatedProductIds.current.delete(productId)
    onRemoveProduct(productId)
  }

  const filteredProducts = useMemo(() => {
    const normalized = productSearch.trim().toLowerCase()
    if (!normalized) return inventoryProducts
    return inventoryProducts.filter((product) =>
      [product.productName, product.description || '', product.hsnSac || '']
        .some((value) => value.toLowerCase().includes(normalized))
    )
  }, [inventoryProducts, productSearch])

  const filteredTaxOptions = useMemo(() => {
    const normalized = taxSearch.trim().toLowerCase()
    if (!normalized) return taxOptions
    return taxOptions.filter((option) => option.toLowerCase().includes(normalized))
  }, [taxSearch])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node
      if (![...productDropdownRefs.current.values()].some((element) => element.contains(target))) {
        setOpenProductId(null)
        setProductSearch('')
      }
      if (![...taxDropdownRefs.current.values()].some((element) => element.contains(target))) {
        setOpenTaxId(null)
        setTaxSearch('')
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const renderProduct = (product: QuotationProductDraft, index: number) => {
    const error = (field: string) => errors[`${product.id}.${field}`]
    const fieldClass = (field: string) => `w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${error(field) ? 'border-red-500 ring-red-100 focus:ring-red-200' : 'border-[#E5E7EB] focus:ring-[#CEC9BD]'}`
    return (
      <div key={product.id} className="rounded-lg border border-[#E5E7EB] bg-white p-3">
        <div className={`grid grid-cols-1 gap-3 ${showSbuUom ? 'md:grid-cols-6' : 'md:grid-cols-4'}`}>
          <div
            ref={(element) => {
              if (element) productDropdownRefs.current.set(product.id, element)
              else productDropdownRefs.current.delete(product.id)
            }}
            className="relative min-w-0 space-y-1"
          >
            <span className="text-xs font-semibold uppercase text-gray-500">Product <span className="required-asterisk">*</span></span>
            <input
              role="combobox"
              aria-expanded={openProductId === product.id}
              aria-autocomplete="list"
              aria-label={`Search Inventory products for product ${index + 1}`}
              autoComplete="off"
              value={openProductId === product.id ? productSearch : product.productName}
              onFocus={() => {
                setProductSearch('')
                setOpenProductId(product.id)
                onLoadProducts?.()
              }}
              onChange={(event) => {
                setProductSearch(event.target.value)
                setOpenProductId(product.id)
              }}
              className={fieldClass('productName')}
              placeholder={isLoadingProducts ? 'Loading Inventory products...' : 'Search Inventory products'}
            />
            {openProductId === product.id && (
              <div className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-[#E5E7EB] bg-white shadow-lg">
                {allowManualProducts && productSearch.trim() && !filteredProducts.some((item) => item.productName.toLowerCase() === productSearch.trim().toLowerCase()) && (
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      onSelectManualProduct(product.id, productSearch.trim())
                      setOpenProductId(null)
                      setProductSearch('')
                    }}
                    className="block w-full border-b border-[#EFECE5] px-3 py-2 text-left text-sm font-medium text-[#111827] hover:bg-[#F2EFE8]"
                  >
                    + Add New Product Manually
                  </button>
                )}
                {isLoadingProducts ? (
                  <div className="px-3 py-2 text-sm text-gray-500">Loading Inventory products...</div>
                ) : filteredProducts.length ? filteredProducts.map((item) => (
                  <button
                    key={item.id || item._id || item.productName}
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      onSelectInventoryProduct(product.id, item)
                      setOpenProductId(null)
                      setProductSearch('')
                    }}
                    className={`block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-[#F2EFE8] ${product.inventoryProductId === (item.id || item._id) || (!product.inventoryProductId && product.productName === item.productName) ? 'bg-[#F2EFE8] font-medium text-gray-900' : ''}`}
                  >
                    <span className="block">{item.productName}</span>
                    {(item.description || item.productModel || item.vendorName) && (
                      <span className="block truncate text-xs text-gray-500">
                        {[item.description, item.productModel, item.vendorName].filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </button>
                )) : (
                  <div className="px-3 py-2 text-sm text-gray-500">
                    {productLoadError || (inventoryProducts.length ? 'No matching products found.' : 'No active Inventory products found.')}
                    {productLoadError && (
                      <button type="button" onClick={onRetryProducts} className="ml-1 underline">
                        Retry
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
            {productLoadError && openProductId !== product.id && <p className="text-xs text-red-600">{productLoadError}</p>}
            {error('productName') && <p className="text-xs text-red-600">{error('productName')}</p>}
          </div>

          {showSbuUom && (
            <label className="min-w-0 space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">SBU</span>
              <input value={product.sbu || ''} onChange={(event) => onChange(product.id, 'sbu', event.target.value)} className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]" placeholder="SBU" />
            </label>
          )}

          <label className="min-w-0 space-y-1">
            <span className="text-xs font-semibold uppercase text-gray-500">Description <span className="required-asterisk">*</span></span>
            <textarea value={product.productDescription} onChange={(event) => onChange(product.id, 'productDescription', event.target.value)} rows={1} className={fieldClass('productDescription')} placeholder="Product description" />
            {error('productDescription') && <p className="text-xs text-red-600">{error('productDescription')}</p>}
          </label>

          <label className="min-w-0 space-y-1">
            <span className="text-xs font-semibold uppercase text-gray-500">HSN/SAC</span>
            <input value={product.hsnSac} onChange={(event) => onChange(product.id, 'hsnSac', event.target.value)} className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]" placeholder="HSN/SAC code" />
          </label>

          {showSbuUom && (
            <label className="min-w-0 space-y-1">
              <span className="text-xs font-semibold uppercase text-gray-500">UOM</span>
              <input value={product.uom || ''} onChange={(event) => onChange(product.id, 'uom', event.target.value)} className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]" placeholder="UOM" />
            </label>
          )}

          <label className="min-w-0 space-y-1">
            <span className="text-xs font-semibold uppercase text-gray-500">Quantity <span className="required-asterisk">*</span></span>
            <input value={product.quantity} onChange={(event) => onChange(product.id, 'quantity', event.target.value)} type="number" min="0" className={fieldClass('quantity')} placeholder="0" />
            {error('quantity') && <p className="text-xs text-red-600">{error('quantity')}</p>}
          </label>
        </div>

        <div className="mt-3 grid grid-cols-1 items-end gap-3 md:grid-cols-[1fr_1fr_1.25fr_0.9fr_auto_auto]">
          <label className="min-w-0 space-y-1">
            <span className="text-xs font-semibold uppercase text-gray-500">Expected Vendor Price <span className="required-asterisk">*</span></span>
            <input value={product.expectedVendorPrice} onChange={(event) => onChange(product.id, 'expectedVendorPrice', event.target.value)} type="number" min="0" step="0.01" className={fieldClass('expectedVendorPrice')} placeholder="0.00" />
          </label>
          <label className="min-w-0 space-y-1">
            <span className="text-xs font-semibold uppercase text-gray-500">Unit Price <span className="required-asterisk">*</span></span>
            <input value={product.unitPrice} onChange={(event) => onChange(product.id, 'unitPrice', event.target.value)} type="number" min="0" step="0.01" className={fieldClass('unitPrice')} placeholder="0.00" />
            {error('unitPrice') && <p className="text-xs text-red-600">{error('unitPrice')}</p>}
          </label>

          <div
            ref={(element) => {
              if (element) taxDropdownRefs.current.set(product.id, element)
              else taxDropdownRefs.current.delete(product.id)
            }}
            className="relative min-w-0 space-y-1"
          >
            <span className="text-xs font-semibold uppercase text-gray-500">Tax <span className="required-asterisk">*</span></span>
            <input
              readOnly
              value={product.tax}
              onClick={() => setOpenTaxId(product.id)}
              onFocus={() => setOpenTaxId(product.id)}
              onMouseDown={(event) => event.preventDefault()}
              placeholder="--Select--"
              className={`cursor-pointer ${fieldClass('tax')} pr-10`}
              aria-label={`Tax for product ${index + 1}`}
            />
            <span className="pointer-events-none absolute right-3 top-[38px] text-gray-400">▼</span>
            {openTaxId === product.id && (
              <div className="absolute z-30 mt-1 w-full rounded-lg border border-[#E5E7EB] bg-white shadow-lg">
                <div className="border-b border-[#EFECE5] p-2">
                  <input autoFocus value={taxSearch} onChange={(event) => setTaxSearch(event.target.value)} placeholder="Search tax" className="w-full rounded-md border border-[#E5E7EB] px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]" aria-label={`Search tax for product ${index + 1}`} />
                </div>
                <div className="max-h-52 overflow-y-auto">
                  {filteredTaxOptions.map((option) => (
                    <button key={option} type="button" onClick={() => {
                      onChange(product.id, 'tax', option)
                      setOpenTaxId(null)
                      setTaxSearch('')
                    }} className={`block w-full px-3 py-2 text-left text-sm hover:bg-[#F2EFE8] ${product.tax === option ? 'bg-[#F2EFE8] font-medium text-gray-900' : 'text-gray-700'}`}>
                      {option}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {error('tax') && <p className="text-xs text-red-600">{error('tax')}</p>}
          </div>

          <label className="min-w-0 space-y-1">
            <span className="text-xs font-semibold uppercase text-gray-500">OR Option</span>
            <select value={product.orOption} onChange={(event) => handleOrOptionChange(product.id, event.target.value as 'Yes' | 'No')} className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#CEC9BD]" aria-label={`OR Option for product ${index + 1}`}>
              <option value="No">No</option>
              <option value="Yes">Yes</option>
            </select>
          </label>
          <div className="flex items-center gap-2 pb-0.5">
            <button type="button" onClick={() => onAddProduct(product.id)} className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-md bg-[#0F9F8A] text-white hover:bg-[#0D8A78]" aria-label={`Add product after item ${index + 1}`} title="Add product">
              <Plus className="h-5 w-5" />
            </button>
            <button type="button" onClick={() => handleRemoveProduct(product.id)} disabled={products.length <= 1} className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-md bg-[#E36B6B] text-white hover:bg-[#CE5E5E] disabled:cursor-not-allowed disabled:opacity-40" aria-label={`Remove product ${index + 1}`} title="Remove product">
              <Minus className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>
    )
  }

  const productGroups = groupQuotationProducts(products)

  return (
    <div className="space-y-4 pb-4 mb-4 border-b border-[#D1D5DB]">
      <div>
        <h2 className="text-sm font-bold uppercase text-gray-700">Product Details</h2>
      </div>
      {productGroups.map((group, groupIndex) => (
        <section
          key={`product-group-${groupIndex}`}
          aria-label={groupIndex === 0 ? 'Products' : `Alternative product group ${groupIndex}`}
          className="space-y-3"
        >
          {groupIndex > 0 && (
            <div className="text-center text-sm font-bold uppercase text-gray-700">OR</div>
          )}
          {group.map((product, index) => renderProduct(
            product,
            productGroups.slice(0, groupIndex).reduce((count, items) => count + items.length, 0) + index + 1,
          ))}
        </section>
      ))}
    </div>
  )
}
