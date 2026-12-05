const categoryKey = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const providerCategories = (provider) =>
  Array.isArray(provider?.categories) ? provider.categories.filter((category) => category?.key || category?.label) : [];

// Provider profiles use mobile-compatible category keys; web form options submit labels.
// Compare both forms so "phone-device" matches the "Phone Device" option from the backend.
export const categoriesForProvider = (categories, provider) => {
  if (!provider?.id) return categories;
  const offered = providerCategories(provider);
  return categories.filter((option) =>
    offered.some((category) =>
      [option.value, option.label].some(
        (value) => value === category.label || categoryKey(value) === categoryKey(category.key || category.label)
      )
    )
  );
};

export const preselectedCategoryForProvider = (categories, provider) => {
  if (providerCategories(provider).length !== 1) return null;
  return categoriesForProvider(categories, provider)[0]?.value ?? null;
};
