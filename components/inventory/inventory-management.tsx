"use client";

import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { adjustInventory } from "@/app/dashboard/inventory/actions";
import { DashboardIcon } from "@/components/dashboard/dashboard-icon";
import {
  classifyInventoryProducts,
  isLowStockProduct,
} from "@/lib/inventory-alerts";
import type {
  InventoryActionResult,
  InventoryMovement,
  InventoryMovementType,
  InventoryProduct,
} from "@/lib/validations/inventory";

type MovementFilter = InventoryMovementType | "all";
type StockFilter = "all" | "low-stock" | "out-of-stock";
type MovementDialog = {
  product?: InventoryProduct;
  mode: "receive" | "adjust";
} | null;

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "INR",
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const movementLabels: Record<InventoryMovementType, string> = {
  opening_balance: "Opening balance",
  stock_received: "Stock received",
  manual_adjustment: "Manual adjustment",
  order_deduction: "Order deduction",
  order_restoration: "Order restoration",
};

const isLowStock = isLowStockProduct;

function getStockLabel(product: InventoryProduct) {
  if (product.available_stock === 0) return "Out of stock";
  if (isLowStock(product)) return "Low stock";
  return "In stock";
}

function formatMovementDate(value: string) {
  return dateTimeFormatter.format(new Date(value));
}

function getErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

function SummaryCard({
  icon,
  label,
  tone,
  value,
}: {
  icon: "inventory" | "products" | "overview";
  label: string;
  tone: "mint" | "blue" | "amber" | "red";
  value: string;
}) {
  return (
    <article className={`inventory-summary-card inventory-summary-${tone}`}>
      <span className="inventory-summary-icon">
        {icon === "overview" ? (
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

function InventoryModal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="inventory-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        aria-label={title}
        aria-modal="true"
        className="inventory-modal"
        role="dialog"
      >
        <div className="inventory-modal-heading">
          <div>
            <p className="overview-eyebrow">INVENTORY MOVEMENT</p>
            <h2>{title}</h2>
          </div>
          <button
            aria-label="Close dialog"
            className="inventory-modal-close"
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

export function InventoryManagement({
  products: initialProducts,
  movements: initialMovements,
  canManage,
  isRestaurantBusiness = false,
  loadError,
}: {
  products: InventoryProduct[];
  movements: InventoryMovement[];
  canManage: boolean;
  isRestaurantBusiness?: boolean;
  loadError: string | null;
}) {
  const [products, setProducts] = useState(initialProducts);
  const [movements, setMovements] = useState(initialMovements);
  const [dialog, setDialog] = useState<MovementDialog>(null);
  const [productSearch, setProductSearch] = useState("");
  const [productCategory, setProductCategory] = useState("all");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [kitchenScope, setKitchenScope] = useState<"kitchen" | "menu" | "all">(
    isRestaurantBusiness ? "kitchen" : "all",
  );
  const [historySearch, setHistorySearch] = useState("");
  const [historyCategory, setHistoryCategory] = useState("all");
  const [movementFilter, setMovementFilter] = useState<MovementFilter>("all");
  const [historyPage, setHistoryPage] = useState(0);

  useEffect(() => setProducts(initialProducts), [initialProducts]);
  useEffect(() => setMovements(initialMovements), [initialMovements]);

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
    const query = productSearch.trim().toLocaleLowerCase();
    return products.filter((product) => {
      const matchesSearch =
        !query ||
        product.name.toLocaleLowerCase().includes(query) ||
        product.sku.toLocaleLowerCase().includes(query);
      const matchesCategory =
        productCategory === "all" || product.category === productCategory;
      const matchesStock =
        stockFilter === "all" ||
        (stockFilter === "low-stock" && isLowStock(product)) ||
        (stockFilter === "out-of-stock" && product.available_stock === 0);
      const matchesScope =
        !isRestaurantBusiness ||
        kitchenScope === "all" ||
        (kitchenScope === "kitchen" &&
          (product.item_type === "raw_material" ||
            product.item_type === "component")) ||
        (kitchenScope === "menu" && product.item_type === "finished_good");
      return matchesSearch && matchesCategory && matchesStock && matchesScope;
    });
  }, [
    isRestaurantBusiness,
    kitchenScope,
    productCategory,
    productSearch,
    products,
    stockFilter,
  ]);

  const historyCategories = useMemo(
    () =>
      Array.from(
        new Set(
          movements
            .map((movement) => movement.product_category.trim())
            .filter(Boolean),
        ),
      ).sort((left, right) => left.localeCompare(right)),
    [movements],
  );

  const filteredMovements = useMemo(() => {
    const query = historySearch.trim().toLocaleLowerCase();
    return movements.filter((movement) => {
      const matchesProduct =
        !query ||
        movement.product_name.toLocaleLowerCase().includes(query) ||
        movement.product_sku.toLocaleLowerCase().includes(query) ||
        movement.order_number?.toLocaleLowerCase().includes(query);
      const matchesCategory =
        historyCategory === "all" ||
        movement.product_category === historyCategory;
      const matchesType =
        movementFilter === "all" || movement.movement_type === movementFilter;
      return matchesProduct && matchesCategory && matchesType;
    });
  }, [historyCategory, historySearch, movementFilter, movements]);

  const {
    totalStockUnits: totalUnits,
    inventoryValueAtCost: inventoryValue,
    lowStockProducts,
    outOfStockProducts,
    combinedAlerts,
  } = classifyInventoryProducts(products);
  const alertProducts = combinedAlerts.slice(0, 5);
  const historyPageSize = 25;
  const historyPageCount = Math.max(
    1,
    Math.ceil(filteredMovements.length / historyPageSize),
  );
  const visibleMovements = filteredMovements.slice(
    historyPage * historyPageSize,
    (historyPage + 1) * historyPageSize,
  );

  function handleSaved(product: InventoryProduct) {
    setProducts((current) =>
      current.map((item) => (item.id === product.id ? product : item)),
    );
    setDialog(null);
  }

  function clearHistoryFilters() {
    setHistorySearch("");
    setHistoryCategory("all");
    setMovementFilter("all");
    setHistoryPage(0);
  }

  return (
    <section className="inventory-page">
      <div className="inventory-page-heading">
        <div>
          <p className="overview-eyebrow">
            {isRestaurantBusiness ? "KITCHEN OPERATIONS" : "STOCK CONTROL"}
          </p>
          <h1>{isRestaurantBusiness ? "Kitchen Stock" : "Inventory"}</h1>
          <p className="inventory-page-subtitle">
            {isRestaurantBusiness
              ? "Manage ingredients, prepared components, stock receipts, low-stock alerts, expiry write-offs, and recipe consumption."
              : "Monitor stock levels, record changes, and trace every movement."}
          </p>
        </div>
        <div className="products-heading-actions">
          {isRestaurantBusiness && (
            <>
              <Link className="inventory-secondary-button" href="/dashboard/bom">
                Recipes &amp; Costing
              </Link>
              <Link
                className="inventory-secondary-button"
                href="/dashboard/products"
              >
                Menu Items →
              </Link>
            </>
          )}
          {canManage && (
            <button
              className="inventory-primary-button"
              disabled={products.length === 0}
              onClick={() => setDialog({ mode: "receive" })}
              type="button"
            >
              <span aria-hidden="true">+</span>
              {isRestaurantBusiness
                ? "Log receipt / wastage"
                : "Receive stock"}
            </button>
          )}
        </div>
      </div>

      {isRestaurantBusiness && (
        <div
          aria-label="Filter kitchen stock scope"
          className="restaurant-catalog-tabs"
          role="tablist"
        >
          <button
            aria-selected={kitchenScope === "kitchen"}
            className={`restaurant-catalog-tab${kitchenScope === "kitchen" ? " is-active" : ""}`}
            onClick={() => setKitchenScope("kitchen")}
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
            aria-selected={kitchenScope === "menu"}
            className={`restaurant-catalog-tab${kitchenScope === "menu" ? " is-active" : ""}`}
            onClick={() => setKitchenScope("menu")}
            role="tab"
            type="button"
          >
            Menu Items (
            {products.filter((p) => p.item_type === "finished_good").length})
          </button>
          <button
            aria-selected={kitchenScope === "all"}
            className={`restaurant-catalog-tab${kitchenScope === "all" ? " is-active" : ""}`}
            onClick={() => setKitchenScope("all")}
            role="tab"
            type="button"
          >
            All ({products.length})
          </button>
        </div>
      )}

      {loadError && (
        <p className="inventory-page-error" role="alert">
          Some inventory data could not be loaded: {loadError}
        </p>
      )}

      <div aria-label="Inventory summary" className="inventory-summary-grid">
        <SummaryCard
          icon="inventory"
          label="Total stock units"
          tone="mint"
          value={totalUnits.toLocaleString()}
        />
        <SummaryCard
          icon="overview"
          label="Inventory value"
          tone="blue"
          value={currencyFormatter.format(inventoryValue)}
        />
        <SummaryCard
          icon="products"
          label="Low-stock products"
          tone="amber"
          value={lowStockProducts.length.toLocaleString()}
        />
        <SummaryCard
          icon="products"
          label="Out of stock"
          tone="red"
          value={outOfStockProducts.length.toLocaleString()}
        />
      </div>

      {(lowStockProducts.length > 0 || outOfStockProducts.length > 0) && (
        <section aria-label="Stock alerts" className="inventory-alert-panel">
          <div className="inventory-alert-heading">
            <span aria-hidden="true" className="inventory-alert-mark">
              !
            </span>
            <div>
              <h2>Stock needs attention</h2>
              <p>
                {outOfStockProducts.length > 0 &&
                  `${outOfStockProducts.length} out of stock`}
                {outOfStockProducts.length > 0 && lowStockProducts.length > 0 &&
                  " · "}
                {lowStockProducts.length > 0 &&
                  `${lowStockProducts.length} low stock`}
              </p>
            </div>
          </div>
          <div className="inventory-alert-list">
            {alertProducts.map((product) => (
              <div className="inventory-alert-item" key={product.id}>
                <span>
                  <strong>{product.name}</strong>
                  <small>{product.sku}</small>
                </span>
                <span
                  className={
                    product.available_stock === 0
                      ? "inventory-alert-zero"
                      : "inventory-alert-low"
                  }
                >
                  {product.available_stock === 0
                    ? "Out of stock"
                    : `${product.available_stock} left`}
                </span>
                {canManage && (
                  <button
                    onClick={() =>
                      setDialog({ mode: "receive", product })
                    }
                    type="button"
                  >
                    Receive
                  </button>
                )}
              </div>
            ))}
            {outOfStockProducts.length + lowStockProducts.length > 5 && (
              <span className="inventory-alert-more">
                +{outOfStockProducts.length + lowStockProducts.length - 5} more
              </span>
            )}
          </div>
        </section>
      )}

      <section aria-labelledby="inventory-products-title" className="inventory-card">
        <div className="inventory-section-heading">
          <div>
            <p className="overview-eyebrow">PRODUCT STOCK</p>
            <h2 id="inventory-products-title">Inventory levels</h2>
          </div>
          <span className="inventory-count">
            {filteredProducts.length} of {products.length} products
          </span>
        </div>
        <div className="inventory-toolbar">
          <div className="inventory-search">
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
              aria-label="Search products by name or SKU"
              onChange={(event) => setProductSearch(event.target.value)}
              placeholder="Search products or SKU..."
              type="search"
              value={productSearch}
            />
          </div>
          <label className="inventory-filter">
            <span>Category</span>
            <select
              aria-label="Filter inventory by category"
              onChange={(event) => setProductCategory(event.target.value)}
              value={productCategory}
            >
              <option value="all">All categories</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>
          <label className="inventory-filter">
            <span>Stock status</span>
            <select
              aria-label="Filter inventory by stock status"
              onChange={(event) =>
                setStockFilter(event.target.value as StockFilter)
              }
              value={stockFilter}
            >
              <option value="all">All stock</option>
              <option value="low-stock">Low stock</option>
              <option value="out-of-stock">Out of stock</option>
            </select>
          </label>
        </div>

        {products.length === 0 ? (
          <div className="inventory-empty-state">
            <DashboardIcon name="inventory" />
            <h3>No products to track yet</h3>
            <p>Add products first, then manage their stock here.</p>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="inventory-empty-state inventory-empty-compact">
            <h3>No matching products</h3>
            <p>Try a different search or filter.</p>
            <button
              className="inventory-text-button"
              onClick={() => {
                setProductSearch("");
                setProductCategory("all");
                setStockFilter("all");
              }}
              type="button"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="inventory-table-wrap">
            <table className="inventory-table">
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">Category</th>
                  <th scope="col">On hand</th>
                  <th scope="col">Threshold</th>
                  <th scope="col">Inventory value</th>
                  <th scope="col">Stock status</th>
                  <th scope="col">
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((product) => (
                  <tr key={product.id}>
                    <td>
                      <span className="inventory-product-name">
                        {product.name}
                      </span>
                      <span className="inventory-product-sku">
                        SKU {product.sku}
                      </span>
                    </td>
                    <td>{product.category}</td>
                    <td>
                      <strong className="inventory-on-hand">
                        {product.available_stock.toLocaleString()}
                      </strong>
                      <span className="inventory-units-label">units</span>
                    </td>
                    <td>{product.low_stock_threshold.toLocaleString()}</td>
                    <td>
                      {currencyFormatter.format(
                        product.available_stock * product.cost_price,
                      )}
                    </td>
                    <td>
                      <span
                        className={`inventory-stock-badge ${
                          product.available_stock === 0
                            ? "is-out"
                            : isLowStock(product)
                              ? "is-low"
                              : "is-healthy"
                        }`}
                      >
                        <span aria-hidden="true" />
                        {getStockLabel(product)}
                      </span>
                    </td>
                    <td>
                      {canManage && (
                        <div className="inventory-row-actions">
                          <button
                            onClick={() =>
                              setDialog({ mode: "receive", product })
                            }
                            type="button"
                          >
                            Receive
                          </button>
                          <button
                            onClick={() =>
                              setDialog({ mode: "adjust", product })
                            }
                            type="button"
                          >
                            Adjust
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="inventory-history-title" className="inventory-card">
        <div className="inventory-section-heading inventory-history-heading">
          <div>
            <p className="overview-eyebrow">AUDIT TRAIL</p>
            <h2 id="inventory-history-title">Stock movement history</h2>
            <p>Every received shipment, order movement, and adjustment.</p>
          </div>
          <span className="inventory-count">
            {filteredMovements.length.toLocaleString()} movements
          </span>
        </div>
        <div className="inventory-toolbar inventory-history-toolbar">
          <div className="inventory-search">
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
              aria-label="Search stock movements by product or order"
              onChange={(event) => {
                setHistorySearch(event.target.value);
                setHistoryPage(0);
              }}
              placeholder="Search product, SKU, or order..."
              type="search"
              value={historySearch}
            />
          </div>
          <label className="inventory-filter">
            <span>Category</span>
            <select
              aria-label="Filter stock movements by category"
              onChange={(event) => {
                setHistoryCategory(event.target.value);
                setHistoryPage(0);
              }}
              value={historyCategory}
            >
              <option value="all">All categories</option>
              {historyCategories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>
          <label className="inventory-filter">
            <span>Movement type</span>
            <select
              aria-label="Filter stock movements by type"
              onChange={(event) => {
                setMovementFilter(event.target.value as MovementFilter);
                setHistoryPage(0);
              }}
              value={movementFilter}
            >
              <option value="all">All movements</option>
              {(Object.keys(movementLabels) as InventoryMovementType[]).map(
                (movementType) => (
                  <option key={movementType} value={movementType}>
                    {movementLabels[movementType]}
                  </option>
                ),
              )}
            </select>
          </label>
          {(historySearch || historyCategory !== "all" || movementFilter !== "all") && (
            <button
              className="inventory-text-button"
              onClick={clearHistoryFilters}
              type="button"
            >
              Clear filters
            </button>
          )}
        </div>

        {movements.length === 0 ? (
          <div className="inventory-empty-state">
            <DashboardIcon name="orders" />
            <h3>No stock movements recorded</h3>
            <p>
              Receive stock, adjust a quantity, or confirm an order to start the
              history.
            </p>
          </div>
        ) : filteredMovements.length === 0 ? (
          <div className="inventory-empty-state inventory-empty-compact">
            <h3>No matching movements</h3>
            <p>Try changing the product search or filters.</p>
            <button
              className="inventory-text-button"
              onClick={clearHistoryFilters}
              type="button"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <>
            <div className="inventory-table-wrap">
              <table className="inventory-table inventory-history-table">
                <thead>
                  <tr>
                    <th scope="col">Product</th>
                    <th scope="col">Movement</th>
                    <th scope="col">Previous</th>
                    <th scope="col">Change</th>
                    <th scope="col">Updated</th>
                    <th scope="col">Date</th>
                    <th scope="col">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleMovements.map((movement) => (
                    <tr key={movement.id}>
                      <td>
                        <span className="inventory-product-name">
                          {movement.product_name}
                        </span>
                        <span className="inventory-product-sku">
                          SKU {movement.product_sku}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`inventory-movement-badge movement-${movement.movement_type}`}
                        >
                          {movementLabels[
                            movement.movement_type as InventoryMovementType
                          ] ?? "Stock movement"}
                        </span>
                        {movement.order_number && (
                          <span className="inventory-order-reference">
                            {movement.order_number}
                          </span>
                        )}
                      </td>
                      <td>{movement.previous_quantity.toLocaleString()}</td>
                      <td>
                        <strong
                          className={
                            movement.change_quantity > 0
                              ? "inventory-change-positive"
                              : "inventory-change-negative"
                          }
                        >
                          {movement.change_quantity > 0 ? "+" : ""}
                          {movement.change_quantity.toLocaleString()}
                        </strong>
                      </td>
                      <td>
                        <strong className="inventory-on-hand">
                          {movement.updated_quantity.toLocaleString()}
                        </strong>
                      </td>
                      <td>{formatMovementDate(movement.created_at)}</td>
                      <td className="inventory-reason-cell">
                        {movement.reason}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="inventory-history-footer">
              <span>
                Showing{" "}
                <strong>
                  {historyPage * historyPageSize + 1}–
                  {Math.min(
                    (historyPage + 1) * historyPageSize,
                    filteredMovements.length,
                  )}
                </strong>{" "}
                of <strong>{filteredMovements.length}</strong> movements
              </span>
              <div>
                <button
                  disabled={historyPage === 0}
                  onClick={() => setHistoryPage((page) => page - 1)}
                  type="button"
                >
                  Previous
                </button>
                <span>
                  Page {historyPage + 1} of {historyPageCount}
                </span>
                <button
                  disabled={historyPage + 1 >= historyPageCount}
                  onClick={() => setHistoryPage((page) => page + 1)}
                  type="button"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {dialog && canManage && (
        <InventoryMovementDialog
          isRestaurantBusiness={isRestaurantBusiness}
          key={`${dialog.mode}-${dialog.product?.id ?? "select"}`}
          mode={dialog.mode}
          onClose={() => setDialog(null)}
          onSaved={handleSaved}
          product={dialog.product ?? null}
          products={products}
        />
      )}
    </section>
  );
}

function InventoryMovementDialog({
  isRestaurantBusiness = false,
  mode,
  product,
  products,
  onClose,
  onSaved,
}: {
  isRestaurantBusiness?: boolean;
  mode: "receive" | "adjust";
  product: InventoryProduct | null;
  products: InventoryProduct[];
  onClose: () => void;
  onSaved: (product: InventoryProduct) => void;
}) {
  const [kitchenPreset, setKitchenPreset] = useState<
    "receipt" | "wastage" | "expiry" | "recipe" | "count"
  >(mode === "receive" ? "receipt" : "wastage");
  const [expiryDate, setExpiryDate] = useState("");
  const [movementType, setMovementType] = useState<
    "stock_received" | "manual_adjustment"
  >(mode === "receive" ? "stock_received" : "manual_adjustment");
  const [direction, setDirection] = useState<"increase" | "decrease">(
    mode === "receive" || !isRestaurantBusiness ? "increase" : "decrease",
  );
  const [selectedProductId, setSelectedProductId] = useState(product?.id ?? "");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const submitGuard = useRef(false);
  const selectedProduct = products.find(
    (item) => item.id === selectedProductId,
  );

  function applyKitchenPreset(
    preset: "receipt" | "wastage" | "expiry" | "recipe" | "count",
  ) {
    setKitchenPreset(preset);
    if (preset === "receipt") {
      setMovementType("stock_received");
      setDirection("increase");
    } else if (
      preset === "wastage" ||
      preset === "expiry" ||
      preset === "recipe"
    ) {
      setMovementType("manual_adjustment");
      setDirection("decrease");
    } else {
      setMovementType("manual_adjustment");
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitGuard.current) return;
    submitGuard.current = true;
    setIsSaving(true);
    setErrorMessage("");

    try {
      const formData = new FormData(event.currentTarget);
      if (movementType === "stock_received") {
        formData.set("direction", "increase");
      }
      if (isRestaurantBusiness) {
        const rawReason = String(formData.get("reason") ?? "").trim();
        const expTag = expiryDate ? ` (exp ${expiryDate})` : "";
        let formattedReason = rawReason;
        if (kitchenPreset === "wastage" && !/^wastage:/i.test(rawReason)) {
          formattedReason = `Wastage: ${rawReason}`;
        } else if (
          kitchenPreset === "expiry" &&
          !/^expiry/i.test(rawReason)
        ) {
          formattedReason = `Expiry write-off${expTag}: ${rawReason}`;
        } else if (
          kitchenPreset === "recipe" &&
          !/^recipe/i.test(rawReason)
        ) {
          formattedReason = `Recipe consumption: ${rawReason}`;
        } else if (kitchenPreset === "receipt" && expTag) {
          formattedReason = `${rawReason}${expTag}`;
        }
        formData.set("reason", formattedReason.slice(0, 500));
      }
      const result: InventoryActionResult = await adjustInventory(formData);
      if (result.success) {
        onSaved(result.product);
      } else {
        setErrorMessage(result.message);
      }
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      submitGuard.current = false;
      setIsSaving(false);
    }
  }

  return (
    <InventoryModal
      onClose={onClose}
      title={
        isRestaurantBusiness
          ? mode === "receive"
            ? "Log kitchen stock receipt"
            : "Log wastage, expiry, or stock adjustment"
          : mode === "receive"
            ? "Receive stock"
            : "Adjust stock"
      }
    >
      <form className="inventory-movement-form" onSubmit={handleSubmit}>
        {errorMessage && (
          <p className="inventory-form-error" role="alert">
            {errorMessage}
          </p>
        )}
        {isRestaurantBusiness && (
          <label className="inventory-form-field">
            <span>Kitchen action</span>
            <select
              onChange={(event) =>
                applyKitchenPreset(
                  event.target.value as
                    | "receipt"
                    | "wastage"
                    | "expiry"
                    | "recipe"
                    | "count",
                )
              }
              value={kitchenPreset}
            >
              <option value="receipt">Stock receipt (supplier delivery)</option>
              <option value="wastage">Wastage / spoilage</option>
              <option value="expiry">Expiry write-off</option>
              <option value="recipe">Recipe / prep consumption</option>
              <option value="count">Stock count correction</option>
            </select>
          </label>
        )}
        {isRestaurantBusiness &&
          (kitchenPreset === "receipt" || kitchenPreset === "expiry") && (
            <label className="inventory-form-field">
              <span>Expiry date (optional)</span>
              <input
                onChange={(event) => setExpiryDate(event.target.value)}
                type="date"
                value={expiryDate}
              />
            </label>
          )}
        <label className="inventory-form-field">
          <span>Product</span>
          <select
            name="productId"
            onChange={(event) => setSelectedProductId(event.target.value)}
            required
            value={selectedProductId}
          >
            <option disabled value="">
              Choose a product
            </option>
            {products.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · {item.sku} · {item.available_stock} in stock
              </option>
            ))}
          </select>
        </label>
        <label className="inventory-form-field">
          <span>Movement type</span>
          <select
            name="movementType"
            onChange={(event) => {
              const nextType = event.target.value as
                | "stock_received"
                | "manual_adjustment";
              setMovementType(nextType);
              if (nextType === "stock_received") setDirection("increase");
            }}
            value={movementType}
          >
            <option value="stock_received">Stock received</option>
            <option value="manual_adjustment">Manual adjustment</option>
          </select>
        </label>
        {movementType === "manual_adjustment" ? (
          <label className="inventory-form-field">
            <span>Adjustment direction</span>
            <select
              name="direction"
              onChange={(event) =>
                setDirection(event.target.value as "increase" | "decrease")
              }
              value={direction}
            >
              <option value="increase">Increase quantity</option>
              <option value="decrease">Decrease quantity</option>
            </select>
          </label>
        ) : (
          <input name="direction" type="hidden" value="increase" />
        )}
        <label className="inventory-form-field">
          <span>Quantity</span>
          <input
            max="2147483647"
            min="1"
            name="quantity"
            placeholder="Enter units"
            required
            step="1"
            type="number"
          />
        </label>
        <label className="inventory-form-field">
          <span>Reason</span>
          <textarea
            maxLength={500}
            minLength={3}
            name="reason"
            placeholder={
              movementType === "stock_received"
                ? "e.g. Supplier delivery, purchase order number"
                : "e.g. Damaged items, stock count correction"
            }
            required
            rows={3}
          />
        </label>
        <p className="inventory-form-hint">
          {selectedProduct ? (
            <>
              Current quantity:{" "}
              <strong>{selectedProduct.available_stock}</strong>
            </>
          ) : (
            "Choose a product to see its current quantity."
          )}
          {movementType === "stock_received"
            ? " · Received quantities are added to stock."
            : " · Decreases cannot exceed available stock."}
        </p>
        <div className="inventory-modal-actions">
          <button
            className="inventory-secondary-button"
            disabled={isSaving}
            onClick={onClose}
            type="button"
          >
            Cancel
          </button>
          <button
            className="inventory-primary-button"
            disabled={isSaving || products.length === 0}
            type="submit"
          >
            {isSaving
              ? "Saving..."
              : movementType === "stock_received"
                ? "Receive stock"
                : "Save adjustment"}
          </button>
        </div>
      </form>
    </InventoryModal>
  );
}
