"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  createProduct,
  deleteProduct,
  updateProduct,
} from "@/app/dashboard/products/actions";
import { DashboardIcon } from "@/components/dashboard/dashboard-icon";
import type {
  Product,
  ProductActionResult,
} from "@/lib/validations/product";

type StockFilter = "all" | "in-stock" | "low-stock" | "out-of-stock";
type ProductDialog =
  | { mode: "create" }
  | { mode: "view" | "edit" | "delete"; product: Product }
  | null;

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "INR",
});

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

const categorySuggestions = [
  "Accessories",
  "Apparel",
  "Beauty",
  "Electronics",
  "Food & Beverage",
  "Home & Living",
  "Services",
  "Other",
];

const restaurantCategorySuggestions = [
  "Appetizers & Starters",
  "Main Course",
  "Sides & Salads",
  "Desserts",
  "Beverages",
  "Bakery & Breads",
  "Produce",
  "Dairy & Eggs",
  "Meat & Seafood",
  "Spices & Dry Goods",
  "Sauces & Bases",
  "Condiments",
  "Food & Beverage",
];

function getStockState(product: Product) {
  if (product.available_stock === 0) return "out-of-stock";
  if (product.available_stock <= product.low_stock_threshold) {
    return "low-stock";
  }
  return "in-stock";
}

function getProductErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

function formatPriceInput(value: number) {
  return value.toFixed(2);
}

export function ProductManagement({
  products: initialProducts,
  canManage,
  isManufacturingBusiness = false,
  isRestaurantBusiness = false,
  loadError,
}: {
  products: Product[];
  canManage: boolean;
  isManufacturingBusiness?: boolean;
  isRestaurantBusiness?: boolean;
  loadError: string | null;
}) {
  const [products, setProducts] = useState(initialProducts);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [restaurantTab, setRestaurantTab] = useState<
    "menu" | "kitchen" | "all"
  >(isRestaurantBusiness ? "menu" : "all");
  const [dialog, setDialog] = useState<ProductDialog>(null);

  useEffect(() => {
    setProducts(initialProducts);
  }, [initialProducts]);

  useEffect(() => {
    if (!dialog) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setDialog(null);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [dialog]);

  const categories = useMemo(
    () =>
      Array.from(
        new Set(products.map((product) => product.category.trim()).filter(Boolean)),
      ).sort((left, right) => left.localeCompare(right)),
    [products],
  );

  const filteredProducts = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();

    return products.filter((product) => {
      const matchesSearch =
        !normalizedSearch ||
        product.name.toLocaleLowerCase().includes(normalizedSearch) ||
        product.sku.toLocaleLowerCase().includes(normalizedSearch) ||
        product.category.toLocaleLowerCase().includes(normalizedSearch);
      const matchesCategory =
        category === "all" || product.category === category;
      const stockState = getStockState(product);
      const matchesStock =
        stockFilter === "all" || stockState === stockFilter;
      const matchesRestaurantTab =
        !isRestaurantBusiness ||
        restaurantTab === "all" ||
        (restaurantTab === "menu" && product.item_type === "finished_good") ||
        (restaurantTab === "kitchen" &&
          (product.item_type === "raw_material" ||
            product.item_type === "component"));

      return (
        matchesSearch && matchesCategory && matchesStock && matchesRestaurantTab
      );
    });
  }, [
    category,
    isRestaurantBusiness,
    products,
    restaurantTab,
    search,
    stockFilter,
  ]);

  const activeCount = products.filter((product) => product.is_active).length;
  const lowStockCount = products.filter(
    (product) =>
      product.available_stock > 0 &&
      product.available_stock <= product.low_stock_threshold,
  ).length;
  const inventoryValue = products.reduce(
    (total, product) =>
      total + product.available_stock * product.cost_price,
    0,
  );

  function handleSaved(product: Product) {
    setProducts((current) => {
      const exists = current.some((item) => item.id === product.id);
      return exists
        ? current.map((item) => (item.id === product.id ? product : item))
        : [product, ...current];
    });
    setDialog(null);
  }

  function handleDeleted(product: Product) {
    setProducts((current) => current.filter((item) => item.id !== product.id));
    setDialog(null);
  }

  return (
    <section className="products-page">
      <div className="products-page-heading">
        <div>
          <p className="overview-eyebrow">
            {isRestaurantBusiness ? "MENU & RECIPES" : "CATALOG & INVENTORY"}
          </p>
          <h1>{isRestaurantBusiness ? "Menu Items" : "Products"}</h1>
          <p className="products-page-subtitle">
            {isRestaurantBusiness
              ? "Manage menu dishes, pricing, and recipes—kept separate from Kitchen Stock."
              : "Manage your catalog, pricing, and stock in one place."}
          </p>
        </div>
        <div className="products-heading-actions">
          {isRestaurantBusiness && (
            <>
              <Link className="product-secondary-button" href="/dashboard/bom">
                Recipes &amp; Costing
              </Link>
              <Link
                className="product-secondary-button"
                href="/dashboard/inventory"
              >
                Kitchen Stock →
              </Link>
            </>
          )}
          {canManage && (
            <button
              className="product-primary-button"
              onClick={() => setDialog({ mode: "create" })}
              type="button"
            >
              <span aria-hidden="true">+</span>
              {isRestaurantBusiness ? "Add menu item" : "Add product"}
            </button>
          )}
        </div>
      </div>

      {isRestaurantBusiness && (
        <div
          aria-label="Filter menu vs kitchen items"
          className="restaurant-catalog-tabs"
          role="tablist"
        >
          <button
            aria-selected={restaurantTab === "menu"}
            className={`restaurant-catalog-tab${restaurantTab === "menu" ? " is-active" : ""}`}
            onClick={() => setRestaurantTab("menu")}
            role="tab"
            type="button"
          >
            Menu Items (
            {products.filter((p) => p.item_type === "finished_good").length})
          </button>
          <button
            aria-selected={restaurantTab === "kitchen"}
            className={`restaurant-catalog-tab${restaurantTab === "kitchen" ? " is-active" : ""}`}
            onClick={() => setRestaurantTab("kitchen")}
            role="tab"
            type="button"
          >
            Ingredients &amp; Prepared Components (
            {
              products.filter(
                (p) =>
                  p.item_type === "raw_material" ||
                  p.item_type === "component",
              ).length
            }
            )
          </button>
          <button
            aria-selected={restaurantTab === "all"}
            className={`restaurant-catalog-tab${restaurantTab === "all" ? " is-active" : ""}`}
            onClick={() => setRestaurantTab("all")}
            role="tab"
            type="button"
          >
            All ({products.length})
          </button>
        </div>
      )}

      {loadError && (
        <p className="product-page-error" role="alert">
          Unable to load products: {loadError}
        </p>
      )}

      <div aria-label="Product summary" className="product-summary-grid">
        <SummaryCard
          icon="products"
          label="Total products"
          tone="mint"
          value={products.length.toLocaleString()}
        />
        <SummaryCard
          icon="overview"
          label="Active products"
          tone="blue"
          value={activeCount.toLocaleString()}
        />
        <SummaryCard
          icon="inventory"
          label="Low stock"
          tone="amber"
          value={lowStockCount.toLocaleString()}
        />
        <SummaryCard
          icon="revenue"
          label="Inventory value"
          tone="violet"
          value={currencyFormatter.format(inventoryValue)}
        />
      </div>

      <div className="products-card">
        <div className="products-toolbar">
          <div className="product-search">
            <svg
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="1.7"
              viewBox="0 0 24 24"
            >
              <circle cx="10.8" cy="10.8" r="6.8" />
              <path d="m16 16 5 5" />
            </svg>
            <input
              aria-label="Search products by name, SKU, or category"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search products or SKU..."
              type="search"
              value={search}
            />
            {search && (
              <button
                aria-label="Clear search"
                className="product-search-clear"
                onClick={() => setSearch("")}
                type="button"
              >
                ×
              </button>
            )}
          </div>

          <div className="products-toolbar-end">
            <label className="product-filter">
              <span>Category</span>
              <select
                aria-label="Filter products by category"
                onChange={(event) => setCategory(event.target.value)}
                value={category}
              >
                <option value="all">All categories</option>
                {categories.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label className="product-filter">
              <span>Stock</span>
              <select
                aria-label="Filter products by stock status"
                onChange={(event) =>
                  setStockFilter(event.target.value as StockFilter)
                }
                value={stockFilter}
              >
                <option value="all">All stock</option>
                <option value="in-stock">In stock</option>
                <option value="low-stock">Low stock</option>
                <option value="out-of-stock">Out of stock</option>
              </select>
            </label>
            <span className="product-count">
              {filteredProducts.length} of {products.length}
            </span>
          </div>
        </div>

        {loadError ? (
          <div className="product-state">
            <span className="product-state-icon product-error-icon">!</span>
            <h2>Products couldn&apos;t be loaded</h2>
            <p>Check your connection and refresh this page.</p>
          </div>
        ) : products.length === 0 ? (
          <div className="product-state">
            <span className="product-state-icon">
              <DashboardIcon name="products" />
            </span>
            <h2>No products yet</h2>
            <p>
              Add your first product to start managing your catalog and stock.
            </p>
            {canManage && (
              <button
                className="product-secondary-button"
                onClick={() => setDialog({ mode: "create" })}
                type="button"
              >
                Add your first product
              </button>
            )}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="product-state product-compact-state">
            <span className="product-state-icon">
              <DashboardIcon name="products" />
            </span>
            <h2>No matching products</h2>
            <p>Try a different search or filter.</p>
            <button
              className="product-text-button"
              onClick={() => {
                setSearch("");
                setCategory("all");
                setStockFilter("all");
              }}
              type="button"
            >
              Clear search and filters
            </button>
          </div>
        ) : (
          <div className="products-table-wrap">
            <table className="products-table">
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">Category</th>
                  <th scope="col">Selling price</th>
                  <th scope="col">Cost</th>
                  <th scope="col">Stock</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((product) => {
                  const stockState = getStockState(product);

                  return (
                    <tr key={product.id}>
                      <td>
                        <div className="product-identity">
                          <span className="product-row-icon">
                            <DashboardIcon name="products" />
                          </span>
                          <span className="product-identity-copy">
                            <strong>{product.name}</strong>
                            <span>SKU {product.sku}</span>
                          </span>
                        </div>
                      </td>
                      <td>{product.category}</td>
                      <td className="product-price">
                        {currencyFormatter.format(product.selling_price)}
                      </td>
                      <td className="product-cost">
                        {currencyFormatter.format(product.cost_price)}
                      </td>
                      <td>
                        <div className="product-stock-quantity">
                          <strong>{product.available_stock}</strong>
                          <span>
                            threshold {product.low_stock_threshold}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="product-status-stack">
                          <span
                            className={`product-stock-status ${stockState}`}
                          >
                            <span aria-hidden="true" />
                            {stockState === "out-of-stock"
                              ? "Out of stock"
                              : stockState === "low-stock"
                                ? "Low stock"
                                : "In stock"}
                          </span>
                          <span
                            className={`product-active-status ${product.is_active ? "active" : "inactive"}`}
                          >
                            {product.is_active ? "Active" : "Inactive"}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="product-row-actions">
                          <button
                            aria-label={`View ${product.name}`}
                            onClick={() => setDialog({ mode: "view", product })}
                            type="button"
                          >
                            View
                          </button>
                          {canManage && (
                            <>
                              <button
                                aria-label={`Edit ${product.name}`}
                                onClick={() =>
                                  setDialog({ mode: "edit", product })
                                }
                                type="button"
                              >
                                Edit
                              </button>
                              <button
                                aria-label={`Delete ${product.name}`}
                                className="delete-action"
                                onClick={() =>
                                  setDialog({ mode: "delete", product })
                                }
                                type="button"
                              >
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="inventory-value-note">
        Inventory value is calculated from available stock × cost price. Stock
        totals are updated when you save product changes.
      </p>

      {dialog && (
        <ProductDialog
          canManage={canManage}
          defaultItemType={
            isRestaurantBusiness && restaurantTab === "kitchen"
              ? "raw_material"
              : "finished_good"
          }
          dialog={dialog}
          isManufacturingBusiness={isManufacturingBusiness}
          isRestaurantBusiness={isRestaurantBusiness}
          onClose={() => setDialog(null)}
          onDeleted={handleDeleted}
          onEdit={(product) => setDialog({ mode: "edit", product })}
          onSaved={handleSaved}
        />
      )}
    </section>
  );
}

function SummaryCard({
  icon,
  label,
  tone,
  value,
}: {
  icon: "products" | "overview" | "inventory" | "revenue";
  label: string;
  tone: "mint" | "blue" | "amber" | "violet";
  value: string;
}) {
  return (
    <article className="product-summary-card">
      <span className={`product-summary-icon ${tone}`}>
        {icon === "revenue" ? (
          <span aria-hidden="true">₹</span>
        ) : (
          <DashboardIcon name={icon} />
        )}
      </span>
      <div>
        <p>{label}</p>
        <strong>{value}</strong>
      </div>
    </article>
  );
}

function ProductDialog({
  dialog,
  canManage,
  isManufacturingBusiness,
  isRestaurantBusiness,
  defaultItemType = "finished_good",
  onClose,
  onSaved,
  onDeleted,
  onEdit,
}: {
  dialog: Exclude<ProductDialog, null>;
  canManage: boolean;
  isManufacturingBusiness: boolean;
  isRestaurantBusiness: boolean;
  defaultItemType?: "finished_good" | "raw_material" | "component";
  onClose: () => void;
  onSaved: (product: Product) => void;
  onDeleted: (product: Product) => void;
  onEdit: (product: Product) => void;
}) {
  const product = "product" in dialog ? dialog.product : null;
  const [selectedItemType, setSelectedItemType] = useState<
    "finished_good" | "raw_material" | "component"
  >((product?.item_type as "finished_good" | "raw_material" | "component") ?? defaultItemType);
  const isEditing = dialog.mode === "edit";
  const isCreating = dialog.mode === "create";
  const isViewing = dialog.mode === "view";
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submissionInProgress = useRef(false);
  const [result, setResult] = useState<ProductActionResult | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const fieldErrors =
    result && !result.success ? result.fieldErrors : undefined;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionInProgress.current) return;

    submissionInProgress.current = true;
    setIsSubmitting(true);
    setResult(null);

    try {
      const formData = new FormData(event.currentTarget);
      const actionResult =
        isEditing && product
          ? await updateProduct(product.id, formData)
          : await createProduct(formData);

      setResult(actionResult);
      if (actionResult.success && actionResult.product) {
        onSaved(actionResult.product);
      }
    } catch (error) {
      setResult({
        success: false,
        message: getProductErrorMessage(error),
      });
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!product || submissionInProgress.current) return;

    submissionInProgress.current = true;
    setIsSubmitting(true);
    setDeleteError("");

    try {
      const deleteResult = await deleteProduct(product.id);
      if (!deleteResult.success) {
        setDeleteError(
          deleteResult.message ??
            "We couldn't delete this product. Please try again.",
        );
        return;
      }

      onDeleted(product);
    } catch (error) {
      setDeleteError(getProductErrorMessage(error));
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  const restaurantItemLabel =
    selectedItemType === "raw_material"
      ? "ingredient"
      : selectedItemType === "component"
        ? "prepared component"
        : "menu item";

  const title = isCreating
    ? isRestaurantBusiness
      ? `Add ${restaurantItemLabel}`
      : "Add product"
    : isEditing
      ? isRestaurantBusiness
        ? `Edit ${restaurantItemLabel}`
        : "Edit product"
      : dialog.mode === "delete"
        ? isRestaurantBusiness
          ? `Delete ${restaurantItemLabel}?`
          : "Delete product?"
        : product?.name ?? "Product details";

  return (
    <div
      className="product-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) onClose();
      }}
    >
      <section
        aria-labelledby="product-dialog-title"
        aria-modal="true"
        className="product-dialog"
        role="dialog"
      >
        <div className="product-dialog-heading">
          <div>
            <p className="overview-eyebrow">
              {isCreating ? "NEW CATALOG ITEM" : "PRODUCT DETAILS"}
            </p>
            <h2 id="product-dialog-title">{title}</h2>
          </div>
          <button
            aria-label="Close dialog"
            className="product-dialog-close"
            disabled={isSubmitting}
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>

        {dialog.mode === "delete" && product ? (
          <div className="product-delete-content">
            <p>
              This will permanently remove <strong>{product.name}</strong> from
              your product catalog.
            </p>
            {deleteError && (
              <p className="product-page-error" role="alert">
                {deleteError}
              </p>
            )}
            <div className="product-dialog-actions">
              <button
                className="product-secondary-button"
                disabled={isSubmitting}
                onClick={onClose}
                type="button"
              >
                Cancel
              </button>
              <button
                className="product-danger-button"
                disabled={isSubmitting}
                onClick={handleDelete}
                type="button"
              >
                {isSubmitting ? "Deleting..." : "Delete product"}
              </button>
            </div>
          </div>
        ) : isViewing && product ? (
          <div className="product-detail-content">
            <div className="product-detail-identity">
              <span className="product-row-icon detail-product-icon">
                <DashboardIcon name="products" />
              </span>
              <div>
                <strong>{product.name}</strong>
                <span>SKU {product.sku} · {product.category}</span>
              </div>
            </div>
            {product.description && (
              <p className="product-detail-description">{product.description}</p>
            )}
            <dl className="product-detail-list">
              <div>
                <dt>Selling price</dt>
                <dd>{currencyFormatter.format(product.selling_price)}</dd>
              </div>
              <div>
                <dt>Cost price</dt>
                <dd>{currencyFormatter.format(product.cost_price)}</dd>
              </div>
              <div>
                <dt>Available stock</dt>
                <dd>{product.available_stock} units</dd>
              </div>
              <div>
                <dt>Low-stock threshold</dt>
                <dd>{product.low_stock_threshold} units</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{product.is_active ? "Active" : "Inactive"}</dd>
              </div>
              <div>
                <dt>Added</dt>
                <dd>{dateFormatter.format(new Date(product.created_at))}</dd>
              </div>
            </dl>
            <div className="product-dialog-actions">
              <button
                className="product-secondary-button"
                onClick={onClose}
                type="button"
              >
                Close
              </button>
              {canManage && (
                <button
                  className="product-primary-button"
                  onClick={() => onEdit(product)}
                  type="button"
                >
                  Edit product
                </button>
              )}
            </div>
          </div>
        ) : (
          <form className="product-form" onSubmit={handleSubmit}>
            <div className="product-form-grid">
              <div className="form-field product-form-wide">
                <label htmlFor="product-name">
                  {isRestaurantBusiness
                    ? selectedItemType === "raw_material"
                      ? "Ingredient name"
                      : selectedItemType === "component"
                        ? "Prepared component name"
                        : "Menu item name"
                    : "Product name"}
                </label>
                <input
                  autoFocus
                  aria-invalid={Boolean(fieldErrors?.name)}
                  defaultValue={product?.name ?? ""}
                  id="product-name"
                  maxLength={120}
                  minLength={2}
                  name="name"
                  placeholder={
                    isRestaurantBusiness
                      ? selectedItemType === "raw_material"
                        ? "e.g. Arborio Rice (1kg)"
                        : selectedItemType === "component"
                          ? "e.g. House Marinara Batch"
                          : "e.g. Truffle Mushroom Pasta"
                      : "e.g. Ceramic Pour-over Set"
                  }
                  required
                />
                {fieldErrors?.name && (
                  <span className="field-error">{fieldErrors.name}</span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="product-sku">SKU</label>
                <input
                  aria-invalid={Boolean(fieldErrors?.sku)}
                  defaultValue={product?.sku ?? ""}
                  id="product-sku"
                  maxLength={64}
                  name="sku"
                  placeholder={
                    isRestaurantBusiness
                      ? selectedItemType === "raw_material"
                        ? "e.g. ING-RICE-01"
                        : selectedItemType === "component"
                          ? "e.g. PREP-SAUCE-01"
                          : "e.g. MNU-PASTA-01"
                      : "e.g. CER-POUR-01"
                  }
                  required
                />
                {fieldErrors?.sku && (
                  <span className="field-error">{fieldErrors.sku}</span>
                )}
              </div>

              {isManufacturingBusiness && (
                <div className="form-field">
                  <label htmlFor="product-item-type">Item type</label>
                  <select
                    id="product-item-type"
                    name="itemType"
                    onChange={(event) =>
                      setSelectedItemType(
                        event.target.value as
                          | "finished_good"
                          | "raw_material"
                          | "component",
                      )
                    }
                    value={selectedItemType}
                  >
                    <option value="finished_good">
                      {isRestaurantBusiness ? "Menu Item" : "Finished Good"}
                    </option>
                    <option value="raw_material">
                      {isRestaurantBusiness ? "Ingredient" : "Raw Material"}
                    </option>
                    <option value="component">
                      {isRestaurantBusiness
                        ? "Prepared Component"
                        : "Component"}
                    </option>
                  </select>
                </div>
              )}

              <div className="form-field">
                <label htmlFor="product-category">
                  {isRestaurantBusiness ? "Food category" : "Category"}
                </label>
                {isRestaurantBusiness ? (
                  <select
                    aria-invalid={Boolean(fieldErrors?.category)}
                    defaultValue={product?.category ?? "Main Course"}
                    id="product-category"
                    name="category"
                    required
                  >
                    {product?.category &&
                      !restaurantCategorySuggestions.includes(
                        product.category,
                      ) && (
                        <option value={product.category}>
                          {product.category}
                        </option>
                      )}
                    {restaurantCategorySuggestions.map((suggestion) => (
                      <option key={suggestion} value={suggestion}>
                        {suggestion}
                      </option>
                    ))}
                  </select>
                ) : (
                  <>
                    <input
                      aria-invalid={Boolean(fieldErrors?.category)}
                      defaultValue={product?.category ?? ""}
                      id="product-category"
                      list="product-category-suggestions"
                      maxLength={60}
                      name="category"
                      placeholder="Choose or enter a category"
                      required
                    />
                    <datalist id="product-category-suggestions">
                      {categorySuggestions.map((suggestion) => (
                        <option key={suggestion} value={suggestion} />
                      ))}
                    </datalist>
                  </>
                )}
                {fieldErrors?.category && (
                  <span className="field-error">{fieldErrors.category}</span>
                )}
              </div>

              <div className="form-field product-form-wide">
                <label htmlFor="product-description">Description</label>
                <textarea
                  aria-invalid={Boolean(fieldErrors?.description)}
                  defaultValue={product?.description ?? ""}
                  id="product-description"
                  maxLength={1000}
                  name="description"
                  placeholder={
                    isRestaurantBusiness
                      ? "Menu notes, allergens, or storage details (optional)"
                      : "Add product details (optional)"
                  }
                  rows={3}
                />
                {fieldErrors?.description && (
                  <span className="field-error">
                    {fieldErrors.description}
                  </span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="product-selling-price">
                  {isRestaurantBusiness
                    ? selectedItemType === "finished_good"
                      ? "Menu price"
                      : "Direct sale price (0 if internal)"
                    : "Selling price"}
                </label>
                <div className="price-input-wrap">
                  <span aria-hidden="true">₹</span>
                  <input
                    aria-invalid={Boolean(fieldErrors?.sellingPrice)}
                    defaultValue={
                      product
                        ? formatPriceInput(product.selling_price)
                        : isRestaurantBusiness &&
                            selectedItemType !== "finished_good"
                          ? "0.00"
                          : ""
                    }
                    id="product-selling-price"
                    inputMode="decimal"
                    min="0"
                    name="sellingPrice"
                    placeholder="0.00"
                    required
                    step="0.01"
                    type="number"
                  />
                </div>
                {fieldErrors?.sellingPrice && (
                  <span className="field-error">
                    {fieldErrors.sellingPrice}
                  </span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="product-cost-price">
                  {isRestaurantBusiness
                    ? selectedItemType === "raw_material"
                      ? "Unit purchase cost"
                      : selectedItemType === "component"
                        ? "Prep batch cost"
                        : "Estimated plate cost"
                    : "Cost price"}
                </label>
                <div className="price-input-wrap">
                  <span aria-hidden="true">₹</span>
                  <input
                    aria-invalid={Boolean(fieldErrors?.costPrice)}
                    defaultValue={
                      product ? formatPriceInput(product.cost_price) : ""
                    }
                    id="product-cost-price"
                    inputMode="decimal"
                    min="0"
                    name="costPrice"
                    placeholder="0.00"
                    required
                    step="0.01"
                    type="number"
                  />
                </div>
                {fieldErrors?.costPrice && (
                  <span className="field-error">{fieldErrors.costPrice}</span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="product-available-stock">
                  {isRestaurantBusiness
                    ? selectedItemType === "finished_good"
                      ? "Available portions"
                      : "Opening stock units"
                    : "Available stock"}
                </label>
                <input
                  aria-invalid={Boolean(fieldErrors?.availableStock)}
                  defaultValue={product?.available_stock ?? 0}
                  id="product-available-stock"
                  min="0"
                  name="availableStock"
                  required
                  step="1"
                  type="number"
                />
                {fieldErrors?.availableStock && (
                  <span className="field-error">
                    {fieldErrors.availableStock}
                  </span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="product-low-stock-threshold">
                  Low-stock threshold
                </label>
                <input
                  aria-invalid={Boolean(fieldErrors?.lowStockThreshold)}
                  defaultValue={product?.low_stock_threshold ?? 5}
                  id="product-low-stock-threshold"
                  min="0"
                  name="lowStockThreshold"
                  required
                  step="1"
                  type="number"
                />
                {fieldErrors?.lowStockThreshold && (
                  <span className="field-error">
                    {fieldErrors.lowStockThreshold}
                  </span>
                )}
              </div>
            </div>

            <label className="product-active-toggle">
              <input
                defaultChecked={product?.is_active ?? true}
                name="isActive"
                type="checkbox"
              />
              <span className="product-toggle-ui" aria-hidden="true" />
              <span>
                <strong>Active product</strong>
                <small>Make this product available in your catalog.</small>
              </span>
            </label>

            {result && !result.success && result.message && (
              <p className="product-page-error" role="alert">
                {result.message}
              </p>
            )}

            <div className="product-dialog-actions">
              <button
                className="product-secondary-button"
                disabled={isSubmitting}
                onClick={onClose}
                type="button"
              >
                Cancel
              </button>
              <button
                className="product-primary-button"
                disabled={isSubmitting}
                type="submit"
              >
                {isSubmitting
                  ? "Saving..."
                  : isCreating
                    ? "Add product"
                    : "Save changes"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
