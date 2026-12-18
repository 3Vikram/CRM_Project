export type QuotationOptionGroup = 'primary' | 'alternative'

export interface ProductWithOptionGroup {
  optionGroup?: QuotationOptionGroup
  orOption?: 'Yes' | 'No'
}

export function groupQuotationProducts<T extends ProductWithOptionGroup>(products: T[]): T[][] {
  if (products.length === 0) return []

  const hasOrOptions = products.some((product) => product.orOption === 'Yes' || product.orOption === 'No')
  if (hasOrOptions) {
    const groups: T[][] = []
    let currentGroup: T[] = []

    products.forEach((product, index) => {
      currentGroup.push(product)
      if (product.orOption === 'Yes' && index < products.length - 1) {
        groups.push(currentGroup)
        currentGroup = []
      }
    })

    if (currentGroup.length > 0) groups.push(currentGroup)
    return groups
  }

  const hasSavedOptionGroups = products.some((product) => (
    product.optionGroup === 'primary' || product.optionGroup === 'alternative'
  ))

  if (hasSavedOptionGroups) {
    const groups: T[][] = []
    let currentGroup: T[] = []
    let currentOptionGroup = products[0].optionGroup || 'primary'

    products.forEach((product) => {
      const optionGroup = product.optionGroup || 'primary'
      if (optionGroup !== currentOptionGroup && currentGroup.length > 0) {
        groups.push(currentGroup)
        currentGroup = []
      }
      currentOptionGroup = optionGroup
      currentGroup.push(product)
    })

    if (currentGroup.length > 0) groups.push(currentGroup)
    return groups
  }

  return products.length > 1 ? [products.slice(0, 1), products.slice(1)] : [products]
}

export function withQuotationProductBoundaries<T extends ProductWithOptionGroup>(
  products: T[],
): Array<T & { orOption: 'Yes' | 'No' }> {
  const groups = groupQuotationProducts(products)
  const boundaryIndexes = new Set<number>()
  let offset = 0

  groups.forEach((group, groupIndex) => {
    if (groupIndex < groups.length - 1) boundaryIndexes.add(offset + group.length - 1)
    offset += group.length
  })

  return products.map((product, index) => ({
    ...product,
    orOption: product.orOption || (boundaryIndexes.has(index) ? 'Yes' : 'No'),
  }))
}
